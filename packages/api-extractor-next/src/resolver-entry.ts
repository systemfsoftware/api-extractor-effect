import { Effect, Order } from 'effect'
import type { Symbol } from 'typescript/async'
import { isExportDeclaration, isNamedExports, type ExportDeclaration, type ExportSpecifier, type Node, type SourceFile } from 'typescript/ast'
import type { CompilerMethods } from './compiler.service.js'
import { EntryPointNotModule, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact, StarExportPath } from './model.js'
import type {
  ExportResolver, ExternalStarTarget, IdentifierEntityIdResolver, ResolverState,
} from './resolver-types.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { StarExportInfo } from './syntax-imports.js'
import { importTypeUsesOf, stringValueOf, type ImportTypeUse } from './syntax.js'

type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }
type ImportTypeTarget = { readonly targetId: string; readonly nestedQualifier: string }
type EntityIdEntry = { readonly symbolId: number; readonly entityId: string }
const isDefined = <T>(value: T | undefined): value is T => value !== undefined

type EntryStar = { readonly moduleSpecifier: Node; readonly sourceFile: SourceFile; readonly isTypeOnly: boolean }
type EntryExportAnnotation = { readonly name: string; readonly typeOnly: boolean }
type EntryExportAnnotations = {
  readonly explicit: ReadonlyArray<EntryExportAnnotation>
  readonly stars: ReadonlyArray<EntryStar>
}

const exportDeclarationsOf = (sourceFile: SourceFile): ReadonlyArray<ExportDeclaration> =>
  sourceFile.statements.filter(isExportDeclaration)
const specifierNameOf = (sourceFile: SourceFile, node: Node): string =>
  stringValueOf(node) ?? node.getText(sourceFile)
const combinedTypeOnly = (left: boolean, right: boolean): boolean => left || right
const namedAnnotationOf = (
  sourceFile: SourceFile, declaration: ExportDeclaration, element: ExportSpecifier,
): EntryExportAnnotation => ({
  name: specifierNameOf(sourceFile, element.name),
  typeOnly: combinedTypeOnly(declaration.isTypeOnly, element.isTypeOnly),
})
const namedClauseAnnotationsOf = (
  sourceFile: SourceFile, declaration: ExportDeclaration, clause: { readonly elements: ReadonlyArray<ExportSpecifier> },
): ReadonlyArray<EntryExportAnnotation> =>
  clause.elements.map((element) => namedAnnotationOf(sourceFile, declaration, element))
const namespaceClauseAnnotationsOf = (
  sourceFile: SourceFile, declaration: ExportDeclaration, clause: { readonly name: Node },
): ReadonlyArray<EntryExportAnnotation> => [
  { name: specifierNameOf(sourceFile, clause.name), typeOnly: declaration.isTypeOnly },
]
const clauseAnnotationsOf = (
  sourceFile: SourceFile, declaration: ExportDeclaration, clause: NonNullable<ExportDeclaration['exportClause']>,
): ReadonlyArray<EntryExportAnnotation> =>
  isNamedExports(clause)
    ? namedClauseAnnotationsOf(sourceFile, declaration, clause)
    : namespaceClauseAnnotationsOf(sourceFile, declaration, clause)
const exportClauseAnnotationsOf = (
  sourceFile: SourceFile, declaration: ExportDeclaration,
): ReadonlyArray<EntryExportAnnotation> => {
  const clause = declaration.exportClause
  return clause === undefined ? [] : clauseAnnotationsOf(sourceFile, declaration, clause)
}
const explicitAnnotationsOf = (sourceFile: SourceFile): ReadonlyArray<EntryExportAnnotation> =>
  exportDeclarationsOf(sourceFile).flatMap((declaration) => exportClauseAnnotationsOf(sourceFile, declaration))
const starOfDeclaration = (sourceFile: SourceFile, declaration: ExportDeclaration): ReadonlyArray<EntryStar> =>
  declaration.moduleSpecifier === undefined
    ? []
    : [{ moduleSpecifier: declaration.moduleSpecifier, sourceFile, isTypeOnly: declaration.isTypeOnly }]
const starsOf = (sourceFile: SourceFile): ReadonlyArray<EntryStar> =>
  exportDeclarationsOf(sourceFile)
    .filter((declaration) => declaration.exportClause === undefined)
    .flatMap((declaration) => starOfDeclaration(sourceFile, declaration))
