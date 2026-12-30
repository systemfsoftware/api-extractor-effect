import { Effect, FileSystem, Layer, Path, Schema } from 'effect'
import { buildModel } from './build-model.js'
import { Compiler } from './compiler.service.js'
import {
  DeclarationsFolderConflict, ExtractFailure, MissingExport, PackageExportsMismatch, PackageNameMissing,
  UnwritableDeclaration, type CompilerFailure,
} from './errors.schema.js'
import { extractFactsFromLoaded } from './extract-facts.js'
import { missingExportsOf } from './missing-exports.js'
import { relativeModuleSpecifierFindingOf } from './module-specifier.js'
import type { ApiModel } from './model.js'
import {
  declarationsFolderConflictOf, jsDeclarationCandidatesOf, resolvePackageEntryPoints,
} from './package-exports.js'
import { formatApiReport } from './report.js'
import { formatMultiEntryReport } from './report-multi.js'
import type {
  ExtractOutputsRequest,
  ExtractOutputsResult,
  ExtractReportRequest,
  ExtractReportResult,
  ExtractRollupRequest,
  ExtractRollupResult,
  PackageEntryPoint,
  ResolvedExtractRequest,
  RollupFile,
  RollupFiles,
  RollupVariant,
} from './request.schema.js'
import { formatRollup } from './rollup.js'
import { formatRollupFiles } from './rollup-multi.js'

const relativeSourceFile = (root: string, sourceFile: string): string => {
  const prefix = root.endsWith('/') ? root : `${root}/`
  return sourceFile.startsWith(prefix) ? sourceFile.slice(prefix.length) : sourceFile
}

type PackageManifest = {
  readonly exportsPresent: boolean
  readonly exportsValue: Schema.Json | undefined
  readonly name: string | undefined
}

const packageManifestOf = (projectFolder: string): Effect.Effect<PackageManifest, ExtractFailure, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const file = `${projectFolder}/package.json`
    const exists = yield* fileSystem.exists(file).pipe(
      Effect.mapError((cause) => ExtractFailure.make({ step: 'read package.json exports', cause })),
    )
    if (!exists) return { exportsPresent: false, exportsValue: undefined, name: undefined }
    const text = yield* fileSystem.readFileString(file).pipe(
      Effect.mapError((cause) => ExtractFailure.make({ step: 'read package.json exports', cause })),
    )
    const parsed = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(text).pipe(
      Effect.mapError((cause) => ExtractFailure.make({ step: 'read package.json exports', cause })),
    )
    if (!Schema.is(Schema.JsonObject)(parsed)) {
      return { exportsPresent: false, exportsValue: undefined, name: undefined }
    }
    const name = parsed['name']
    return {
      exportsPresent: Object.hasOwn(parsed, 'exports'),
      exportsValue: parsed['exports'],
      name: typeof name === 'string' ? name : undefined,
    }
  })
const existingDeclarationsOf = (
  candidates: ReadonlyArray<string>,
  flags: ReadonlyArray<boolean>,
): ReadonlySet<string> => {
  const existing = new Set<string>()
  candidates.forEach((candidate, index) => {
    if (flags[index] === true) existing.add(candidate)
  })
  return existing
}
type ResolvedInput = {
  readonly request: ResolvedExtractRequest
  readonly entries: ReadonlyArray<PackageEntryPoint>
}

const resolvedInputOf = (
  request: ExtractReportRequest,
): Effect.Effect<ResolvedInput, CompilerFailure, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const manifest = yield* packageManifestOf(request.projectFolder)
    const candidates = jsDeclarationCandidatesOf({
      exportsValue: manifest.exportsValue,
      exportsPresent: manifest.exportsPresent,
      declarationsFolder: request.declarationsFolder,
    })
    const flags: Array<boolean> = []
    for (const candidate of candidates) {
      const exists = yield* fileSystem.exists(`${request.projectFolder}/${candidate}`).pipe(
        Effect.mapError((cause) => ExtractFailure.make({ step: `check declaration ${candidate}`, cause })),
      )
      flags.push(exists)
    }
    const existingDeclarations = existingDeclarationsOf(candidates, flags)
    const resolution = resolvePackageEntryPoints({
      exportsValue: manifest.exportsValue,
      exportsPresent: manifest.exportsPresent,
      entryPoint: request.entryPoint,
      existingDeclarations,
      declarationsFolder: request.declarationsFolder,
    })
    if (!resolution.ok) {
      return yield* PackageExportsMismatch.make({ detail: resolution.detail, change: resolution.change })
    }
    const conflict = declarationsFolderConflictOf({
      declarationsFolder: request.declarationsFolder,
      entries: resolution.entries,
    })
    if (conflict !== undefined) return yield* DeclarationsFolderConflict.make(conflict)
    const packageName = request.packageName ?? manifest.name
    if (packageName === undefined) return yield* PackageNameMissing.make({ folder: request.projectFolder })
    return { request: { ...request, packageName }, entries: resolution.entries }
  })

