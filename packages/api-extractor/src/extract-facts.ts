import { Effect, Match, pipe } from 'effect'
import type { Node, SourceFile } from 'typescript/ast'
import { extractAugmentations } from './augmentations.js'
import { Compiler, type CompilerMethods, type CompilerSources } from './compiler.service.js'
import { cutDeclarationAt } from './cut.js'
import { indexFile, type FileIndex, type LocalDeclarationRecord } from './file-index.js'
import { UnwritableDeclaration, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type { ExtractionFacts, ImportInfo, RawAugmentation, RawDeclaration, RawEntityFact, RawPiece } from './model.js'
import { entityIdsOfPieces } from './piece-ids.js'
import type { ResolvedExtractRequest } from './request.schema.js'
import { buildExtractionIndex, type ExtractionIndex, type NamespaceExportFact } from './resolver.js'
import { packageDocumentationRangeOf } from './syntax.js'

type MutableFactBase = {
  readonly id: string; readonly localName: string; readonly importInfo?: ImportInfo
  readonly modulePath?: string
  readonly exportNames: Array<string>; readonly typeOnlyExportNames: Array<string>
  readonly references: ReadonlyArray<string>; consumed: boolean
}
type MutableLocalFact = MutableFactBase & {
  readonly kind: 'local'; readonly declarations: readonly [RawDeclaration, ...RawDeclaration[]]; readonly namespaceExports?: undefined
}
type MutableImportFact = MutableFactBase & {
  readonly kind: 'import'; readonly declarations: ReadonlyArray<RawDeclaration>
  readonly namespaceExports?: ReadonlyArray<NamespaceExportFact>
}
type MutableNamespaceFact = MutableFactBase & {
  readonly kind: 'namespace'; readonly declarations: readonly []
  readonly namespaceExports: ReadonlyArray<NamespaceExportFact>
}
type MutableFact = MutableLocalFact | MutableImportFact | MutableNamespaceFact
type FactState = {
  readonly indexes: ReadonlyMap<string, FileIndex>; readonly indexData: ExtractionIndex
  readonly localRecordsBySymbol: ReadonlyMap<number, ReadonlyArray<LocalDeclarationRecord>>
  readonly consumedIds: ReadonlySet<string>; readonly factsById: Map<string, MutableFact>; readonly entityOrder: Array<MutableFact>
}

const referencesOf = (declarations: ReadonlyArray<RawDeclaration>, ownId: string): ReadonlyArray<string> => {
  const ids = entityIdsOfPieces(() => true)(declarations.flatMap((declaration) => declaration.content))
  return [...new Set(ids)].filter((id) => id !== ownId)
}
const packageDocumentationField = (doc: string | undefined): { readonly packageDocumentation?: string } =>
  doc === undefined ? {} : { packageDocumentation: doc }
type DirectiveField = 'typeReferenceDirectives' | 'libReferenceDirectives'
const directiveTextOf = (sourceFile: SourceFile, directive: { readonly pos: number; readonly end: number }): ReadonlyArray<string> => {
  const text = sourceFile.text.slice(directive.pos, directive.end)
  return text === '' ? [] : [text]
}
const directiveTexts = (input: { readonly sources: Iterable<SourceFile>; readonly field: DirectiveField }): ReadonlyArray<string> =>
  [...input.sources].flatMap((sourceFile) =>
    sourceFile[input.field].flatMap((directive) => directiveTextOf(sourceFile, directive)),
  )
const commentField = (comment: string | undefined): { readonly comment?: string } => (comment === undefined ? {} : { comment })
const prefixField = (variablePrefix: string | undefined): { readonly variablePrefix?: string } =>
  variablePrefix === undefined ? {} : { variablePrefix }
const anonymousNameField = (
  record: LocalDeclarationRecord,
): { readonly anonymousName?: { readonly entityId: string; readonly originalName: string } } =>
  record.anonymousDefault === true
    ? { anonymousName: { entityId: `local:${record.symbolId}`, originalName: record.localName } }
    : {}
const cutOptionsForRecord = (record: LocalDeclarationRecord) => ({
  isRoot: true, localName: record.localName,
  ...commentField(record.comment), ...prefixField(record.variablePrefix),
  ...anonymousNameField(record),
})
const recordContext = (index: FileIndex, indexData: ExtractionIndex) => ({
  sourceFile: index.sourceFile, identifierTargets: indexData.identifierTargets,
  importTypeTargets: indexData.importTypeTargets, shadowedNames: index.shadowedNames,
  bindingRenames: new Map<Node, string>(),
})
const declarationsForRecord = (
  indexes: ReadonlyMap<string, FileIndex>, indexData: ExtractionIndex, record: LocalDeclarationRecord,
): ReadonlyArray<RawDeclaration> => {
  const index = indexes.get(record.filePath)
  if (index === undefined) return []
  return [cutDeclarationAt({ node: record.node, context: recordContext(index, indexData), options: cutOptionsForRecord(record) })]
}
const declarationsForRecords = (
  records: ReadonlyArray<LocalDeclarationRecord>, indexes: ReadonlyMap<string, FileIndex>, indexData: ExtractionIndex,
): ReadonlyArray<RawDeclaration> => records.flatMap((record) => declarationsForRecord(indexes, indexData, record))
const appendLocalRecord = (map: Map<number, Array<LocalDeclarationRecord>>, record: LocalDeclarationRecord): void => {
  const list = map.get(record.symbolId)
  if (list === undefined) { map.set(record.symbolId, [record]); return }
  list.push(record)
}
const localRecordsBySymbolOf = (indexes: ReadonlyMap<string, FileIndex>): ReadonlyMap<number, ReadonlyArray<LocalDeclarationRecord>> => {
  const map = new Map<number, Array<LocalDeclarationRecord>>()
  indexes.forEach((index) => index.declarations.forEach((record) => appendLocalRecord(map, record)))
  return map
}
const registerFact = <F extends MutableFact>(state: FactState, fact: F): F => {
  fact.consumed = state.consumedIds.has(fact.id)
  state.factsById.set(fact.id, fact)
  state.entityOrder.push(fact)
  return fact
}
const recordsForSymbol = (state: FactState, symbolId: number): ReadonlyArray<LocalDeclarationRecord> =>
  state.localRecordsBySymbol.get(symbolId) ?? []
const brokenInvariant = (message: string): never => {
  throw new Error(`api-extractor-next invariant: ${message}`)
}
const firstLocalName = (records: ReadonlyArray<LocalDeclarationRecord>, id: string): string => {
  const first = records[0]
  return first === undefined ? brokenInvariant(`local entity ${id} has no declaration record`) : first.localName
}
const nonEmpty = <T>(items: ReadonlyArray<T>, message: string): readonly [T, ...T[]] => {
  const [first, ...rest] = items
  return first === undefined ? brokenInvariant(message) : [first, ...rest]
}
const localFactOf = (state: FactState, id: string): MutableLocalFact => {
  const records = recordsForSymbol(state, Number(id.slice('local:'.length)))
  const declarations = nonEmpty(declarationsForRecords(records, state.indexes, state.indexData), `local entity ${id} has no declarations`)
  return registerFact(state, {
    id, kind: 'local', localName: firstLocalName(records, id), declarations, exportNames: [], typeOnlyExportNames: [],
    references: referencesOf(declarations, id), consumed: false,
  })
}
const namespaceExportsField = (namespaceExports: ReadonlyArray<NamespaceExportFact> | undefined): { readonly namespaceExports?: ReadonlyArray<NamespaceExportFact> } =>
  namespaceExports === undefined ? {} : { namespaceExports }
const importFactOf = (state: FactState, id: string): MutableFact => {
  const descriptor = state.indexData.descriptors.get(id)
  if (descriptor === undefined) return brokenInvariant(`import entity ${id} has no descriptor`)
  return registerFact(state, {
    id, kind: 'import', localName: descriptor.localName,
    importInfo: {
      modulePath: descriptor.modulePath, importKind: descriptor.importKind,
      exportName: descriptor.exportName, isTypeOnlyEverywhere: descriptor.isTypeOnlyEverywhere,
      ...(descriptor.typeOnlyStyle === undefined ? {} : { typeOnlyStyle: descriptor.typeOnlyStyle }),
    },
    declarations: [], exportNames: [], typeOnlyExportNames: [], references: [],
    ...namespaceExportsField(state.indexData.namespaceExports.get(id)), consumed: false,
  })
}
const namespaceLocalNameOf = (names: ReadonlyMap<string, string>, id: string): string => {
  const name = names.get(id)
  return name === undefined ? brokenInvariant(`namespace entity ${id} has no name`) : name
}
const namespaceExportsOf = (
  exports: ReadonlyMap<string, ReadonlyArray<NamespaceExportFact>>, id: string,
): ReadonlyArray<NamespaceExportFact> => exports.get(id) ?? []
const modulePathField = (modulePath: string | undefined): { readonly modulePath?: string } =>
  modulePath === undefined ? {} : { modulePath }
const namespaceFactOf = (state: FactState, id: string): MutableNamespaceFact => registerFact(state, {
  id, kind: 'namespace', localName: namespaceLocalNameOf(state.indexData.namespaceNames, id),
  ...modulePathField(state.indexData.namespaceModulePaths.get(id)),
  declarations: [], exportNames: [], typeOnlyExportNames: [], references: [],
  namespaceExports: namespaceExportsOf(state.indexData.namespaceExports, id), consumed: false,
})
const importOrNamespaceFactOf = (state: FactState, id: string): MutableFact =>
  id.startsWith('namespace:') ? namespaceFactOf(state, id) : importFactOf(state, id)
const createFact = (state: FactState, id: string): MutableFact =>
  id.startsWith('local:') ? localFactOf(state, id) : importOrNamespaceFactOf(state, id)
const ensureFact = (state: FactState, id: string): MutableFact =>
  state.factsById.get(id) ?? createFact(state, id)
const addExportName = (fact: MutableFact, exportName: string): void => {
  if (!fact.exportNames.includes(exportName)) fact.exportNames.push(exportName)
}
const addTypeOnlyExportName = (fact: MutableFact, exportName: string): void => {
  if (!fact.typeOnlyExportNames.includes(exportName)) fact.typeOnlyExportNames.push(exportName)
}
const addEntryExportName = (
  fact: MutableFact, entry: { readonly exportName: string; readonly typeOnly?: true },
): void => {
  addExportName(fact, entry.exportName)
  if (entry.typeOnly === true) addTypeOnlyExportName(fact, entry.exportName)
}
const addEntryExport = (
  state: FactState,
  entry: { readonly exportName: string; readonly entityId: string; readonly typeOnly?: true },
): void => {
  addEntryExportName(ensureFact(state, entry.entityId), entry)
}
const visitFact = (state: FactState, visited: Set<string>, id: string): void => {
  if (visited.has(id)) return
  visitNewFact(state, visited, id)
}
const visitNamespaceExports = (state: FactState, visited: Set<string>, fact: MutableFact): void => {
  const entries = fact.namespaceExports
  if (entries === undefined) return
  entries.forEach((entry) => visitFact(state, visited, entry.entityId))
}
const visitNewFact = (state: FactState, visited: Set<string>, id: string): void => {
  const fact = ensureFact(state, id)
  visited.add(id)
  fact.references.forEach((reference) => visitFact(state, visited, reference))
  visitNamespaceExports(state, visited, fact)
}
const includeEntryExports = (state: FactState): void => {
  state.indexData.entryExports.forEach((entry) => addEntryExport(state, entry))
  const visited = new Set<string>()
  state.indexData.entryExports.forEach((entry) => visitFact(state, visited, entry.entityId))
}
const includeAugmentationFacts = (state: FactState, augmentation: RawAugmentation): void => {
  const visited = new Set<string>()
  entityIdsOfPieces(() => true)(augmentation.declaration.content)
    .forEach((id) => visitFact(state, visited, id))
}
const importInfoField = (importInfo: ImportInfo | undefined): { readonly importInfo?: ImportInfo } =>
  importInfo === undefined ? {} : { importInfo }
const consumedField = (consumed: boolean): { readonly consumed?: true } => (consumed ? { consumed: true } : {})
type NamespaceTargets = { readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly targetId: string }> }
const namespaceTargetsOf = (namespaceExports: ReadonlyArray<NamespaceExportFact> | undefined): NamespaceTargets =>
  namespaceExports === undefined ? {} : { namespaceExports: namespaceExports.map((item) => ({ exportName: item.exportName, targetId: item.entityId })) }