const entryExportAnnotationsOf = (sourceFile: SourceFile): EntryExportAnnotations => ({
  explicit: explicitAnnotationsOf(sourceFile),
  stars: starsOf(sourceFile),
})

const uniqueStrings = (values: ReadonlyArray<string>): ReadonlyArray<string> =>
  values.reduce<ReadonlyArray<string>>((unique, value) => (unique.includes(value) ? unique : [...unique, value]), [])
const exportedNamesOfSymbol = (state: ResolverState, symbol: Symbol): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  state.compiler.exportsOf(symbol).pipe(Effect.map((symbols) => symbols.map((item) => item.name)))
const loadedFileAt = (state: ResolverState, star: EntryStar): Effect.Effect<SourceFile | undefined, ExtractFailure> =>
  Effect.gen(function* () {
    const path = yield* state.compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile)
    if (path === undefined) return undefined
    const loaded = yield* state.compiler.sourceFiles
    return loaded.files.find((file) => file.fileName === path)
  })
const symbolAtLoadedFile = (
  state: ResolverState, file: SourceFile | undefined,
): Effect.Effect<Symbol | undefined, ExtractFailure> =>
  file === undefined ? Effect.undefined : state.compiler.symbolAt(file)
const namesAtSymbol = (
  state: ResolverState, symbol: Symbol | undefined,
): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  symbol === undefined ? Effect.succeed([]) : exportedNamesOfSymbol(state, symbol)
const loadedModuleNamesAt = (state: ResolverState, star: EntryStar): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const file = yield* loadedFileAt(state, star)
    const symbol = yield* symbolAtLoadedFile(state, file)
    return yield* namesAtSymbol(state, symbol)
  })
const moduleSymbolNamesAt = (
  state: ResolverState, specifier: Node,
): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const symbol = yield* state.compiler.symbolAt(specifier)
    return yield* namesAtSymbol(state, symbol)
  })
const starTargetNamesOf = (state: ResolverState, star: EntryStar): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const names = yield* loadedModuleNamesAt(state, star)
    if (names.length > 0) return names
    return yield* moduleSymbolNamesAt(state, star.moduleSpecifier)
  })

type StarNames = { readonly isTypeOnly: boolean; readonly names: ReadonlyArray<string> }
type EntryTypeOnlySets = { readonly value: ReadonlyArray<string>; readonly typeOnly: ReadonlyArray<string> }
const starNamesOf = (
  state: ResolverState, stars: ReadonlyArray<EntryStar>,
): Effect.Effect<ReadonlyArray<StarNames>, ExtractFailure> =>
  Effect.forEach(stars, (star) =>
    starTargetNamesOf(state, star).pipe(Effect.map((names) => ({ isTypeOnly: star.isTypeOnly, names }))),
  )
const starNamesWhere = (entries: ReadonlyArray<StarNames>, typeOnly: boolean): ReadonlyArray<string> =>
  uniqueStrings(entries.filter((entry) => entry.isTypeOnly === typeOnly).flatMap((entry) => entry.names))
const typeOnlySetsOf = (entries: ReadonlyArray<StarNames>): EntryTypeOnlySets => ({
  value: starNamesWhere(entries, false),
  typeOnly: starNamesWhere(entries, true),
})
const explicitMapOf = (
  annotations: ReadonlyArray<EntryExportAnnotation>,
): ReadonlyMap<string, boolean> => new Map(annotations.map((annotation) => [annotation.name, annotation.typeOnly]))
const explicitOrDefault = (explicit: boolean | undefined, sets: EntryTypeOnlySets, name: string): boolean =>
  explicit === undefined ? sets.typeOnly.includes(name) : explicit
const isTypeOnlyName = (
  name: string, explicit: ReadonlyMap<string, boolean>, sets: EntryTypeOnlySets,
): boolean => !sets.value.includes(name) && explicitOrDefault(explicit.get(name), sets, name)
const candidateNamesOf = (
  annotations: EntryExportAnnotations, entries: ReadonlyArray<StarNames>,
): ReadonlyArray<string> =>
  uniqueStrings([...annotations.explicit.map((annotation) => annotation.name), ...entries.flatMap((entry) => entry.names)])
const entryTypeOnlyNamesOf = (state: ResolverState): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const annotations = entryExportAnnotationsOf(state.entrySourceFile)
    const entries = yield* starNamesOf(state, annotations.stars)
    const sets = typeOnlySetsOf(entries)
    const explicit = explicitMapOf(annotations.explicit)
    return candidateNamesOf(annotations, entries).filter((name) => isTypeOnlyName(name, explicit, sets))
  })

