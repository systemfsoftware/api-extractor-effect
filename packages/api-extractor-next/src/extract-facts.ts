import { Effect } from 'effect'
import type { Node, SourceFile } from 'typescript/ast'
import { Compiler, type CompilerSources } from './compiler.service.js'
import { cutDeclarationAt } from './cut.js'
import { indexFile, type FileIndex, type LocalDeclarationRecord } from './file-index.js'
import type { ExtractFailure } from './errors.schema.js'
import type { ExtractionFacts, ImportInfo, RawDeclaration, RawEntityFact, RawPiece } from './model.js'
import type { ExtractReportRequest } from './request.schema.js'
import { buildExtractionIndex, type ExtractionIndex, type NamespaceExportFact } from './resolver.js'

type MutableFactBase = {
  readonly id: string; readonly localName: string; readonly importInfo?: ImportInfo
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

const directReferenceOf = (targetId: string, ownId: string): ReadonlyArray<string> => (targetId === ownId ? [] : [targetId])
const referencesOfPieces = (pieces: ReadonlyArray<RawPiece>, ownId: string): ReadonlyArray<string> =>
  pieces.flatMap((piece) => referencesOfPiece(piece, ownId))
const importTypeReferences = (piece: RawPiece, ownId: string): ReadonlyArray<string> => {
  if (piece.kind !== 'importType') return []
  return [
    ...directReferenceOf(piece.targetId, ownId),
    ...piece.typeArguments.flatMap((argument) => referencesOfPieces(argument, ownId)),
  ]
}
const isRefOrNamespaceExportPiece = (
  piece: RawPiece,
): piece is Extract<RawPiece, { readonly kind: 'ref' | 'namespaceExport' }> =>
  piece.kind === 'ref' || piece.kind === 'namespaceExport'
const referencesOfLeaf = (piece: RawPiece, ownId: string): ReadonlyArray<string> => {
  if (isRefOrNamespaceExportPiece(piece)) return directReferenceOf(piece.targetId, ownId)
  return importTypeReferences(piece, ownId)
}
const referencesOfPiece = (piece: RawPiece, ownId: string): ReadonlyArray<string> =>
  piece.kind === 'child' ? referencesOfPieces(piece.declaration.content, ownId) : referencesOfLeaf(piece, ownId)
const referencesOf = (declarations: ReadonlyArray<RawDeclaration>, ownId: string): ReadonlyArray<string> =>
  [...new Set(declarations.flatMap((declaration) => referencesOfPieces(declaration.content, ownId)))]

const packageDocumentationMatch = (entryText: string): string | undefined => /^\s*(\/\*\*[\s\S]*?\*\/)/.exec(entryText)?.[1]
const packageUsesDocumentation = (entryText: string): boolean => {
  const doc = packageDocumentationMatch(entryText)
  return doc !== undefined && /@packageDocumentation/i.test(doc)
}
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
const cutOptionsForRecord = (record: LocalDeclarationRecord) => ({
  isRoot: true, ...commentField(record.comment), ...prefixField(record.variablePrefix),
})
const recordContext = (index: FileIndex, indexData: ExtractionIndex) => ({
  sourceFile: index.sourceFile, identifierTargets: indexData.identifierTargets,
  importTypeTargets: indexData.importTypeTargets, bindingRenames: new Map<Node, string>(),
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
const importFactOf = (state: FactState, id: string): MutableFact | undefined => {
  const descriptor = state.indexData.descriptors.get(id)
  if (descriptor === undefined) return undefined
  return registerFact(state, {
    id, kind: 'import', localName: descriptor.localName,
    importInfo: {
      modulePath: descriptor.modulePath, importKind: descriptor.importKind,
      exportName: descriptor.exportName, isTypeOnlyEverywhere: descriptor.isTypeOnlyEverywhere,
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
const namespaceFactOf = (state: FactState, id: string): MutableNamespaceFact => registerFact(state, {
  id, kind: 'namespace', localName: namespaceLocalNameOf(state.indexData.namespaceNames, id),
  declarations: [], exportNames: [], typeOnlyExportNames: [], references: [],
  namespaceExports: namespaceExportsOf(state.indexData.namespaceExports, id), consumed: false,
})
const importOrNamespaceFactOf = (state: FactState, id: string): MutableFact | undefined =>
  id.startsWith('namespace:') ? namespaceFactOf(state, id) : importFactOf(state, id)
const createFact = (state: FactState, id: string): MutableFact | undefined =>
  id.startsWith('local:') ? localFactOf(state, id) : importOrNamespaceFactOf(state, id)
const ensureFact = (state: FactState, id: string): MutableFact | undefined =>
  state.factsById.get(id) ?? createFact(state, id)
const addExportName = (fact: MutableFact, exportName: string): void => {
  if (!fact.exportNames.includes(exportName)) fact.exportNames.push(exportName)
}
const addTypeOnlyExportName = (fact: MutableFact, exportName: string): void => {
  if (!fact.typeOnlyExportNames.includes(exportName)) fact.typeOnlyExportNames.push(exportName)
}
const addEntryExport = (
  state: FactState,
  entry: { readonly exportName: string; readonly entityId: string; readonly typeOnly?: true },
): void => {
  const fact = ensureFact(state, entry.entityId)
  if (fact === undefined) return
  addExportName(fact, entry.exportName)
  if (entry.typeOnly === true) addTypeOnlyExportName(fact, entry.exportName)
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
  if (fact === undefined) return
  visited.add(id)
  fact.references.forEach((reference) => visitFact(state, visited, reference))
  visitNamespaceExports(state, visited, fact)
}
const includeEntryExports = (state: FactState): void => {
  state.indexData.entryExports.forEach((entry) => addEntryExport(state, entry))
  const visited = new Set<string>()
  state.indexData.entryExports.forEach((entry) => visitFact(state, visited, entry.entityId))
}
const importInfoField = (importInfo: ImportInfo | undefined): { readonly importInfo?: ImportInfo } =>
  importInfo === undefined ? {} : { importInfo }
const consumedField = (consumed: boolean): { readonly consumed?: true } => (consumed ? { consumed: true } : {})
type NamespaceTargets = { readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly targetId: string }> }
const namespaceTargetsOf = (namespaceExports: ReadonlyArray<NamespaceExportFact> | undefined): NamespaceTargets =>
  namespaceExports === undefined ? {} : { namespaceExports: namespaceExports.map((item) => ({ exportName: item.exportName, targetId: item.entityId })) }
const rawBaseOf = (fact: MutableFact) => ({
  id: fact.id, localName: fact.localName, ...importInfoField(fact.importInfo),
  exportNames: fact.exportNames, typeOnlyExportNames: fact.typeOnlyExportNames,
  references: fact.references, ...consumedField(fact.consumed),
})
type RawBase = ReturnType<typeof rawBaseOf>
const rawLocalFactOf = (fact: MutableLocalFact, base: RawBase): RawEntityFact => ({ ...base, kind: 'local', declarations: fact.declarations })
const rawNamespaceFactOf = (fact: MutableNamespaceFact, base: RawBase): RawEntityFact => ({
  ...base, kind: 'namespace', declarations: [], namespaceExports: namespaceTargetsOf(fact.namespaceExports).namespaceExports ?? [],
})
const rawImportFactOf = (fact: MutableImportFact, base: RawBase): RawEntityFact => ({ ...base, kind: 'import', declarations: fact.declarations, ...namespaceTargetsOf(fact.namespaceExports) })
const rawNonLocalFactOf = (fact: Exclude<MutableFact, MutableLocalFact>, base: RawBase): RawEntityFact =>
  fact.kind === 'namespace' ? rawNamespaceFactOf(fact, base) : rawImportFactOf(fact, base)
const rawFactOf = (fact: MutableFact): RawEntityFact => {
  const base = rawBaseOf(fact); return fact.kind === 'local' ? rawLocalFactOf(fact, base) : rawNonLocalFactOf(fact, base)
}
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
  readonly state: FactState; readonly request: ExtractReportRequest; readonly loaded: CompilerSources
  readonly entryText: string; readonly globalNames: ReadonlyArray<string>
}): ExtractionFacts => ({
  packageName: input.request.packageName, entryPoint: input.request.entryPoint,
  entities: input.state.entityOrder.map(rawFactOf), entryExports: input.state.indexData.entryExports,
  starExportedExternalModulePaths: input.state.indexData.externalStarPaths,
  typeReferenceDirectives: directiveTexts({ sources: input.loaded.files, field: 'typeReferenceDirectives' }),
  libReferenceDirectives: directiveTexts({ sources: input.loaded.files, field: 'libReferenceDirectives' }),
  hasPackageDocumentation: packageUsesDocumentation(input.entryText), globalNames: input.globalNames,
})
const factsFromIndexes = (input: {
  readonly request: ExtractReportRequest; readonly loaded: CompilerSources
  readonly indexes: ReadonlyMap<string, FileIndex>
}): Effect.Effect<ExtractionFacts, ExtractFailure, Compiler> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const indexData = yield* buildExtractionIndex({ loaded: input.loaded, indexes: input.indexes })
    const state = createFactState(input.indexes, indexData)
    includeEntryExports(state)
    const globalNames = yield* compiler.namesInScope
    return assembleFacts({
      state, request: input.request, loaded: input.loaded,
      entryText: input.loaded.entrySourceFile.text, globalNames,
    })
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
  readonly request: ExtractReportRequest; readonly loaded: CompilerSources
}): Effect.Effect<ExtractionFacts, ExtractFailure, Compiler> =>
  indexSources(input.loaded).pipe(
    Effect.flatMap((indexes) => factsFromIndexes({ request: input.request, loaded: input.loaded, indexes })),
  )
