import { Effect } from 'effect'
import type { Node } from 'typescript/ast'
import { Compiler, type CompilerMethods, type CompilerSources } from './compiler.service.js'
import { makeDescriptorTable } from './descriptors.js'
import type { CompilerFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import { identifierTargetsOf, entryExportsOf, importTypeTargetsOf, starExportPathsOf } from './resolver-entry.js'
import { makeSymbolResolver } from './resolver-symbol.js'
import type { ExtractionIndex, ResolverState } from './resolver-types.js'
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
  compiler: CompilerMethods, loaded: CompilerSources, syntax: CollectedSyntax, entryPoint: string,
): ResolverState => ({
  compiler,
  descriptors: makeDescriptorTable(),
  localPaths: localPathsOf(loaded.files),
  boundaryByNode: syntax.boundaryByNode,
  entryPoint,
  entrySourceFile: loaded.entrySourceFile,
  resolutionMemo: new Map(),
  namespaceExports: new Map(),
  namespaceNames: new Map(),
})

export const buildExtractionIndex = (input: {
  readonly loaded: CompilerSources
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly entryPoint: string
}): Effect.Effect<ExtractionIndex, CompilerFailure, Compiler> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const syntax = collectSyntax(input.loaded.files)
    const state = resolverStateOf(compiler, input.loaded, syntax, input.entryPoint)
    const resolver = makeSymbolResolver(state)
    const entryExports = yield* entryExportsOf({ state, resolveEntityId: resolver.exportEntityIdOf })
    const externalStarPaths = yield* starExportPathsOf({ state, starExports: syntax.starExports })
    const importTypeTargets = yield* importTypeTargetsOf({ state, files: input.loaded.files })
    const identifierTargets = yield* identifierTargetsOf({
      indexes: [...input.indexes.values()],
      resolveEntityId: resolver.identifierEntityIdOf,
    })
    return {
      indexes: input.indexes,
      descriptors: state.descriptors,
      identifierTargets,
      importTypeTargets,
      entryExports,
      externalStarPaths,
      namespaceExports: state.namespaceExports,
      namespaceNames: state.namespaceNames,
    }
  })
