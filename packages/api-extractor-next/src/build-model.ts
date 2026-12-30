import { Order } from 'effect'
import { effectiveDoc, parseDoc } from './doc.js'
import { printedRanksOf } from './listing/printed.js'
import type {
  ApiModel, Declaration, Entity, ExtractionFacts, ImportInfo, Piece, RawChildPiece,
  RawDeclaration, RawEntityFact, RawPiece, ReleaseTag, StarExportPath,
} from './model.js'
import { assignNames } from './naming.js'
import { sortKeyOf } from './ordering.js'

const TAG_RANK: Record<ReleaseTag, number> = { none: -1, internal: 0, alpha: 1, beta: 2, public: 3 }
const tagRank = (tag: ReleaseTag): number => TAG_RANK[tag]
const buildDeclaration = (raw: RawDeclaration, parentTag: ReleaseTag | undefined, packageName: string): Declaration => {
  const doc = effectiveDoc({ parsed: parseDoc({ commentText: raw.comment, kind: raw.kind, packageName }), parentTag })
  return {
    id: raw.id, kind: raw.kind, localName: raw.localName, private: raw.private, doc, warnings: [],
    content: raw.content.map((piece) => buildPiece(piece, doc.effectiveReleaseTag, packageName)),
  }
}
const buildChildPiece = (raw: RawChildPiece, parentTag: ReleaseTag, packageName: string): Piece => ({
  kind: 'child', declaration: buildDeclaration(raw.declaration, parentTag, packageName),
  separator: raw.separator, sortable: raw.sortable, synopsis: raw.synopsis,
})
const buildImportTypePiece = (
  raw: Extract<RawPiece, { readonly kind: 'importType' }>, parentTag: ReleaseTag, packageName: string,
): Piece => ({
  kind: 'importType', entityId: raw.targetId, nestedQualifier: raw.nestedQualifier,
  typeArguments: raw.typeArguments.map((argument) => argument.map((piece) => buildPiece(piece, parentTag, packageName))),
})
type NonChildRawPiece = Exclude<RawPiece, RawChildPiece>
type LeafRawPiece = Extract<RawPiece, { readonly kind: 'text' | 'brace' | 'ref' }>
const buildLeafPiece = (raw: LeafRawPiece): Piece =>
  raw.kind === 'ref' ? { kind: 'ref', entityId: raw.targetId, originalName: raw.originalName } : raw
const buildNonChildPiece = (raw: NonChildRawPiece, parentTag: ReleaseTag, packageName: string): Piece =>
  raw.kind === 'importType' ? buildImportTypePiece(raw, parentTag, packageName) : buildLeafPiece(raw)
const buildPiece = (raw: RawPiece, parentTag: ReleaseTag, packageName: string): Piece =>
  raw.kind === 'child' ? buildChildPiece(raw, parentTag, packageName) : buildNonChildPiece(raw, parentTag, packageName)

const higherTag = (highest: ReleaseTag, candidate: ReleaseTag): ReleaseTag =>
  tagRank(candidate) > tagRank(highest) ? candidate : highest
const maxTag = (declarations: ReadonlyArray<Declaration>): ReleaseTag =>
  declarations.map((declaration) => declaration.doc.effectiveReleaseTag).reduce(higherTag, 'none')
const isNamedSingle = (name: string | undefined): name is string => name !== undefined && name !== 'default'
const namedSingleFor = (name: string | undefined): string | undefined => (isNamedSingle(name) ? name : undefined)
const namedSingleExport = (name: string, count: number): string | undefined =>
  count === 1 ? namedSingleFor(name) : undefined
