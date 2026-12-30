import { Effect, Order } from 'effect'
import type { Symbol } from 'typescript/async'
import { isExportDeclaration, isNamedExports, isNamespaceExport, type Node, type SourceFile } from 'typescript/ast'
import type { ExtractFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact, StarExportPath } from './model.js'
import type { ResolverState } from './resolver-types.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { EntityIdResolver } from './resolver-namespace.js'
import type { StarExportInfo } from './syntax-imports.js'
import { importTypeUsesOf, stringValueOf, type ImportTypeUse } from './syntax.js'

type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }
type ImportTypeTarget = { readonly targetId: string; readonly nestedQualifier: string }
type EntityIdEntry = { readonly symbolId: number; readonly entityId: string }
const isDefined = <T>(value: T | undefined): value is T => value !== undefined

type EntryStar = { readonly moduleSpecifier: Node; readonly sourceFile: SourceFile; readonly isTypeOnly: boolean }
type EntryExportAnnotations = { readonly explicit: Map<string, boolean>; readonly stars: ReadonlyArray<EntryStar> }

const entryExportAnnotationsOf = (sourceFile: SourceFile): EntryExportAnnotations => {
  const explicit = new Map<string, boolean>()
  const stars: Array<EntryStar> = []
  sourceFile.statements.forEach((statement) => {
    if (!isExportDeclaration(statement)) return
    const clause = statement.exportClause
    if (clause === undefined) {
      if (statement.moduleSpecifier !== undefined) {
        stars.push({ moduleSpecifier: statement.moduleSpecifier, sourceFile, isTypeOnly: statement.isTypeOnly })
      }
      return
    }
    if (isNamedExports(clause)) {
      clause.elements.forEach((element) => {
        const name = stringValueOf(element.name) ?? element.name.getText(sourceFile)
        explicit.set(name, statement.isTypeOnly || element.isTypeOnly)
      })
      return
    }
    if (isNamespaceExport(clause)) {
      const name = stringValueOf(clause.name) ?? clause.name.getText(sourceFile)
      explicit.set(name, statement.isTypeOnly)
    }
  })
  return { explicit, stars }
}

const loadedModuleNamesAt = (state: ResolverState, star: EntryStar): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const path = yield* state.compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile)
    if (path === undefined) return []
    const loaded = yield* state.compiler.sourceFiles
    const target = loaded.files.find((file) => file.fileName === path)
    if (target === undefined) return []
    const moduleSymbol = yield* state.compiler.symbolAt(target)
    if (moduleSymbol === undefined) return []
    const symbols = yield* state.compiler.exportsOf(moduleSymbol)
    return symbols.map((symbol) => symbol.name)
  })

const starTargetNamesOf = (state: ResolverState, star: EntryStar): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  loadedModuleNamesAt(state, star).pipe(
    Effect.flatMap((names) =>
      names.length > 0
        ? Effect.succeed(names)
        : state.compiler.symbolAt(star.moduleSpecifier).pipe(
          Effect.flatMap((symbol) =>
            symbol === undefined
              ? Effect.succeed([])
              : state.compiler.exportsOf(symbol).pipe(Effect.map((symbols) => symbols.map((item) => item.name))),
          ),
        ),
    ),
  )

const entryTypeOnlyNamesOf = (state: ResolverState): Effect.Effect<ReadonlySet<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const annotations = entryExportAnnotationsOf(state.entrySourceFile)
    const starValue = new Set<string>()
    const starTypeOnly = new Set<string>()
    for (const star of annotations.stars) {
      const names = yield* starTargetNamesOf(state, star)
      const target = star.isTypeOnly ? starTypeOnly : starValue
      names.forEach((name) => target.add(name))
    }
    const typeOnly = new Set<string>()
    const names = new Set([...annotations.explicit.keys(), ...starValue, ...starTypeOnly])
    names.forEach((name) => {
      if (starValue.has(name)) return
      const explicit = annotations.explicit.get(name)
      if (explicit === true || (explicit === undefined && starTypeOnly.has(name))) typeOnly.add(name)
    })
    return typeOnly
  })

