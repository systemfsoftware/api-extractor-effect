import { Effect, Order } from 'effect'
import type { Symbol } from 'typescript/async'
import {
  SyntaxKind, isExportDeclaration, isImportEqualsDeclaration, isNamedExports,
  type ExportDeclaration, type ExportSpecifier, type ImportEqualsDeclaration, type Node, type SourceFile,
} from 'typescript/ast'
import type { CompilerMethods } from './compiler.service.js'
import type { ImportDescriptorTable } from './descriptors.js'
import { EntryPointNotModule, UnwritableDeclaration, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact, StarExportPath } from './model.js'
import { qualifiedImportAliasesOf, type QualifiedImportAlias } from './resolver-equals.js'
import type {
  ExportResolver, ExternalStarTarget, IdentifierEntityIdResolver, IdentifierTarget, ResolverState,
} from './resolver-types.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { StarExportInfo } from './syntax-imports.js'
import { stringValueOf } from './syntax.js'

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
const exportedImportAliasOf = (sourceFile: SourceFile): ImportEqualsDeclaration | undefined =>
  sourceFile.statements.find((statement): statement is ImportEqualsDeclaration =>
    isImportEqualsDeclaration(statement) &&
    (statement.getModifiers() ?? []).some((modifier) => modifier.kind === SyntaxKind.ExportKeyword) &&
    statement.moduleReference.kind !== SyntaxKind.ExternalModuleReference,
  )
const exportedImportAliasError = (
  sourceFile: SourceFile, declaration: ImportEqualsDeclaration, entryPoint: string,
): Effect.Effect<never, CompilerFailure> => {
  const name = declaration.name.getText(sourceFile)
  const reference = declaration.moduleReference.getText(sourceFile)
  return Effect.fail(UnwritableDeclaration.make({
    entryPoint,
    declaration: name,
    reason: `an exported import alias is not supported; write it as \`export type ${name} = ${reference}\``,
  }))
}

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
const entryTypeOnlyNamesOf = (
  state: ResolverState, sourceFile: SourceFile,
): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const annotations = entryExportAnnotationsOf(sourceFile)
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
  input: { readonly state: ResolverState; readonly resolveExport: ExportResolver; readonly entryPoint: string },
  moduleSymbol: Symbol | undefined, typeOnlyNames: ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  moduleSymbol === undefined
    ? Effect.fail(EntryPointNotModule.make({ entryPoint: input.entryPoint }))
    : entryExportsForModule(input.state, moduleSymbol, input.resolveExport, typeOnlyNames)

export const entryExportsOf = (input: {
  readonly state: ResolverState
  readonly resolveExport: ExportResolver
  readonly sourceFile: SourceFile
  readonly entryPoint: string
}): Effect.Effect<ReadonlyArray<EntryExportFact>, CompilerFailure> =>
  Effect.gen(function* () {
    const exportedAlias = exportedImportAliasOf(input.sourceFile)
    if (exportedAlias !== undefined) {
      return yield* exportedImportAliasError(input.sourceFile, exportedAlias, input.entryPoint)
    }
    const typeOnlyNames = yield* entryTypeOnlyNamesOf(input.state, input.sourceFile)
    const moduleSymbol = yield* input.state.compiler.symbolAt(input.sourceFile)
    return yield* entryExportsForSymbol(input, moduleSymbol, typeOnlyNames)
  })