const typeOnlyFieldOf = (typeOnly: boolean): { readonly typeOnly?: true } => (typeOnly ? { typeOnly: true } : {})
const entryExportFactOf = (
  symbol: Symbol, entityId: string, typeOnlyNames: ReadonlyArray<string>,
): EntryExportFact =>
  ({ exportName: symbol.name, entityId, ...typeOnlyFieldOf(typeOnlyNames.includes(symbol.name)) })
const exportEntryOfSymbol = (
  resolveExport: ExportResolver, symbol: Symbol, typeOnlyNames: ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  resolveExport(symbol).pipe(
    Effect.map((resolution) =>
      resolution.kind === 'entity'
        ? [entryExportFactOf(symbol, resolution.entityId, typeOnlyNames)]
        : [],
    ),
  )

const entryExportsForModule = (
  state: ResolverState, moduleSymbol: Symbol, resolveExport: ExportResolver,
  typeOnlyNames: ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  state.compiler.exportsOf(moduleSymbol).pipe(
    Effect.flatMap((symbols) =>
      Effect.forEach(symbols, (symbol) => exportEntryOfSymbol(resolveExport, symbol, typeOnlyNames)),
    ),
    Effect.map((entries) => entries.flat()),
  )
const entryExportsForSymbol = (
  input: { readonly state: ResolverState; readonly resolveExport: ExportResolver },
  moduleSymbol: Symbol | undefined, typeOnlyNames: ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  moduleSymbol === undefined
    ? Effect.fail(EntryPointNotModule.make({ entryPoint: input.state.entryPoint }))
    : entryExportsForModule(input.state, moduleSymbol, input.resolveExport, typeOnlyNames)

export const entryExportsOf = (input: {
  readonly state: ResolverState
  readonly resolveExport: ExportResolver
}): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  Effect.gen(function* () {
    const typeOnlyNames = yield* entryTypeOnlyNamesOf(input.state)
    const moduleSymbol = yield* input.state.compiler.symbolAt(input.state.entrySourceFile)
    return yield* entryExportsForSymbol(input, moduleSymbol, typeOnlyNames)
  })

const starTargetOf = (
  compiler: CompilerMethods, star: StarExportInfo,
): Effect.Effect<ExternalStarTarget, ExtractFailure> =>
  compiler.symbolAt(star.moduleSpecifier).pipe(
    Effect.flatMap((symbol) =>
      symbol === undefined
        ? Effect.succeed({ modulePath: star.modulePath, typeOnly: star.isTypeOnly, exportSymbolIds: new Set<number>() })
        : compiler.exportsOf(symbol).pipe(
          Effect.map((symbols) => ({
            modulePath: star.modulePath,
            typeOnly: star.isTypeOnly,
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

const existingAnd = (left: boolean, right: boolean): boolean => left && right
const mergeStarTypeOnly = (existing: boolean | undefined, next: boolean): boolean =>
  existing === undefined ? next : existingAnd(existing, next)
const starPathOfEntry = ([path, typeOnly]: readonly [string, boolean]): StarExportPath => ({ path, typeOnly })
const starPathsOfFlags = (flags: Map<string, boolean>): ReadonlyArray<StarExportPath> =>
  Array.from(flags.entries()).map(starPathOfEntry).sort((left, right) => Order.String(left.path, right.path))
const starTargetFlagsOf = (targets: ReadonlyArray<ExternalStarTarget>): Map<string, boolean> =>
  targets.reduce<Map<string, boolean>>((byPath, target) => {
    byPath.set(target.modulePath, mergeStarTypeOnly(byPath.get(target.modulePath), target.typeOnly))
    return byPath
  }, new Map<string, boolean>())

export const externalStarTargetsOf = (input: {
  readonly compiler: CompilerMethods
  readonly localPaths: ReadonlySet<string>
  readonly starExports: ReadonlyArray<StarExportInfo>
}): Effect.Effect<ReadonlyArray<ExternalStarTarget>, ExtractFailure> =>
  externalStarTargetsFrom(input.compiler, input.localPaths, input.starExports)

export const starExportPathsOf = (externalStars: ReadonlyArray<ExternalStarTarget>): ReadonlyArray<StarExportPath> =>
  starPathsOfFlags(starTargetFlagsOf(externalStars))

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
