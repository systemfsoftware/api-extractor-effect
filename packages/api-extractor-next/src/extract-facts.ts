import type { Node, SourceFile } from 'typescript/ast'
import { cutDeclarationAt } from './cut.js'
import { buildExtractionIndex, type ExtractionIndex } from './descriptors.js'
import { indexFile, type FileIndex, type LocalDeclarationRecord } from './file-index.js'
import type { ExtractionFacts, ImportInfo, RawDeclaration, RawEntityFact, RawPiece } from './model.js'
import { globalNamesOf, loadLocalSources, type LoadedSources, type OpenedProgram } from './program.js'
import type { ExtractReportRequest } from './request.schema.js'

type MutableFact = {
  readonly id: string
  readonly kind: 'local' | 'import'
  readonly localName: string
  readonly importInfo?: ImportInfo
  readonly declarations: ReadonlyArray<RawDeclaration>
  readonly exportNames: Array<string>
  readonly references: ReadonlyArray<string>
}

type FactState = {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly indexData: ExtractionIndex
  readonly localRecordsBySymbol: ReadonlyMap<number, ReadonlyArray<LocalDeclarationRecord>>
  readonly factsById: Map<string, MutableFact>
  readonly entityOrder: Array<MutableFact>
}

const directReferenceOf = (targetId: string, ownId: string): ReadonlyArray<string> =>
  targetId === ownId ? [] : [targetId]

const referencesOfPieces = (pieces: ReadonlyArray<RawPiece>, ownId: string): ReadonlyArray<string> =>
  pieces.flatMap((piece) => referencesOfPiece(piece, ownId))

const importTypeReferences = (piece: RawPiece, ownId: string): ReadonlyArray<string> => {
  if (piece.kind !== 'importType') return []
  return [
    ...directReferenceOf(piece.targetId, ownId),
    ...piece.typeArguments.flatMap((argument) => referencesOfPieces(argument, ownId)),
  ]
}

const referencesOfLeaf = (piece: RawPiece, ownId: string): ReadonlyArray<string> =>
  piece.kind === 'ref' ? directReferenceOf(piece.targetId, ownId) : importTypeReferences(piece, ownId)

const referencesOfPiece = (piece: RawPiece, ownId: string): ReadonlyArray<string> =>
  piece.kind === 'child' ? referencesOfPieces(piece.declaration.content, ownId) : referencesOfLeaf(piece, ownId)

const referencesOf = (declarations: ReadonlyArray<RawDeclaration>, ownId: string): ReadonlyArray<string> =>
  [...new Set(declarations.flatMap((declaration) => referencesOfPieces(declaration.content, ownId)))]

const packageDocumentationMatch = (entryText: string): string | undefined => {
  const match = /^\s*(\/\*\*[\s\S]*?\*\/)/.exec(entryText)
  return match?.[1]
}

const packageUsesDocumentation = (entryText: string): boolean => {
  const doc = packageDocumentationMatch(entryText)
  return doc === undefined ? false : /@packageDocumentation/i.test(doc)
}

type DirectiveField = 'typeReferenceDirectives' | 'libReferenceDirectives'

const directiveTextOf = (sourceFile: SourceFile, directive: { readonly pos: number; readonly end: number }): ReadonlyArray<string> => {
  const text = sourceFile.text.slice(directive.pos, directive.end)
  return text === '' ? [] : [text]
}

const directiveTexts = (input: {
  readonly sources: Iterable<SourceFile>
  readonly field: DirectiveField
}): ReadonlyArray<string> =>
  [...input.sources].flatMap((sourceFile) =>
    sourceFile[input.field].flatMap((directive) => directiveTextOf(sourceFile, directive)),
  )

const commentField = (comment: string | undefined): { readonly comment?: string } =>
  comment === undefined ? {} : { comment }

const variablePrefixField = (variablePrefix: string | undefined): { readonly variablePrefix?: string } =>
  variablePrefix === undefined ? {} : { variablePrefix }

const cutOptionsForRecord = (record: LocalDeclarationRecord) => ({
  isRoot: true,
  ...commentField(record.comment),
  ...variablePrefixField(record.variablePrefix),
})

