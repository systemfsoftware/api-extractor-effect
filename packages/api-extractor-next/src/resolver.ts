import { Effect, Schema } from 'effect'
import type { Node } from 'typescript/ast'
import { Compiler, type CompilerEntrySource, type CompilerMethods, type CompilerSources } from './compiler.service.js'
import { makeDescriptorTable } from './descriptors.js'
import {
  EntryPointNotModule, UnresolvedExport, UnwritableDeclaration, type CompilerFailure,
} from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { StarExportPath } from './model.js'
import { entryExportsOf, identifierTargetsOf } from './resolver-entry.js'
import {
  entryStarExportPathsOf, externalStarTargetsOf, starExportPathsOf,
} from './star-exports.js'
import { importTypeTargetsOf } from './resolver-import-type.js'
import { makeSymbolResolver } from './resolver-symbol.js'
import type {
  EntryPointIndex, ExtractionIndex, ExternalStarTarget, ResolverState,
} from './resolver-types.js'
import { importSyntaxOf, type SpecifierInfo, type StarExportInfo } from './syntax-imports.js'

export type { ExtractionIndex, NamespaceExportFact } from './resolver-types.js'

type CollectedSyntax = {
  readonly boundaryByNode: Map<Node, SpecifierInfo>
  readonly starExports: Array<StarExportInfo>
}

const collectSyntax = (files: ReadonlyArray<import('typescript/ast').SourceFile>): CollectedSyntax => {
  const boundaryByNode = new Map<Node, SpecifierInfo>()
  const starExports: Array<StarExportInfo> = []
  files.forEach((sourceFile) => {
    const syntax = importSyntaxOf(sourceFile)
    syntax.specifiersByNode.forEach((info, node) => boundaryByNode.set(node, info))
    syntax.starExports.forEach((star) => starExports.push(star))
  })
  return { boundaryByNode, starExports }
}

const localPathsOf = (files: ReadonlyArray<import('typescript/ast').SourceFile>): ReadonlySet<string> =>
  new Set(files.map((sourceFile) => sourceFile.fileName))
const resolverStateOf = (
  compiler: CompilerMethods,
  syntax: CollectedSyntax,
  entryPoint: string,
  localPaths: ReadonlySet<string>,
  externalStars: ReadonlyArray<ExternalStarTarget>,
): ResolverState => ({
  compiler,
  descriptors: makeDescriptorTable(),
  localPaths,
  boundaryByNode: syntax.boundaryByNode,
  entryPoint,
  externalStars,
  resolutionMemo: new Map(),
  namespaceExports: new Map(),
  namespaceNames: new Map(),
  namespaceModulePaths: new Map(),
})

const relabelEntryFailure = (error: CompilerFailure, entryPoint: string): CompilerFailure => {
  if (Schema.is(EntryPointNotModule)(error)) return EntryPointNotModule.make({ entryPoint })
  if (Schema.is(UnresolvedExport)(error)) {
    return UnresolvedExport.make({
      entryPoint, exportName: error.exportName, modulePath: error.modulePath,
    })
  }
  if (Schema.is(UnwritableDeclaration)(error)) {
    return UnwritableDeclaration.make({
      entryPoint, declaration: error.declaration, reason: error.reason,
    })
  }
  return error
}

const entryIndexesOf = (
  state: ResolverState,
  entries: ReadonlyArray<CompilerEntrySource>,
  entryStarPaths: ReadonlyMap<string, ReadonlyArray<StarExportPath>>,
  resolveExport: Parameters<typeof entryExportsOf>[0]['resolveExport'],
): Effect.Effect<ReadonlyArray<EntryPointIndex>, CompilerFailure> =>
  Effect.forEach(entries, (entry) =>
    entryExportsOf({
      state, resolveExport, sourceFile: entry.sourceFile, entryPoint: entry.label,
    }).pipe(
      Effect.mapError((error) => relabelEntryFailure(error, entry.label)),
      Effect.map((entryExports) => ({
        exportPath: entry.exportPath,
        entryPoint: entry.entryPoint,
        label: entry.label,
        entryExports,
        starExportedExternalModulePaths: entryStarPaths.get(entry.sourceFile.fileName) ?? [],
      })),
    ), { concurrency: 1 })

export const buildExtractionIndex = (input: {
  readonly loaded: CompilerSources
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly entryPoint: string
}): Effect.Effect<ExtractionIndex, CompilerFailure, Compiler> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const syntax = collectSyntax(input.loaded.files)
    const localPaths = localPathsOf(input.loaded.files)
    const externalStars = yield* externalStarTargetsOf({
      compiler, localPaths, starExports: syntax.starExports,
    })
    const entryStarPaths = yield* entryStarExportPathsOf({
      compiler,
      localPaths,
      starExports: syntax.starExports,
      entrySourceFiles: input.loaded.entries.map((entry) => entry.sourceFile),
    })
    const state = resolverStateOf(compiler, syntax, input.entryPoint, localPaths, externalStars)
    const resolver = makeSymbolResolver(state)
    const entries = yield* entryIndexesOf(state, input.loaded.entries, entryStarPaths, resolver.exportResolutionOf)
    const entryExports = entries.flatMap((entry) => entry.entryExports)
    const externalStarPaths = starExportPathsOf(externalStars)
    const importTypeTargets = yield* importTypeTargetsOf({
      state, files: input.loaded.files, resolveExport: resolver.exportResolutionOf,
    })
    const identifierTargets = yield* identifierTargetsOf({
      indexes: [...input.indexes.values()],
      resolveEntityId: resolver.identifierEntityIdOf,
      descriptors: state.descriptors,
      entryPoint: state.entryPoint,
    })
    return {
      indexes: input.indexes,
      descriptors: state.descriptors,
      identifierTargets,
      importTypeTargets,
      entryExports,
      entries,
      externalStarPaths,
      namespaceExports: state.namespaceExports,
      namespaceNames: state.namespaceNames,
      namespaceModulePaths: state.namespaceModulePaths,
    }
  })