const starTargetOf = (
  compiler: CompilerMethods, star: StarExportInfo,
): Effect.Effect<ExternalStarTarget, ExtractFailure> =>
  compiler.symbolAt(star.moduleSpecifier).pipe(
    Effect.flatMap((symbol) =>
      symbol === undefined
        ? Effect.succeed({
          modulePath: star.modulePath, typeOnly: star.isTypeOnly,
          exportSymbolIds: new Set<number>(), sourceFile: star.sourceFile.fileName,
        })
        : compiler.exportsOf(symbol).pipe(
          Effect.map((symbols) => ({
            modulePath: star.modulePath,
            typeOnly: star.isTypeOnly,
            exportSymbolIds: new Set(symbols.map((item) => item.id)),
            sourceFile: star.sourceFile.fileName,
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
const entityIdsOf = (
  entries: ReadonlyArray<EntityIdEntry>,
  recordSymbols: ReadonlySet<number>,
): ReadonlyMap<number, string> => {
  const entityIds = new Map<number, string>()
  entries.forEach((entry) => {
    if (isEntityId(entry.entityId, recordSymbols)) entityIds.set(entry.symbolId, entry.entityId)
  })
  return entityIds
}

const buildIdentifierTargets = (
  indexes: ReadonlyArray<FileIndex>,
  entityIds: ReadonlyMap<number, string>,
  overrides: ReadonlyMap<number, IdentifierTarget>,
): ReadonlyMap<Node, IdentifierTarget> => {
  const targets = new Map<Node, IdentifierTarget>()
  indexes.forEach((index) => {
    index.symbolIdByNode.forEach((symbolId, node) => {
      const override = overrides.get(symbolId)
      const entityId = entityIds.get(symbolId)
      const target = override ?? (entityId === undefined
        ? undefined
        : { entityId, originalName: node.getText(index.sourceFile) })
      if (target !== undefined) targets.set(node, target)
    })
    index.declarations.forEach((record) => targets.set(record.nameNode, {
      entityId: `local:${record.symbolId}`,
      originalName: record.localName,
    }))
  })
  return targets
}

const unsupportedAliasInUse = (
  indexes: ReadonlyArray<FileIndex>,
  unsupported: ReadonlyMap<number, QualifiedImportAlias>,
): QualifiedImportAlias | undefined => {
  for (const index of indexes) {
    for (const [node, symbolId] of index.symbolIdByNode) {
      const alias = unsupported.get(symbolId)
      if (alias !== undefined && node !== alias.declarationNameNode) return alias
    }
  }
  return undefined
}

type AliasTargets = {
  readonly overrides: ReadonlyMap<number, IdentifierTarget>
  readonly unsupported: ReadonlyMap<number, QualifiedImportAlias>
}
const aliasTargetsOf = (aliases: ReadonlyArray<QualifiedImportAlias>): AliasTargets => {
  const overrides = new Map<number, IdentifierTarget>()
  const unsupported = new Map<number, QualifiedImportAlias>()
  aliases.forEach((alias) => {
    if (alias.target !== undefined) overrides.set(alias.aliasSymbolId, alias.target)
    else unsupported.set(alias.aliasSymbolId, alias)
  })
  return { overrides, unsupported }
}

export const identifierTargetsOf = (input: {
  readonly indexes: ReadonlyArray<FileIndex>
  readonly resolveEntityId: IdentifierEntityIdResolver
  readonly descriptors: ImportDescriptorTable
  readonly entryPoint: string
}): Effect.Effect<ReadonlyMap<Node, IdentifierTarget>, CompilerFailure> =>
  Effect.gen(function* () {
    const allSymbols = allSymbolsByIdOf(input.indexes)
    const recordSymbols = recordSymbolIdsOf(input.indexes)
    const entries = yield* Effect.forEach(
      symbolIdsOf(input.indexes),
      (symbolId) => entityIdEntryOf(allSymbols, symbolId, input.resolveEntityId),
    ).pipe(Effect.map((list) => list.filter(isDefined)))
    const entityIds = entityIdsOf(entries, recordSymbols)
    const aliases = qualifiedImportAliasesOf({
      indexes: input.indexes,
      entityIds,
      descriptors: input.descriptors,
    })
    const targets = aliasTargetsOf(aliases)
    const invalid = unsupportedAliasInUse(input.indexes, targets.unsupported)
    if (invalid !== undefined) {
      return yield* UnwritableDeclaration.make({
        entryPoint: input.entryPoint,
        declaration: invalid.declarationText,
        reason: invalid.unsupportedReason ?? 'the alias cannot be written',
      })
    }
    return buildIdentifierTargets(input.indexes, entityIds, targets.overrides)
  })