const recordContext = (index: FileIndex, indexData: ExtractionIndex) => ({
  sourceFile: index.sourceFile,
  identifierTargets: indexData.identifierTargets,
  importTypeTargets: indexData.importTypeTargets,
  bindingRenames: new Map<Node, string>(),
})

const declarationsForRecord = (
  indexes: ReadonlyMap<string, FileIndex>,
  indexData: ExtractionIndex,
  record: LocalDeclarationRecord,
): ReadonlyArray<RawDeclaration> => {
  const index = indexes.get(record.filePath)
  if (index === undefined) return []
  return [
    cutDeclarationAt({
      node: record.node,
      context: recordContext(index, indexData),
      options: cutOptionsForRecord(record),
    }),
  ]
}

const declarationsForRecords = (
  records: ReadonlyArray<LocalDeclarationRecord>,
  indexes: ReadonlyMap<string, FileIndex>,
  indexData: ExtractionIndex,
): ReadonlyArray<RawDeclaration> =>
  records.flatMap((record) => declarationsForRecord(indexes, indexData, record))

const appendLocalRecord = (
  map: Map<number, Array<LocalDeclarationRecord>>,
  record: LocalDeclarationRecord,
): void => {
  const list = map.get(record.symbolId)
  if (list === undefined) {
    map.set(record.symbolId, [record])
    return
  }
  list.push(record)
}

const localRecordsBySymbolOf = (
  indexes: ReadonlyMap<string, FileIndex>,
): ReadonlyMap<number, ReadonlyArray<LocalDeclarationRecord>> => {
  const map = new Map<number, Array<LocalDeclarationRecord>>()
  indexes.forEach((index) => index.declarations.forEach((record) => appendLocalRecord(map, record)))
  return map
}

const registerFact = (state: FactState, fact: MutableFact): MutableFact => {
  state.factsById.set(fact.id, fact)
  state.entityOrder.push(fact)
  return fact
}

const recordsForSymbol = (state: FactState, symbolId: number): ReadonlyArray<LocalDeclarationRecord> => {
  const records = state.localRecordsBySymbol.get(symbolId)
  return records === undefined ? [] : records
}

const localFactOf = (state: FactState, id: string): MutableFact => {
  const symbolId = Number(id.slice('local:'.length))
  const records = recordsForSymbol(state, symbolId)
  const declarations = declarationsForRecords(records, state.indexes, state.indexData)
  const first = records[0]
  const localName = first === undefined ? id : first.localName
  return registerFact(state, {
    id,
    kind: 'local',
    localName,
    declarations,
    exportNames: [],
    references: referencesOf(declarations, id),
  })
}

const importFactOf = (state: FactState, id: string): MutableFact | undefined => {
  const descriptor = state.indexData.descriptors.get(id)
  if (descriptor === undefined) return undefined
  return registerFact(state, {
    id,
    kind: 'import',
    localName: descriptor.localName,
    importInfo: {
      modulePath: descriptor.modulePath,
      importKind: descriptor.importKind,
      exportName: descriptor.exportName,
      isTypeOnlyEverywhere: descriptor.isTypeOnlyEverywhere,
    },
    declarations: [],
    exportNames: [],
    references: [],
  })
}

const createFact = (state: FactState, id: string): MutableFact | undefined =>
  id.startsWith('local:') ? localFactOf(state, id) : importFactOf(state, id)

const ensureFact = (state: FactState, id: string): MutableFact | undefined => {
  const existing = state.factsById.get(id)
  return existing === undefined ? createFact(state, id) : existing
}

const addExportName = (fact: MutableFact, exportName: string): void => {
  if (!fact.exportNames.includes(exportName)) fact.exportNames.push(exportName)
}

const addEntryExport = (state: FactState, entry: { readonly exportName: string; readonly entityId: string }): void => {
  const fact = ensureFact(state, entry.entityId)
  if (fact === undefined) return
  addExportName(fact, entry.exportName)
}

const visitFact = (state: FactState, visited: Set<string>, id: string): void => {
  if (visited.has(id)) return
  visitNewFact(state, visited, id)
}

const visitNewFact = (state: FactState, visited: Set<string>, id: string): void => {
  const fact = ensureFact(state, id)
  if (fact === undefined) return
  visited.add(id)
  fact.references.forEach((reference) => visitFact(state, visited, reference))
}

