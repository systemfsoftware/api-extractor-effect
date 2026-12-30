import { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { Node, SourceFile } from 'typescript/ast'
import type { CompilerMethods } from './compiler.service.js'
import { EntryPointNotModule, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact } from './model.js'
import type {
  ExportResolver, ExternalStarTarget, IdentifierEntityIdResolver, ResolverState,
} from './resolver-types.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { StarExportInfo } from './syntax-imports.js'
import { importTypeUsesOf, type ImportTypeUse } from './syntax.js'

type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }
type ImportTypeTarget = { readonly targetId: string; readonly nestedQualifier: string }
type EntityIdEntry = { readonly symbolId: number; readonly entityId: string }
const isDefined = <T>(value: T | undefined): value is T => value !== undefined

const exportEntryOfSymbol = (
  resolveExport: ExportResolver, symbol: Symbol,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  resolveExport(symbol).pipe(
    Effect.map((resolution) =>
      resolution.kind === 'entity'
        ? [{ exportName: symbol.name, entityId: resolution.entityId }]
        : [],
    ),
  )

const entryExportsForModule = (
  state: ResolverState, moduleSymbol: Symbol, resolveExport: ExportResolver,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  state.compiler.exportsOf(moduleSymbol).pipe(
    Effect.flatMap((symbols) => Effect.forEach(symbols, (symbol) => exportEntryOfSymbol(resolveExport, symbol))),
    Effect.map((entries) => entries.flat()),
  )

export const entryExportsOf = (input: {
  readonly state: ResolverState
  readonly resolveExport: ExportResolver
}): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  input.state.compiler.symbolAt(input.state.entrySourceFile).pipe(
    Effect.flatMap((moduleSymbol) =>
      moduleSymbol === undefined
        ? Effect.fail(EntryPointNotModule.make({ entryPoint: input.state.entryPoint }))
        : entryExportsForModule(input.state, moduleSymbol, input.resolveExport)),
  )

const starTargetOf = (
  compiler: CompilerMethods, star: StarExportInfo,
): Effect.Effect<ExternalStarTarget, ExtractFailure> =>
  compiler.symbolAt(star.moduleSpecifier).pipe(
    Effect.flatMap((symbol) =>
      symbol === undefined
        ? Effect.succeed({ modulePath: star.modulePath, exportSymbolIds: new Set<number>() })
        : compiler.exportsOf(symbol).pipe(
          Effect.map((symbols) => ({
            modulePath: star.modulePath,
            exportSymbolIds: new Set(symbols.map((item) => item.id)),
          })),
        ),
    ),
  )

const externalStarTargetsFrom = (
  compiler: CompilerMethods, localPaths: ReadonlySet<string>, starExports: ReadonlyArray<StarExportInfo>,
): Effect.Effect<ReadonlyArray<ExternalStarTarget>, ExtractFailure> =>
  Effect.forEach(starExports, (star) =>
    compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile).pipe(
      Effect.flatMap((path) =>
        isLocalPathOf({ path, localPaths })
          ? Effect.succeed<ReadonlyArray<ExternalStarTarget>>([])
          : starTargetOf(compiler, star).pipe(Effect.map((target) => [target])),
      ),
    )).pipe(Effect.map((targets) => targets.flat()))

export const externalStarTargetsOf = (input: {
  readonly compiler: CompilerMethods
  readonly localPaths: ReadonlySet<string>
  readonly starExports: ReadonlyArray<StarExportInfo>
}): Effect.Effect<ReadonlyArray<ExternalStarTarget>, ExtractFailure> =>
  externalStarTargetsFrom(input.compiler, input.localPaths, input.starExports)

export const starExportPathsOf = (externalStars: ReadonlyArray<ExternalStarTarget>): ReadonlyArray<string> =>
  [...new Set(externalStars.map((star) => star.modulePath))].sort()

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
