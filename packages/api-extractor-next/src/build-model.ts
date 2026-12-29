import { Order } from 'effect'
import { effectiveDoc, parseDoc } from './doc.js'
import type {
  ApiModel,
  Declaration,
  Entity,
  ExtractionFacts,
  ImportInfo,
  Piece,
  RawChildPiece,
  RawDeclaration,
  RawEntityFact,
  RawPiece,
  ReleaseTag,
} from './model.js'
import { assignNames } from './naming.js'
import { sortByKey, sortKeyOf } from './ordering.js'

const TAG_RANK: Record<ReleaseTag, number> = {
  none: -1,
  internal: 0,
  alpha: 1,
  beta: 2,
  public: 3,
}

const tagRank = (tag: ReleaseTag): number => TAG_RANK[tag]

const buildDeclaration = (
  raw: RawDeclaration,
  parentTag: ReleaseTag | undefined,
  packageName: string,
): Declaration => {
  const doc = effectiveDoc({
    parsed: parseDoc({ commentText: raw.comment, kind: raw.kind, packageName }),
    parentTag,
  })
  const content = raw.content.map((piece) => buildPiece(piece, doc.effectiveReleaseTag, packageName))
  return {
    id: raw.id,
    kind: raw.kind,
    localName: raw.localName,
    private: raw.private,
    doc,
    warnings: [],
    content,
  }
}

const buildChildPiece = (raw: RawChildPiece, parentTag: ReleaseTag, packageName: string): Piece => ({
  kind: 'child',
  declaration: buildDeclaration(raw.declaration, parentTag, packageName),
  separator: raw.separator,
  sortable: raw.sortable,
  synopsis: raw.synopsis,
})

const buildImportTypePiece = (
  raw: Extract<RawPiece, { readonly kind: 'importType' }>,
  parentTag: ReleaseTag,
  packageName: string,
): Piece => ({
  kind: 'importType',
  entityId: raw.targetId,
  nestedQualifier: raw.nestedQualifier,
  typeArguments: raw.typeArguments.map((argument) =>
    argument.map((piece) => buildPiece(piece, parentTag, packageName)),
  ),
})

type NonChildRawPiece = Exclude<RawPiece, RawChildPiece>
type LeafRawPiece = Extract<RawPiece, { readonly kind: 'text' | 'brace' | 'ref' }>

const buildNonChildPiece = (raw: NonChildRawPiece, parentTag: ReleaseTag, packageName: string): Piece =>
  raw.kind === 'importType' ? buildImportTypePiece(raw, parentTag, packageName) : buildLeafPiece(raw)

const buildLeafPiece = (raw: LeafRawPiece): Piece =>
  raw.kind === 'ref' ? { kind: 'ref', entityId: raw.targetId, originalName: raw.originalName } : raw

const buildPiece = (raw: RawPiece, parentTag: ReleaseTag, packageName: string): Piece =>
  raw.kind === 'child' ? buildChildPiece(raw, parentTag, packageName) : buildNonChildPiece(raw, parentTag, packageName)

const higherTag = (highest: ReleaseTag, candidate: ReleaseTag): ReleaseTag =>
  tagRank(candidate) > tagRank(highest) ? candidate : highest

const maxTag = (declarations: ReadonlyArray<Declaration>): ReleaseTag =>
  declarations.map((declaration) => declaration.doc.effectiveReleaseTag).reduce(higherTag, 'none')

const namedSingleExport = (name: string, count: number): string | undefined =>
  [count === 1, name !== 'default'].every(Boolean) ? name : undefined

const singleExportName = (entity: RawEntityFact): string | undefined => {
  const single = entity.exportNames[0]
  return single === undefined ? undefined : namedSingleExport(single, entity.exportNames.length)
}

const idealNameOf = (entity: RawEntityFact): string => {
  const single = singleExportName(entity)
  return single === undefined ? entity.localName : single
}

const compareStrings = (left: string, right: string): number => Order.String(left, right)

const sortedUnique = (values: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set(values)].sort(compareStrings)

const canonicalReferenceOf = (entity: RawEntityFact, packageName: string, nameForEmit: string): string => {
  const info = entity.importInfo
  return info === undefined
    ? `@${packageName}#${nameForEmit}`
    : `${info.modulePath}#${info.exportName}`
}

const importInfoField = (importInfo: ImportInfo | undefined): { readonly importInfo?: ImportInfo } =>
  importInfo === undefined ? {} : { importInfo }

const namespaceExportsField = (
  namespaceExports: ReadonlyArray<{ readonly exportName: string; readonly entityId: string }> | undefined,
): { readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly entityId: string }> } =>
  namespaceExports === undefined ? {} : { namespaceExports }

const namespaceExportsOf = (
  raw: RawEntityFact,
): ReadonlyArray<{ readonly exportName: string; readonly entityId: string }> | undefined => {
  const namespaceExports = raw.namespaceExports
  return namespaceExports === undefined
    ? undefined
    : namespaceExports.map((item) => ({ exportName: item.exportName, entityId: item.targetId }))
}

const shouldInlineExport = (raw: RawEntityFact, exportNames: ReadonlyArray<string>, nameForEmit: string): boolean => {
  const singleExport = exportNames[0]
  return [
    raw.kind === 'local',
    exportNames.length === 1,
    singleExport !== undefined,
    singleExport !== 'default',
    nameForEmit === singleExport,
  ].every(Boolean)
}

const buildEntity = (raw: RawEntityFact, packageName: string, nameForEmit: string): Entity => {
  const declarations = raw.declarations.map((declaration) =>
    buildDeclaration(declaration, undefined, packageName),
  )
  const exportNames = sortedUnique(raw.exportNames)
  const namespaceExports = namespaceExportsOf(raw)
  return {
    id: raw.id,
    kind: raw.kind,
    localName: raw.localName,
    ...importInfoField(raw.importInfo),
    declarations,
    exportNames,
    references: raw.references,
    nameForEmit,
    sortKey: sortKeyOf(nameForEmit),
    canonicalReference: canonicalReferenceOf(raw, packageName, nameForEmit),
    consumable: exportNames.length > 0,
    shouldInlineExport: shouldInlineExport(raw, exportNames, nameForEmit),
    maxEffectiveReleaseTag: maxTag(declarations),
    ...namespaceExportsField(namespaceExports),
  }
}

const nameAt = (names: ReadonlyArray<string>, index: number, fallback: string): string => {
  const name = names[index]
  return name === undefined ? fallback : name
}

export const buildModel = (facts: ExtractionFacts): ApiModel => {
  const entries = facts.entities.map((entity) => ({
    idealName: idealNameOf(entity),
    exportNames: entity.exportNames,
  }))
  const names = assignNames({ entries, globalNames: facts.globalNames })
  const entities = facts.entities.map((entity, index) =>
    buildEntity(entity, facts.packageName, nameAt(names, index, entity.localName)),
  )
  return {
    packageName: facts.packageName,
    entryPoint: facts.entryPoint,
    entities: sortByKey(entities),
    starExportedExternalModulePaths: sortedUnique(facts.starExportedExternalModulePaths),
    typeReferenceDirectives: sortedUnique(facts.typeReferenceDirectives),
    libReferenceDirectives: sortedUnique(facts.libReferenceDirectives),
    hasPackageDocumentation: facts.hasPackageDocumentation,
  }
}