const rawBaseOf = (fact: MutableFact) => ({
  id: fact.id, localName: fact.localName, ...importInfoField(fact.importInfo),
  ...modulePathField(fact.modulePath),
  exportNames: fact.exportNames, typeOnlyExportNames: fact.typeOnlyExportNames,
  references: fact.references, ...consumedField(fact.consumed),
})
type RawBase = ReturnType<typeof rawBaseOf>
const rawLocalFactOf = (fact: MutableLocalFact, base: RawBase): RawEntityFact => ({ ...base, kind: 'local', declarations: fact.declarations })
const rawNamespaceFactOf = (fact: MutableNamespaceFact, base: RawBase): RawEntityFact => ({
  ...base, kind: 'namespace', declarations: [], namespaceExports: namespaceTargetsOf(fact.namespaceExports).namespaceExports ?? [],
})
const rawImportFactOf = (fact: MutableImportFact, base: RawBase): RawEntityFact => ({ ...base, kind: 'import', declarations: fact.declarations, ...namespaceTargetsOf(fact.namespaceExports) })
const rawFactMatch = pipe(
  Match.fn((_base: RawBase, fact: MutableFact) => fact),
  Match.discriminatorsExhaustive('kind')({
    local: (fact, base) => rawLocalFactOf(fact, base),
    import: (fact, base) => rawImportFactOf(fact, base),
    namespace: (fact, base) => rawNamespaceFactOf(fact, base),
  }),
)
const rawFactOf = (fact: MutableFact): RawEntityFact =>
  rawFactMatch(rawBaseOf(fact), fact)