const extractedModelWithEntries = (
  request: ResolvedExtractRequest,
  entries: ReadonlyArray<PackageEntryPoint>,
): Effect.Effect<ApiModel, CompilerFailure> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const loaded = yield* compiler.sourceFiles
    const facts = yield* extractFactsFromLoaded({ request, loaded })
    const model = buildModel(facts)
    const relative = relativeModuleSpecifierFindingOf(model)
    if (relative !== undefined) {
      return yield* UnwritableDeclaration.make({
        entryPoint: model.entryPoint,
        declaration: relative.declaration,
        reason: relative.reason,
      })
    }
    const findings = missingExportsOf(model)
    const first = findings[0]
    if (first !== undefined) {
      return yield* MissingExport.make({
        entryPoint: first.entryPoint,
        typeName: first.typeName,
        declaration: first.declaration,
        ...(first.modulePath === undefined ? {} : { modulePath: first.modulePath }),
        missing: findings.map(({
          entryPoint, typeName, declaration, emittedName, localName, sourceFile, declarationFile, modulePath,
        }) => ({
          entryPoint,
          typeName,
          declaration,
          emittedName,
          localName,
          sourceFile: relativeSourceFile(request.projectFolder, sourceFile),
          declarationFile: relativeSourceFile(request.projectFolder, declarationFile),
          ...(modulePath === undefined ? {} : { modulePath }),
        })),
      })
    }
    return model
  }).pipe(Effect.provide(Layer.provide(Compiler.layer({ ...request, entries }), Path.layer)))

const extractedModel = (
  request: ExtractReportRequest,
): Effect.Effect<ApiModel, CompilerFailure, FileSystem.FileSystem> =>
  resolvedInputOf(request).pipe(
    Effect.flatMap(({ request: resolved, entries }) => extractedModelWithEntries(resolved, entries)),
  )

const reportTextOf = (model: ApiModel): string =>
  model.entries.length > 1 ? formatMultiEntryReport(model) : formatApiReport(model)
const rollupOf = (input: {
  readonly model: ApiModel
  readonly variant: RollupVariant
  readonly omitTrimmingComments: boolean
}): { readonly text: string; readonly files?: RollupFiles } => {
  if (input.model.entries.length > 1) {
    const files = formatRollupFiles(input)
    return { text: files.shared.text, files }
  }
  return { text: formatRollup({ ...input }) }
}
export const extractReport = (
  request: ExtractReportRequest,
): Effect.Effect<ExtractReportResult, CompilerFailure, FileSystem.FileSystem> =>
  extractedModel(request).pipe(Effect.map((model) => ({ reportText: reportTextOf(model) })))

export const extractRollup = (
  request: ExtractRollupRequest,
): Effect.Effect<ExtractRollupResult, CompilerFailure, FileSystem.FileSystem> =>
  extractedModel(request).pipe(
    Effect.map((model) => {
      const omitTrimmingComments = request.omitTrimmingComments === true
      const result = rollupOf({ model, variant: request.variant, omitTrimmingComments })
      return {
        rollupText: result.text,
        ...(result.files === undefined ? {} : { rollupFiles: result.files }),
      }
    }),
  )

const unscopedPackageNameOf = (packageName: string): string => {
  const slash = packageName.indexOf('/')
  return packageName.startsWith('@') && slash !== -1 ? packageName.slice(slash + 1) : packageName
}
const declarationFilesOf = (
  model: ApiModel,
  publicRollup: { readonly text: string; readonly files?: RollupFiles },
): ReadonlyArray<RollupFile> => {
  const files = publicRollup.files
  if (files !== undefined) {
    return [files.shared, ...files.extra, ...files.entries].map(({ fileName, text }) => ({ fileName, text }))
  }
  return model.entries.map((entry) => ({ fileName: entry.entryPoint, text: publicRollup.text }))
}

export const extractOutputs = (
  request: ExtractOutputsRequest,
): Effect.Effect<ExtractOutputsResult, CompilerFailure, FileSystem.FileSystem> =>
  extractedModel(request).pipe(
    Effect.map((model) => {
      const omitTrimmingComments = request.omitTrimmingComments === true
      const of = (variant: RollupVariant) =>
        rollupOf({ model, variant, omitTrimmingComments })
      const untrimmed = of('untrimmed')
      const alpha = of('alpha')
      const beta = of('beta')
      const publicRollup = of('public')
      const untrimmedFiles = untrimmed.files
      const alphaFiles = alpha.files
      const betaFiles = beta.files
      const publicFiles = publicRollup.files
      const allFiles = untrimmedFiles !== undefined && alphaFiles !== undefined &&
          betaFiles !== undefined && publicFiles !== undefined
        ? { untrimmed: untrimmedFiles, alpha: alphaFiles, beta: betaFiles, public: publicFiles }
        : undefined
      return {
        reportText: reportTextOf(model),
        reportFileName: `etc/${unscopedPackageNameOf(model.packageName)}.api.md`,
        declarationFiles: declarationFilesOf(model, publicRollup),
        rollups: {
          untrimmed: untrimmed.text,
          alpha: alpha.text,
          beta: beta.text,
          public: publicRollup.text,
        },
        ...(allFiles === undefined ? {} : { rollupFiles: allFiles }),
      }
    }),
  )
