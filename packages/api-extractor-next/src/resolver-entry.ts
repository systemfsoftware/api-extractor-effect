import { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { Node, SourceFile } from 'typescript/ast'
import { EntryPointNotModule, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact } from './model.js'
import type { ExportEntityIdResolver, IdentifierEntityIdResolver, ResolverState } from './resolver-types.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { StarExportInfo } from './syntax-imports.js'
import { importTypeUsesOf, type ImportTypeUse } from './syntax.js'

type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }
type ImportTypeTarget = { readonly targetId: string; readonly nestedQualifier: string }
type EntityIdEntry = { readonly symbolId: number; readonly entityId: string }
const isDefined = <T>(value: T | undefined): value is T => value !== undefined

const exportEntryOfSymbol = (
  resolveEntityId: ExportEntityIdResolver, symbol: Symbol,
): Effect.Effect<EntryExportFact, CompilerFailure> =>
  resolveEntityId(symbol).pipe(
    Effect.map((entityId) => ({ exportName: symbol.name, entityId })),
  )

const entryExportsForModule = (
  state: ResolverState, moduleSymbol: Symbol, resolveEntityId: ExportEntityIdResolver,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  state.compiler.exportsOf(moduleSymbol).pipe(
    Effect.flatMap((symbols) => Effect.forEach(symbols, (symbol) => exportEntryOfSymbol(resolveEntityId, symbol))),
  )

export const entryExportsOf = (input: {
  readonly state: ResolverState
  readonly resolveEntityId: ExportEntityIdResolver
}): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  input.state.compiler.symbolAt(input.state.entrySourceFile).pipe(
    Effect.flatMap((moduleSymbol) =>
      moduleSymbol === undefined
        ? Effect.fail(EntryPointNotModule.make({ entryPoint: input.state.entryPoint }))
        : entryExportsForModule(input.state, moduleSymbol, input.resolveEntityId)),
  )

const isExternalStarExport = (state: ResolverState, star: StarExportInfo): Effect.Effect<boolean, ExtractFailure> =>
  state.compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile).pipe(
    Effect.map((path) => !isLocalPathOf({ path, localPaths: state.localPaths })),
  )

const starExportPathsFrom = (
  starExports: ReadonlyArray<StarExportInfo>, external: ReadonlyArray<boolean>,
): ReadonlyArray<string> => {
  const paths = new Set<string>()
  starExports.forEach((star, index) => {
    if (external[index] === true) paths.add(star.modulePath)
  })
  return [...paths].sort()
}

export const starExportPathsOf = (input: {
  readonly state: ResolverState
  readonly starExports: ReadonlyArray<StarExportInfo>
}): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.forEach(input.starExports, (star) => isExternalStarExport(input.state, star)).pipe(
    Effect.map((external) => starExportPathsFrom(input.starExports, external)),
  )

const importTypeSourcesOf = (files: ReadonlyArray<SourceFile>): ReadonlyArray<ImportTypeSource> =>
  files.flatMap((sourceFile) => importTypeUsesOf(sourceFile).map((use) => ({ use, sourceFile })))

const descriptorTargetOf = (
  state: ResolverState, use: ImportTypeUse,
): ImportTypeTarget => {
  const descriptor = state.descriptors.ensure({
    modulePath: use.modulePath,
    importKind: 'importType',
    exportName: use.exportName,
    localName: use.exportName,
    isTypeOnly: true,
  })
  return { targetId: descriptor.key, nestedQualifier: use.nestedQualifier }
}

const importTypeTargetOf = (
  state: ResolverState, source: ImportTypeSource,
): Effect.Effect<ImportTypeTarget | undefined, ExtractFailure> =>
  state.compiler.resolvedModulePath(source.use.moduleSpecifier, source.sourceFile).pipe(
    Effect.map((path) =>
      isLocalPathOf({ path, localPaths: state.localPaths }) ? undefined : descriptorTargetOf(state, source.use)),
  )