const exportEntryOfSymbol = (
  resolveEntityId: EntityIdResolver, symbol: Symbol, typeOnlyNames: ReadonlySet<string>,
): Effect.Effect<EntryExportFact | undefined, ExtractFailure> =>
  resolveEntityId(symbol).pipe(
    Effect.map((entityId) =>
      entityId === undefined
        ? undefined
        : {
          exportName: symbol.name,
          entityId,
          ...(typeOnlyNames.has(symbol.name) ? { typeOnly: true as const } : {}),
        },
    ),
  )

const entryExportsForModule = (
  state: ResolverState, moduleSymbol: Symbol, resolveEntityId: EntityIdResolver,
  typeOnlyNames: ReadonlySet<string>,
): Effect.Effect<ReadonlyArray<EntryExportFact>, ExtractFailure> =>
  state.compiler.exportsOf(moduleSymbol).pipe(
    Effect.flatMap((symbols) =>
      Effect.forEach(symbols, (symbol) => exportEntryOfSymbol(resolveEntityId, symbol, typeOnlyNames)),
    ),
    Effect.map((entries) => entries.filter(isDefined)),
  )

export const entryExportsOf = (input: {
  readonly state: ResolverState
  readonly resolveEntityId: EntityIdResolver
}): Effect.Effect<ReadonlyArray<EntryExportFact>, ExtractFailure> =>
  Effect.gen(function* () {
    const typeOnlyNames = yield* entryTypeOnlyNamesOf(input.state)
    const moduleSymbol = yield* input.state.compiler.symbolAt(input.state.entrySourceFile)
    return moduleSymbol === undefined
      ? []
      : yield* entryExportsForModule(input.state, moduleSymbol, input.resolveEntityId, typeOnlyNames)
  })

const isExternalStarExport = (state: ResolverState, star: StarExportInfo): Effect.Effect<boolean, ExtractFailure> =>
  state.compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile).pipe(
    Effect.map((path) => !isLocalPathOf({ path, localPaths: state.localPaths })),
  )

const starExportPathsFrom = (
  starExports: ReadonlyArray<StarExportInfo>, external: ReadonlyArray<boolean>,
): ReadonlyArray<StarExportPath> => {
  const byPath = new Map<string, boolean>()
  starExports.forEach((star, index) => {
    if (external[index] !== true) return
    const existing = byPath.get(star.modulePath)
    byPath.set(star.modulePath, existing === undefined ? star.isTypeOnly : existing && star.isTypeOnly)
  })
  return [...byPath.entries()]
    .map(([path, typeOnly]) => ({ path, typeOnly }))
    .sort((left, right) => Order.String(left.path, right.path))
}

export const starExportPathsOf = (input: {
  readonly state: ResolverState
  readonly starExports: ReadonlyArray<StarExportInfo>
}): Effect.Effect<ReadonlyArray<StarExportPath>, ExtractFailure> =>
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
  allSymbols: ReadonlyMap<number, Symbol>, symbolId: number, resolveEntityId: EntityIdResolver,
): Effect.Effect<EntityIdEntry | undefined, ExtractFailure> => {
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
  readonly resolveEntityId: EntityIdResolver
}): Effect.Effect<ReadonlyMap<Node, string>, ExtractFailure> => {
  const allSymbols = allSymbolsByIdOf(input.indexes)
  const recordSymbols = recordSymbolIdsOf(input.indexes)
  return Effect.forEach(symbolIdsOf(input.indexes), (symbolId) => entityIdEntryOf(allSymbols, symbolId, input.resolveEntityId)).pipe(
    Effect.map((entries) => entries.filter(isDefined)),
    Effect.map((entries) => buildIdentifierTargets(input.indexes, entries, recordSymbols)),
  )
}