const singleExportName = (entity: RawEntityFact): string | undefined => {
  const single = entity.exportNames[0]
  return single === undefined ? undefined : namedSingleExport(single, entity.exportNames.length)
}
const idealNameOf = (entity: RawEntityFact): string => singleExportName(entity) ?? entity.localName
const sortedUnique = (values: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set(values)].sort((left, right) => Order.String(left, right))
const starPathsOf = (paths: ReadonlyArray<StarExportPath>): ReadonlyArray<StarExportPath> => {
  const byPath = new Map<string, boolean>()
  paths.forEach((item) => {
    const existing = byPath.get(item.path)
    byPath.set(item.path, existing === undefined ? item.typeOnly : existing && item.typeOnly)
  })
  return [...byPath.entries()]
    .map(([path, typeOnly]) => ({ path, typeOnly }))
    .sort((left, right) => Order.String(left.path, right.path))
}
const canonicalReferenceOf = (entity: RawEntityFact, packageName: string, nameForEmit: string): string => {
  const info = entity.importInfo
  return info === undefined ? `@${packageName}#${nameForEmit}` : `${info.modulePath}#${info.exportName}`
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
const typeOnlyNamesOf = (raw: RawEntityFact, exportNames: ReadonlyArray<string>): ReadonlyArray<string> => {
  const typeOnly = new Set(raw.typeOnlyExportNames ?? [])
  return exportNames.filter((name) => typeOnly.has(name))
}
const isSingleLocal = (raw: RawEntityFact, exportNames: ReadonlyArray<string>): boolean =>
  raw.kind === 'local' && exportNames.length === 1
const singleLocalName = (raw: RawEntityFact, exportNames: ReadonlyArray<string>): string | undefined =>
  isSingleLocal(raw, exportNames) ? exportNames[0] : undefined
const localInlineName = (raw: RawEntityFact, exportNames: ReadonlyArray<string>): string | undefined => {
  const single = singleLocalName(raw, exportNames)
  return isNamedSingle(single) ? single : undefined
}
const isTypeOnlyDeclarationKind = (kind: RawDeclaration['kind']): boolean => kind === 'interface' || kind === 'typeAlias'
const inlineExportIsTypeOnly = (raw: RawEntityFact): boolean =>
  raw.declarations.length > 0 && raw.declarations.every((declaration) => isTypeOnlyDeclarationKind(declaration.kind))
const shouldInlineExport = (
  raw: RawEntityFact, exportNames: ReadonlyArray<string>, typeOnlyExportNames: ReadonlyArray<string>, nameForEmit: string,
): boolean => {
  const inlineName = localInlineName(raw, exportNames)
  if (inlineName === undefined || inlineName !== nameForEmit) return false
  return !typeOnlyExportNames.includes(inlineName) || inlineExportIsTypeOnly(raw)
}
const buildEntity = (raw: RawEntityFact, packageName: string, nameForEmit: string, consumable: boolean): Entity => {
  const declarations = raw.declarations.map((declaration) => buildDeclaration(declaration, undefined, packageName))
  const exportNames = sortedUnique(raw.exportNames)
  const typeOnlyExportNames = typeOnlyNamesOf(raw, exportNames)
  return {
    id: raw.id, kind: raw.kind, localName: raw.localName, ...importInfoField(raw.importInfo), declarations, exportNames,
    typeOnlyExportNames, references: raw.references, nameForEmit, sortKey: sortKeyOf(nameForEmit),
    canonicalReference: canonicalReferenceOf(raw, packageName, nameForEmit), consumable,
    shouldInlineExport: shouldInlineExport(raw, exportNames, typeOnlyExportNames, nameForEmit),
    maxEffectiveReleaseTag: maxTag(declarations), ...namespaceExportsField(namespaceExportsOf(raw)),
  }
}
const nameAt = (names: ReadonlyArray<string>, index: number, fallback: string): string => names[index] ?? fallback

type ReachQueueItem = { readonly id: string; readonly viaNamespace: boolean }
const isNamespaceFact = (fact: RawEntityFact): boolean =>
  fact.namespaceExports !== undefined || fact.declarations.some((declaration) => declaration.kind === 'namespace')
const isPrintableFact = (fact: RawEntityFact): boolean =>
  fact.exportNames.length > 0 || fact.declarations.length > 0 || fact.namespaceExports !== undefined
const reachableIdsOf = (facts: ExtractionFacts): ReadonlyArray<string> => {
  const byId = new Map(facts.entities.map((entity) => [entity.id, entity]))
  const queue: Array<ReachQueueItem> = []
  const enqueue = (id: string, viaNamespace: boolean): void => { queue.push({ id, viaNamespace }) }
  facts.entryExports.forEach((entry) => enqueue(entry.entityId, false))
  facts.entities.forEach((fact) => {
    if (fact.consumed === true) enqueue(fact.id, true)
  })
  const expandedNamespaces = new Set<string>()
  const expandedMembers = new Set<string>()
  const reachable: Array<string> = []
  for (let index = 0; index < queue.length; index += 1) {
    const item = queue[index]
    if (item === undefined) continue
    const fact = byId.get(item.id)
    if (fact === undefined) continue
    reachable.push(item.id)
    if (isNamespaceFact(fact)) {
      if (!expandedNamespaces.has(fact.id)) {
        expandedNamespaces.add(fact.id)
        fact.references.forEach((reference) => enqueue(reference, true))
        fact.namespaceExports?.forEach((entry) => enqueue(entry.targetId, true))
      }
      continue
    }
    if (item.viaNamespace && !expandedMembers.has(fact.id)) {
      expandedMembers.add(fact.id)
      fact.references.forEach((reference) => enqueue(reference, true))
    }
  }
  return reachable.filter((id) => {
    const fact = byId.get(id)
    return fact !== undefined && isPrintableFact(fact)
  })
}

export const buildModel = (facts: ExtractionFacts): ApiModel => {
  const entries = facts.entities.map((entity) => ({ idealName: idealNameOf(entity), exportNames: entity.exportNames }))
  const names = assignNames({ entries, globalNames: facts.globalNames })
  const sortKeys = facts.entities.map((entity, index) => sortKeyOf(nameAt(names, index, entity.localName)))
  const order = facts.entities.map((_, index) => index).sort((left, right) =>
    Order.String(sortKeys[left] ?? '', sortKeys[right] ?? ''))
  const rankOfId = new Map<string, number>()
  order.forEach((entityIndex, rank) => {
    const entity = facts.entities[entityIndex]
    if (entity !== undefined) rankOfId.set(entity.id, rank)
  })
  const reachableRanks = reachableIdsOf(facts)
    .flatMap((id) => {
      const rank = rankOfId.get(id)
      return rank === undefined ? [] : [rank]
    })
    .sort((left, right) => left - right)
  const printedRanks = new Set(printedRanksOf(reachableRanks))
  const entities = order.flatMap((entityIndex, rank) => {
    const entity = facts.entities[entityIndex]
    if (entity === undefined) return []
    return [
      buildEntity(
        entity, facts.packageName, nameAt(names, entityIndex, entity.localName), printedRanks.has(rank),
      ),
    ]
  })
  return {
    packageName: facts.packageName, entryPoint: facts.entryPoint, entities,
    starExportedExternalModulePaths: starPathsOf(facts.starExportedExternalModulePaths),
    typeReferenceDirectives: sortedUnique(facts.typeReferenceDirectives),
    libReferenceDirectives: sortedUnique(facts.libReferenceDirectives),
    hasPackageDocumentation: facts.hasPackageDocumentation,
  }
}
