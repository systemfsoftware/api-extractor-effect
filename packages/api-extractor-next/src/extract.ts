import { existsSync, readFileSync } from 'node:fs'
import { Effect, Layer, Path } from 'effect'
import { buildModel } from './build-model.js'
import { Compiler } from './compiler.service.js'
import {
  ExtractFailure, MissingExport, PackageExportsMismatch, UnwritableDeclaration, type CompilerFailure,
} from './errors.schema.js'
import { extractFactsFromLoaded } from './extract-facts.js'
import { missingExportsOf } from './missing-exports.js'
import { relativeModuleSpecifierFindingOf } from './module-specifier.js'
import type { ApiModel } from './model.js'
import { resolvePackageEntryPoints } from './package-exports.js'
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
  RollupFiles,
  RollupVariant,
} from './request.schema.js'
import { formatRollup } from './rollup.js'
import { formatRollupFiles } from './rollup-multi.js'

const relativeSourceFile = (root: string, sourceFile: string): string => {
  const prefix = root.endsWith('/') ? root : `${root}/`
  return sourceFile.startsWith(prefix) ? sourceFile.slice(prefix.length) : sourceFile
}

const packageExportsOf = (projectFolder: string): Effect.Effect<{
  readonly present: boolean; readonly value: unknown
}, ExtractFailure> =>
  Effect.try({
    try: () => {
      const file = `${projectFolder}/package.json`
      if (!existsSync(file)) return { present: false, value: undefined }
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
      if (typeof parsed !== 'object' || parsed === null) return { present: false, value: undefined }
      const record = parsed as Record<string, unknown>
      return { present: Object.hasOwn(record, 'exports'), value: record['exports'] }
    },
    catch: (cause) => ExtractFailure.make({ step: 'read package.json exports', cause }),
  })
const resolvedEntriesOf = (
  request: ExtractReportRequest,
): Effect.Effect<ReadonlyArray<PackageEntryPoint>, CompilerFailure> =>
  packageExportsOf(request.projectFolder).pipe(
    Effect.flatMap((packageExports) => {
      const resolution = resolvePackageEntryPoints({
        exportsValue: packageExports.value,
        exportsPresent: packageExports.present,
        entryPoint: request.entryPoint,
      })
      return resolution.ok
        ? Effect.succeed(resolution.entries)
        : Effect.fail(PackageExportsMismatch.make({
          detail: resolution.detail, change: resolution.change,
        }))
    }),
  )

const extractedModelWithEntries = (
  request: ExtractReportRequest,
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
        missing: findings.map(({ typeName, declaration, emittedName, localName, sourceFile }) => ({
          typeName,
          declaration,
          emittedName,
          localName,
          sourceFile: relativeSourceFile(request.projectFolder, sourceFile),
        })),
      })
    }
    return model
  }).pipe(Effect.provide(Layer.provide(Compiler.layer({ ...request, entries }), Path.layer)))

const extractedModel = (
  request: ExtractReportRequest,
): Effect.Effect<ApiModel, CompilerFailure> =>
  resolvedEntriesOf(request).pipe(
    Effect.flatMap((entries) => extractedModelWithEntries(request, entries)),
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
): Effect.Effect<ExtractReportResult, CompilerFailure> =>
  extractedModel(request).pipe(Effect.map((model) => ({ reportText: reportTextOf(model) })))

export const extractRollup = (
  request: ExtractRollupRequest,
): Effect.Effect<ExtractRollupResult, CompilerFailure> =>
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

export const extractOutputs = (
  request: ExtractOutputsRequest,
): Effect.Effect<ExtractOutputsResult, CompilerFailure> =>
  extractedModel(request).pipe(
    Effect.map((model) => {
      const omitTrimmingComments = request.omitTrimmingComments === true
      const of = (variant: RollupVariant) =>
        rollupOf({ model, variant, omitTrimmingComments })
      const untrimmed = of('untrimmed')
      const alpha = of('alpha')
      const beta = of('beta')
      const publicRollup = of('public')
      const allFiles = [untrimmed, alpha, beta, publicRollup].every((item) => item.files !== undefined)
        ? {
          untrimmed: untrimmed.files as RollupFiles,
          alpha: alpha.files as RollupFiles,
          beta: beta.files as RollupFiles,
          public: publicRollup.files as RollupFiles,
        }
        : undefined
      return {
        reportText: reportTextOf(model),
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