const importTypeTargetsMap = (
  sources: ReadonlyArray<ImportTypeSource>, targets: ReadonlyArray<ImportTypeTarget | undefined>,
): ReadonlyMap<Node, ImportTypeTarget> => {
  const map = new Map<Node, ImportTypeTarget>()
  sources.forEach((source, index) => {
    const target = targets[index]
    if (target !== undefined) map.set(source.use.node, target)
  })
  return map
}

export const importTypeTargetsOf = (input: {
  readonly state: ResolverState
  readonly files: ReadonlyArray<SourceFile>
}): Effect.Effect<ReadonlyMap<Node, ImportTypeTarget>, ExtractFailure> => {
  const sources = importTypeSourcesOf(input.files)
  return Effect.forEach(sources, (source) => importTypeTargetOf(input.state, source)).pipe(
    Effect.map((targets) => importTypeTargetsMap(sources, targets)),
  )
}

const allSymbolsByIdOf = (indexes: ReadonlyArray<FileIndex>): ReadonlyMap<number, Symbol> => {
  const map = new Map<number, Symbol>()
  indexes.forEach((index) =>
    index.symbolById.forEach((symbol, id) => {
      if (!map.has(id)) map.set(id, symbol)
    }))
  return map
}

const symbolIdsOf = (indexes: ReadonlyArray<FileIndex>): ReadonlyArray<number> => {
  const ids = new Set<number>()
  indexes.forEach((index) => index.symbolIdByNode.forEach((id) => ids.add(id)))
  return [...ids]
}

const entityIdEntryOf = (
  allSymbols: ReadonlyMap<number, Symbol>, symbolId: number, resolveEntityId: IdentifierEntityIdResolver,
): Effect.Effect<EntityIdEntry | undefined, CompilerFailure> => {
  const symbol = allSymbols.get(symbolId)
  return symbol === undefined
    ? Effect.undefined
    : resolveEntityId(symbol).pipe(
      Effect.map((entityId) => (entityId === undefined ? undefined : { symbolId, entityId })),
    )
}

const recordSymbolIdsOf = (indexes: ReadonlyArray<FileIndex>): ReadonlySet<number> => {
  const ids = new Set<number>()
  indexes.forEach((index) => index.declarations.forEach((record) => ids.add(record.symbolId)))
  return ids
}
const isEntityId = (entityId: string, recordSymbols: ReadonlySet<number>): boolean =>
  !entityId.startsWith('local:') || recordSymbols.has(Number(entityId.slice('local:'.length)))
const buildIdentifierTargets = (
  indexes: ReadonlyArray<FileIndex>, entries: ReadonlyArray<EntityIdEntry>,
  recordSymbols: ReadonlySet<number>,
): ReadonlyMap<Node, string> => {
  const entityIds = new Map<number, string>()
  entries.forEach((entry) => {
    if (isEntityId(entry.entityId, recordSymbols)) entityIds.set(entry.symbolId, entry.entityId)
  })
  const targets = new Map<Node, string>()
  indexes.forEach((index) => {
    index.symbolIdByNode.forEach((symbolId, node) => {
      const entityId = entityIds.get(symbolId)
      if (entityId !== undefined) targets.set(node, entityId)
    })
    index.declarations.forEach((record) => targets.set(record.nameNode, `local:${record.symbolId}`))
  })
  return targets
}

export const identifierTargetsOf = (input: {
  readonly indexes: ReadonlyArray<FileIndex>
  readonly resolveEntityId: IdentifierEntityIdResolver
}): Effect.Effect<ReadonlyMap<Node, string>, CompilerFailure> => {
  const allSymbols = allSymbolsByIdOf(input.indexes)
  const recordSymbols = recordSymbolIdsOf(input.indexes)
  return Effect.forEach(symbolIdsOf(input.indexes), (symbolId) => entityIdEntryOf(allSymbols, symbolId, input.resolveEntityId)).pipe(
    Effect.map((entries) => entries.filter(isDefined)),
    Effect.map((entries) => buildIdentifierTargets(input.indexes, entries, recordSymbols)),
  )
}