const includeEntryExports = (state: FactState): void => {
  state.indexData.entryExports.forEach((entry) => addEntryExport(state, entry))
  const visited = new Set<string>()
  state.indexData.entryExports.forEach((entry) => visitFact(state, visited, entry.entityId))
}

const importInfoField = (importInfo: ImportInfo | undefined): { readonly importInfo?: ImportInfo } =>
  importInfo === undefined ? {} : { importInfo }

const rawFactOf = (fact: MutableFact): RawEntityFact => ({
  id: fact.id,
  kind: fact.kind,
  localName: fact.localName,
  ...importInfoField(fact.importInfo),
  declarations: fact.declarations,
  exportNames: fact.exportNames,
  references: fact.references,
})

const createFactState = (
  indexes: ReadonlyMap<string, FileIndex>,
  indexData: ExtractionIndex,
): FactState => ({
  indexes,
  indexData,
  localRecordsBySymbol: localRecordsBySymbolOf(indexes),
  factsById: new Map(),
  entityOrder: [],
})

const assembleFacts = (input: {
  readonly state: FactState
  readonly request: ExtractReportRequest
  readonly loaded: LoadedSources
  readonly entryText: string
  readonly globalNames: ReadonlyArray<string>
}): ExtractionFacts => ({
  packageName: input.request.packageName,
  entryPoint: input.request.entryPoint,
  entities: input.state.entityOrder.map(rawFactOf),
  entryExports: input.state.indexData.entryExports,
  starExportedExternalModulePaths: input.state.indexData.externalStarPaths,
  typeReferenceDirectives: directiveTexts({
    sources: input.loaded.files.values(),
    field: 'typeReferenceDirectives',
  }),
  libReferenceDirectives: directiveTexts({
    sources: input.loaded.files.values(),
    field: 'libReferenceDirectives',
  }),
  hasPackageDocumentation: packageUsesDocumentation(input.entryText),
  globalNames: input.globalNames,
})

const factsFromIndexes = (input: {
  readonly opened: OpenedProgram
  readonly request: ExtractReportRequest
  readonly loaded: LoadedSources
  readonly indexes: ReadonlyMap<string, FileIndex>
}): Promise<ExtractionFacts> => {
  const indexData = buildExtractionIndex({
    indexes: input.indexes,
    resolvedSpecifiers: input.loaded.resolvedSpecifiers,
    entryPath: input.opened.entryPath,
  })
  const state = createFactState(input.indexes, indexData)
  includeEntryExports(state)
  return globalNamesOf({
    checker: input.opened.checker,
    entrySourceFile: input.opened.entrySourceFile,
  }).then((globalNames) =>
    assembleFacts({
      state,
      request: input.request,
      loaded: input.loaded,
      entryText: input.opened.entrySourceFile.text,
      globalNames,
    }),
  )
}

const addIndex = (
  indexes: Map<string, FileIndex>,
  filePath: string,
  index: FileIndex,
): void => {
  indexes.set(filePath, index)
}

const indexSources = (input: {
  readonly opened: OpenedProgram
  readonly loaded: LoadedSources
}): Promise<{ readonly loaded: LoadedSources; readonly indexes: ReadonlyMap<string, FileIndex> }> => {
  const indexes = new Map<string, FileIndex>()
  const files = [...input.loaded.files]
  return files
    .reduce<Promise<void>>(
      (previous, [filePath, sourceFile]) =>
        previous.then(() =>
          indexFile({ checker: input.opened.checker, sourceFile }).then((index) =>
            addIndex(indexes, filePath, index),
          ),
        ),
      Promise.resolve(),
    )
    .then(() => ({ loaded: input.loaded, indexes }))
}

export const extractFacts = (input: {
  readonly opened: OpenedProgram
  readonly request: ExtractReportRequest
}): Promise<ExtractionFacts> =>
  loadLocalSources({
    program: input.opened.program,
    entrySourceFile: input.opened.entrySourceFile,
  })
    .then((loaded) => indexSources({ opened: input.opened, loaded }))
    .then((indexed) =>
      factsFromIndexes({
        opened: input.opened,
        request: input.request,
        loaded: indexed.loaded,
        indexes: indexed.indexes,
      }),
    )