const consumedIdsOf = (indexData: ExtractionIndex): ReadonlySet<string> => {
  const ids = new Set<string>()
  indexData.namespaceExports.forEach((entries) => entries.forEach((entry) => ids.add(entry.entityId)))
  return ids
}
const createFactState = (indexes: ReadonlyMap<string, FileIndex>, indexData: ExtractionIndex): FactState => ({
  indexes, indexData, localRecordsBySymbol: localRecordsBySymbolOf(indexes), consumedIds: consumedIdsOf(indexData),
  factsById: new Map(), entityOrder: [],
})
const assembleFacts = (input: {
  readonly state: FactState; readonly request: ResolvedExtractRequest; readonly loaded: CompilerSources
  readonly globalNames: ReadonlyArray<string>
  readonly augmentations?: ReadonlyArray<import('./model.js').RawAugmentation>
}): ExtractionFacts => {
  const firstEntry = input.loaded.entries[0]
  const packageDocumentation = firstEntry === undefined
    ? undefined
    : packageDocumentationRangeOf(firstEntry.sourceFile)?.comment
  return {
    packageName: input.request.packageName,
    entryPoint: input.request.entryPoint ?? firstEntry?.entryPoint ?? '',
    entries: input.state.indexData.entries.map((entry) => ({
      exportPath: entry.exportPath,
      entryPoint: entry.entryPoint,
      entryExports: entry.entryExports,
      starExportedExternalModulePaths: entry.starExportedExternalModulePaths,
    })),
    entities: input.state.entityOrder.map(rawFactOf), entryExports: input.state.indexData.entryExports,
    ...(input.augmentations === undefined ? {} : { augmentations: input.augmentations }),
    starExportedExternalModulePaths: input.state.indexData.externalStarPaths,
    typeReferenceDirectives: directiveTexts({ sources: input.loaded.files, field: 'typeReferenceDirectives' }),
    libReferenceDirectives: directiveTexts({ sources: input.loaded.files, field: 'libReferenceDirectives' }),
    hasPackageDocumentation: packageDocumentation !== undefined,
    ...packageDocumentationField(packageDocumentation), globalNames: input.globalNames,
  }
}
const heritageTargetIdsOf = (facts: ExtractionFacts): ReadonlySet<string> => {
  const ids = new Set<string>()
  const visitPieces = (pieces: ReadonlyArray<RawPiece>): void => {
    pieces.forEach((piece) => {
      if (piece.kind === 'ref') {
        if (piece.heritage === true) ids.add(piece.entityId)
        return
      }
      if (piece.kind === 'child') { visitPieces(piece.declaration.content); return }
      if (piece.kind === 'importType') piece.typeArguments.forEach((argument) => visitPieces(argument))
    })
  }
  facts.entities.forEach((entity) => entity.declarations.forEach((declaration) => visitPieces(declaration.content)))
  return ids
}
const withConstructSignatures = (
  input: {
    readonly facts: ExtractionFacts
    readonly state: FactState
    readonly compiler: CompilerMethods
  },
): Effect.Effect<ExtractionFacts, ExtractFailure> => {
  const targetIds = heritageTargetIdsOf(input.facts)
  return Effect.forEach(input.facts.entities, (entity) => {
    const isHeritageConst = entity.kind === 'local' &&
      targetIds.has(entity.id) &&
      entity.declarations.some((declaration) => declaration.kind === 'variable' && declaration.isConst === true)
    if (!isHeritageConst) return Effect.succeed(entity)
    const symbolId = Number(entity.id.slice('local:'.length))
    const record = input.state.localRecordsBySymbol.get(symbolId)?.[0]
    if (record === undefined) return Effect.succeed(entity)
    return input.compiler.hasConstructSignatures(record.nameNode).pipe(
      Effect.map((hasConstructSignatures) => hasConstructSignatures ? { ...entity, hasConstructSignatures: true as const } : entity),
    )
  }).pipe(Effect.map((entities) => ({ ...input.facts, entities })))
}
const factsFromIndexes = (input: {
  readonly request: ResolvedExtractRequest; readonly loaded: CompilerSources
  readonly indexes: ReadonlyMap<string, FileIndex>
}): Effect.Effect<ExtractionFacts, CompilerFailure, Compiler> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const firstEntry = input.loaded.entries[0]
    const primaryEntryPoint = input.request.entryPoint ?? firstEntry?.label ?? ''
    const indexData = yield* buildExtractionIndex({
      loaded: input.loaded, indexes: input.indexes, entryPoint: primaryEntryPoint,
    })
    const state = createFactState(input.indexes, indexData)
    const invalidEntry = indexData.entries.find((entry) => entry.entryExports.some((item) =>
      item.entityId.startsWith('local:') &&
      !state.localRecordsBySymbol.has(Number(item.entityId.slice('local:'.length)))))
    const invalidExport = invalidEntry?.entryExports.find((entry) =>
      entry.entityId.startsWith('local:') &&
      !state.localRecordsBySymbol.has(Number(entry.entityId.slice('local:'.length))))
    if (invalidEntry !== undefined && invalidExport !== undefined) {
      return yield* UnwritableDeclaration.make({
        entryPoint: invalidEntry.label,
        declaration: invalidExport.exportName,
        reason: 'the export resolves through an alias whose declaration is not a source declaration record',
      })
    }
    includeEntryExports(state)
    const augmentations = yield* extractAugmentations({
      request: input.request, loaded: input.loaded, indexes: input.indexes, indexData,
    })
    augmentations.forEach((augmentation) => includeAugmentationFacts(state, augmentation))
    const globalNames = yield* compiler.namesInScope
    const facts = assembleFacts({
      state, request: input.request, loaded: input.loaded, globalNames, augmentations,
    })
    return yield* withConstructSignatures({ facts, state, compiler })
  })
const indexSources = (
  loaded: CompilerSources,
): Effect.Effect<ReadonlyMap<string, FileIndex>, ExtractFailure, Compiler> =>
  Effect.forEach(loaded.files, (sourceFile) =>
    indexFile({ sourceFile }).pipe(Effect.map((index) => ({ filePath: sourceFile.fileName, index })))).pipe(
    Effect.map((entries) => {
      const indexes = new Map<string, FileIndex>()
      entries.forEach((entry) => indexes.set(entry.filePath, entry.index))
      return indexes
    }),
  )
export const extractFactsFromLoaded = (input: {
  readonly request: ResolvedExtractRequest; readonly loaded: CompilerSources
}): Effect.Effect<ExtractionFacts, CompilerFailure, Compiler> =>
  indexSources(input.loaded).pipe(
    Effect.flatMap((indexes) => factsFromIndexes({ request: input.request, loaded: input.loaded, indexes })),
  )
