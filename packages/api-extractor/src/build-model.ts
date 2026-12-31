import { Match, Order, pipe } from 'effect'
import { effectiveDoc, parseDoc, publicCommentOf } from './doc.js'
import type {
  ApiModel, Augmentation, Declaration, Entity, ExtractionFacts, ImportInfo, Piece, RawChildPiece,
  RawAugmentation, RawDeclaration, RawEntityFact, RawPiece, ReleaseTag, StarExportPath,
} from './model.js'
import { inlineUnexportedModuleMembers } from './module-member-output.js'
import { assignNames } from './naming.js'
import { entityIdsOfPieces } from './piece-ids.js'
import { sortKeyOf } from './ordering.js'
import { shadowedNamesByEntity } from './shadowed-names.js'

const TAG_RANK: Record<ReleaseTag, number> = { none: -1, internal: 0, alpha: 1, beta: 2, public: 3 }
const tagRank = (tag: ReleaseTag): number => TAG_RANK[tag]
const commentField = (comment: string | undefined): { readonly comment?: string } =>
  comment === undefined ? {} : { comment }
const isConstField = (isConst: true | undefined): { readonly isConst?: true } =>
  isConst === undefined ? {} : { isConst }
const heritageField = (heritage: true | undefined): { readonly heritage?: true } =>
  heritage === undefined ? {} : { heritage }
const qualifierField = (qualifier: true | undefined): { readonly qualifier?: true } =>
  qualifier === undefined ? {} : { qualifier }
const modulePathField = (modulePath: string | undefined): { readonly modulePath?: string } =>
  modulePath === undefined ? {} : { modulePath }
const packageDocumentationField = (doc: string | undefined): { readonly packageDocumentation?: string } =>
  doc === undefined ? {} : { packageDocumentation: doc }
const buildDeclaration = (raw: RawDeclaration, parentTag: ReleaseTag | undefined, packageName: string): Declaration => {
  const doc = effectiveDoc({ parsed: parseDoc({ commentText: raw.comment, kind: raw.kind, packageName }), parentTag })
  return {
    id: raw.id, kind: raw.kind, localName: raw.localName, private: raw.private, ...isConstField(raw.isConst),
    ...commentField(publicCommentOf(raw.comment)), doc,
    warnings: [], content: raw.content.map((piece) => buildPiece(piece, doc.effectiveReleaseTag, packageName)),
  }
}
const buildAugmentation = (raw: RawAugmentation, packageName: string): Augmentation => ({
  id: raw.id, kind: raw.kind, ...(raw.moduleName === undefined ? {} : { moduleName: raw.moduleName }),
  owners: raw.owners, sortKey: raw.sortKey,
  declaration: buildDeclaration(raw.declaration, undefined, packageName),
})
const buildChildPiece = (raw: RawChildPiece, parentTag: ReleaseTag, packageName: string): Piece => ({
  kind: 'child', declaration: buildDeclaration(raw.declaration, parentTag, packageName),
  separator: raw.separator, sortable: raw.sortable, synopsis: raw.synopsis,
})
const buildImportTypePiece = (
  raw: Extract<RawPiece, { readonly kind: 'importType' }>, parentTag: ReleaseTag, packageName: string,
): Piece => ({
  kind: 'importType', entityId: raw.entityId, nestedQualifier: raw.nestedQualifier,
  typeArguments: raw.typeArguments.map((argument) => argument.map((piece) => buildPiece(piece, parentTag, packageName))),
})
const buildPieceMatch = pipe(
  Match.fn((_parentTag: ReleaseTag, _packageName: string, raw: RawPiece) => raw),
  Match.discriminatorsExhaustive('kind')({
    text: (raw) => raw,
    brace: (raw) => raw,
    ref: (raw): Piece => ({
      kind: 'ref', entityId: raw.entityId, originalName: raw.originalName,
      ...heritageField(raw.heritage), ...qualifierField(raw.qualifier),
    }),
    namespaceExport: (raw): Piece => ({
      kind: 'namespaceExport',
      entityId: raw.entityId,
      originalName: raw.originalName,
      exportedName: raw.exportedName,
    }),
    importType: (raw, parentTag, packageName) => buildImportTypePiece(raw, parentTag, packageName),
    child: (raw, parentTag, packageName) => buildChildPiece(raw, parentTag, packageName),
  }),
)
const buildPiece = (raw: RawPiece, parentTag: ReleaseTag, packageName: string): Piece =>
  buildPieceMatch(parentTag, packageName, raw)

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
const namedImportName = (entity: RawEntityFact): string | undefined =>
  entity.importInfo?.importKind === 'named' ? namedSingleFor(entity.localName) : undefined
const idealNameOf = (entity: RawEntityFact): string =>
  singleExportName(entity) ?? namedImportName(entity) ?? entity.localName
const sortedUnique = (values: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set(values)].sort((left, right) => Order.String(left, right))
const existingAnd = (left: boolean, right: boolean): boolean => left && right
const mergeStarTypeOnly = (existing: boolean | undefined, next: boolean): boolean =>
  existing === undefined ? next : existingAnd(existing, next)
const setStarPathFlag = (byPath: Map<string, boolean>, item: StarExportPath): void => {
  byPath.set(item.path, mergeStarTypeOnly(byPath.get(item.path), item.typeOnly))
}
const starPathOfEntry = ([path, typeOnly]: readonly [string, boolean]): StarExportPath => ({ path, typeOnly })
const starPathsOf = (paths: ReadonlyArray<StarExportPath>): ReadonlyArray<StarExportPath> => {
  const byPath = new Map<string, boolean>()
  paths.forEach((item) => setStarPathFlag(byPath, item))
  return Array.from(byPath.entries()).map(starPathOfEntry).sort((left, right) => Order.String(left.path, right.path))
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
const inlineExportIsTypeOnly = (raw: Extract<RawEntityFact, { readonly kind: 'local' }>): boolean =>
  raw.declarations.every((declaration) => isTypeOnlyDeclarationKind(declaration.kind))
const isLocalInlineTypeOnly = (raw: RawEntityFact): boolean =>
  raw.kind === 'local' && inlineExportIsTypeOnly(raw)
const inlineAllowedForTypeOnly = (
  raw: RawEntityFact, typeOnlyExportNames: ReadonlyArray<string>, inlineName: string,
): boolean => !typeOnlyExportNames.includes(inlineName) || isLocalInlineTypeOnly(raw)
const shouldInlineExport = (
  raw: RawEntityFact, exportNames: ReadonlyArray<string>, typeOnlyExportNames: ReadonlyArray<string>, nameForEmit: string,
): boolean =>
  localInlineName(raw, exportNames) === nameForEmit &&
  inlineAllowedForTypeOnly(raw, typeOnlyExportNames, nameForEmit)
const declarationsOfLocal = (raw: Extract<RawEntityFact, { readonly kind: 'local' }>, packageName: string): readonly [Declaration, ...Declaration[]] => {
  const declared = raw.declarations.map((declaration) => buildDeclaration(declaration, undefined, packageName))
  const [first, ...rest] = declared
  if (first === undefined) throw new Error(`api-extractor-next invariant: local entity ${raw.id} has no declarations`)
  return [first, ...rest]
}
const entityCommonOf = (
  raw: RawEntityFact, packageName: string, nameForEmit: string, rollupNameForEmit: string,
  exportNames: ReadonlyArray<string>, consumable: boolean,
) => {
  const typeOnlyExportNames = typeOnlyNamesOf(raw, exportNames)
  return {
    id: raw.id, localName: raw.localName, ...importInfoField(raw.importInfo), ...modulePathField(raw.modulePath),
    exportNames, typeOnlyExportNames,
    references: raw.references, nameForEmit, rollupNameForEmit, sortKey: sortKeyOf(nameForEmit),
    canonicalReference: canonicalReferenceOf(raw, packageName, nameForEmit),
    consumable,
    shouldInlineExport: shouldInlineExport(raw, exportNames, typeOnlyExportNames, nameForEmit),
  }
}
type EntityCommon = ReturnType<typeof entityCommonOf>
type NamespaceExports = NonNullable<ReturnType<typeof namespaceExportsOf>>
const buildLocalEntity = (
  raw: Extract<RawEntityFact, { readonly kind: 'local' }>,
  common: EntityCommon, namespaceExports: NamespaceExports | undefined, packageName: string,
): Entity => {
  const declarations = declarationsOfLocal(raw, packageName)
  return { ...common, kind: 'local', declarations, maxEffectiveReleaseTag: maxTag(declarations), ...namespaceExportsField(namespaceExports) }
}
const buildNamespaceEntity = (common: EntityCommon, namespaceExports: NamespaceExports | undefined): Entity => {
  const declarations: readonly [] = []
  return { ...common, kind: 'namespace', declarations, maxEffectiveReleaseTag: maxTag(declarations), namespaceExports: namespaceExports ?? [] }
}
const buildImportEntity = (
  raw: Extract<RawEntityFact, { readonly kind: 'import' }>,
  common: EntityCommon, namespaceExports: NamespaceExports | undefined, packageName: string,
): Entity => {
  const declarations = raw.declarations.map((declaration) => buildDeclaration(declaration, undefined, packageName))
  return { ...common, kind: 'import', declarations, maxEffectiveReleaseTag: maxTag(declarations), ...namespaceExportsField(namespaceExports) }
}
const buildEntityMatch = pipe(
  Match.fn((_common: EntityCommon, _namespaceExports: NamespaceExports | undefined, _packageName: string, raw: RawEntityFact) => raw),
  Match.discriminatorsExhaustive('kind')({
    local: (raw, common, namespaceExports, packageName) => buildLocalEntity(raw, common, namespaceExports, packageName),
    namespace: (_raw, common, namespaceExports) => buildNamespaceEntity(common, namespaceExports),
    import: (raw, common, namespaceExports, packageName) => buildImportEntity(raw, common, namespaceExports, packageName),
  }),
)
const buildEntity = (
  raw: RawEntityFact, packageName: string, nameForEmit: string, rollupNameForEmit: string, consumable: boolean,
): Entity => {
  const exportNames = sortedUnique(raw.exportNames)
  const common = entityCommonOf(raw, packageName, nameForEmit, rollupNameForEmit, exportNames, consumable)
  const namespaceExports = namespaceExportsOf(raw)
  return buildEntityMatch(common, namespaceExports, packageName, raw)
}
const nameAt = (names: ReadonlyArray<string>, index: number, fallback: string): string => names[index] ?? fallback

type ReachQueueItem = { readonly id: string; readonly viaNamespace: boolean }
type ReachContext = {
  readonly byId: ReadonlyMap<string, RawEntityFact>
  readonly queue: Array<ReachQueueItem>
  readonly expandedNamespaces: Set<string>
  readonly expandedMembers: Set<string>
}
const hasNamespaceDeclaration = (fact: RawEntityFact): boolean =>
  fact.declarations.some((declaration) => declaration.kind === 'namespace')
const isNamespaceFact = (fact: RawEntityFact): boolean =>
  fact.kind === 'namespace' || hasNamespaceDeclaration(fact)
const hasNamedOrDeclared = (fact: RawEntityFact): boolean =>
  fact.exportNames.length > 0 || fact.declarations.length > 0
const isPrintableFact = (fact: RawEntityFact): boolean =>
  hasNamedOrDeclared(fact) || fact.kind === 'namespace'
const reachContextOf = (facts: ExtractionFacts): ReachContext => ({
  byId: new Map(facts.entities.map((entity) => [entity.id, entity])),
  queue: [], expandedNamespaces: new Set<string>(), expandedMembers: new Set<string>(),
})
const enqueueReach = (context: ReachContext, id: string, viaNamespace: boolean): void => {
  context.queue.push({ id, viaNamespace })
}
const enqueueAllReach = (context: ReachContext, ids: ReadonlyArray<string>, viaNamespace: boolean): void => {
  ids.forEach((id) => enqueueReach(context, id, viaNamespace))
}
const enqueueEntryExports = (context: ReachContext, facts: ExtractionFacts): void => {
  facts.entryExports.forEach((entry) => enqueueReach(context, entry.entityId, false))
}
const markExpanded = (seen: Set<string>, id: string): boolean => {
  if (seen.has(id)) return false
  seen.add(id)
  return true
}
const namespaceTargetIdsOf = (fact: RawEntityFact): ReadonlyArray<string> =>
  fact.kind === 'namespace' ? fact.namespaceExports.map((entry) => entry.targetId) : []
const heritageBaseIdsOf = (fact: RawEntityFact, byId: ReadonlyMap<string, RawEntityFact>): ReadonlyArray<string> => {
  const ids: Array<string> = []
  const isHeritageBase = (owner: string, target: RawEntityFact | undefined): boolean =>
    target !== undefined && target.kind === 'local' && target.localName === `${owner}_base` &&
    target.declarations.some((declaration) => declaration.kind === 'variable' && declaration.isConst === true)
  const visitPieces = (pieces: ReadonlyArray<RawPiece>, owner: string | undefined): void => {
    pieces.forEach((piece) => {
      if (piece.kind === 'ref') {
        if (piece.heritage === true && owner !== undefined && isHeritageBase(owner, byId.get(piece.entityId))) {
          ids.push(piece.entityId)
        }
        return
      }
      if (piece.kind === 'child') {
        visitPieces(piece.declaration.content, piece.declaration.kind === 'class' ? piece.declaration.localName : owner)
        return
      }
      if (piece.kind === 'importType') piece.typeArguments.forEach((argument) => visitPieces(argument, owner))
    })
  }
  fact.declarations.forEach((declaration) =>
    visitPieces(declaration.content, declaration.kind === 'class' ? declaration.localName : undefined))
  return ids
}
const expandNamespaceFact = (context: ReachContext, fact: RawEntityFact): void => {
  if (!markExpanded(context.expandedNamespaces, fact.id)) return
  enqueueAllReach(context, fact.references, true)
  enqueueAllReach(context, namespaceTargetIdsOf(fact), true)
}
const shouldExpandMember = (context: ReachContext, item: ReachQueueItem, fact: RawEntityFact): boolean =>
  item.viaNamespace && markExpanded(context.expandedMembers, fact.id)
const expandMemberFact = (context: ReachContext, item: ReachQueueItem, fact: RawEntityFact): void => {
  if (!shouldExpandMember(context, item, fact)) return
  enqueueAllReach(context, fact.references, true)
}
const visitQueueFact = (
  context: ReachContext, item: ReachQueueItem, fact: RawEntityFact, reachable: Array<string>,
): void => {
  reachable.push(item.id)
  enqueueAllReach(context, heritageBaseIdsOf(fact, context.byId), false)
  if (isNamespaceFact(fact)) { expandNamespaceFact(context, fact); return }
  expandMemberFact(context, item, fact)
}
const visitQueueItem = (context: ReachContext, item: ReachQueueItem, reachable: Array<string>): void => {
  const fact = context.byId.get(item.id)
  if (fact !== undefined) visitQueueFact(context, item, fact, reachable)
}
const drainQueue = (context: ReachContext, reachable: Array<string>, index: number): void => {
  const item = context.queue[index]
  if (item === undefined) return
  visitQueueItem(context, item, reachable)
  drainQueue(context, reachable, index + 1)
}
const printableFactAt = (context: ReachContext, id: string): boolean => {
  const fact = context.byId.get(id)
  return fact !== undefined && isPrintableFact(fact)
}
const reachableIdsOf = (facts: ExtractionFacts): ReadonlyArray<string> => {
  const context = reachContextOf(facts)
  enqueueEntryExports(context, facts)
  const reachable: Array<string> = []
  drainQueue(context, reachable, 0)
  return reachable.filter((id) => printableFactAt(context, id))
}

const isIncludedDeclaration = (declaration: { readonly private: boolean }): boolean => !declaration.private
const isConsumable = (entity: RawEntityFact): boolean => entity.exportNames.length > 0 || entity.consumed === true
const visibleEntityIdsOf = (
  entities: ReadonlyArray<RawEntityFact>, extraDeclarations: ReadonlyArray<RawDeclaration>,
): ReadonlySet<string> => {
  const ids = new Set<string>()
  for (const entity of entities) {
    if (!isConsumable(entity)) continue
    ids.add(entity.id)
    entity.namespaceExports?.forEach((item) => ids.add(item.targetId))
    const declarations = entity.declarations.filter(isIncludedDeclaration)
    entityIdsOfPieces(isIncludedDeclaration)(declarations.flatMap((declaration) => declaration.content))
      .forEach((id) => ids.add(id))
  }
  extraDeclarations.forEach((declaration) =>
    entityIdsOfPieces(isIncludedDeclaration)(declaration.content).forEach((id) => ids.add(id)))
  return ids
}
const rankOfEntity = (rankOfId: ReadonlyMap<string, number>, id: string): ReadonlyArray<number> => {
  const rank = rankOfId.get(id)
  return rank === undefined ? [] : [rank]
}
const rankEntryAt = (facts: ExtractionFacts, rankOfId: Map<string, number>, entityIndex: number, rank: number): void => {
  const entity = facts.entities[entityIndex]
  if (entity !== undefined) rankOfId.set(entity.id, rank)
}
const sortKeyAt = (sortKeys: ReadonlyArray<string>, index: number): string => sortKeys[index] ?? ''
const compareSortKeys = (sortKeys: ReadonlyArray<string>) =>
  (left: number, right: number): number => Order.String(sortKeyAt(sortKeys, left), sortKeyAt(sortKeys, right))
export const buildModel = (inputFacts: ExtractionFacts): ApiModel => {
  const facts = inlineUnexportedModuleMembers(inputFacts)
  const rawAugmentations = facts.augmentations ?? []
  const augmentationDeclarations = rawAugmentations.map((item) => item.declaration)
  const reachableIds = reachableIdsOf(facts)
  const reachableSet = new Set(reachableIds)
  const visibleIds = visibleEntityIdsOf(facts.entities, augmentationDeclarations)
  const namedEntities = facts.entities.filter((entity) => visibleIds.has(entity.id) || reachableSet.has(entity.id))
  const namedIds = new Set(namedEntities.map((entity) => entity.id))
  const shadowedNames = shadowedNamesByEntity({ entities: facts.entities, extraDeclarations: augmentationDeclarations })
  const forbiddenOf = (entity: RawEntityFact): ReadonlyArray<string> => [...(shadowedNames.get(entity.id) ?? [])]
  const entries = namedEntities.map((entity) => ({
    idealName: idealNameOf(entity),
    exportNames: entity.exportNames,
    declared: isConsumable(entity) || entity.importInfo !== undefined,
    forbidden: forbiddenOf(entity),
  }))
  const names = assignNames({ entries, globalNames: facts.globalNames })
  const nameById = new Map(namedEntities.map((entity, index) => [entity.id, nameAt(names, index, entity.localName)]))
  const nameOf = (entity: RawEntityFact): string => nameById.get(entity.id) ?? entity.localName
  const rollupNameOrder = [...namedEntities, ...facts.entities.filter((entity) => !namedIds.has(entity.id))]
  const rollupEntries = rollupNameOrder.map((entity) => ({
    idealName: idealNameOf(entity),
    exportNames: entity.exportNames,
    declared: isConsumable(entity) || entity.importInfo !== undefined,
    forbidden: forbiddenOf(entity),
  }))
  const rollupNames = assignNames({ entries: rollupEntries, globalNames: facts.globalNames })
  const rollupNameById = new Map(
    rollupNameOrder.map((entity, index) => [entity.id, nameAt(rollupNames, index, entity.localName)]),
  )
  const rollupNameOf = (entity: RawEntityFact): string => rollupNameById.get(entity.id) ?? entity.localName
  const sortKeys = facts.entities.map((entity) => sortKeyOf(nameOf(entity)))
  const order = facts.entities.map((_, index) => index).sort(compareSortKeys(sortKeys))
  const rankOfId = new Map<string, number>()
  order.forEach((entityIndex, rank) => rankEntryAt(facts, rankOfId, entityIndex, rank))
  const reachableRanks = reachableIds
    .flatMap((id) => rankOfEntity(rankOfId, id))
    .sort((left, right) => left - right)
  const printedRanks = new Set(reachableRanks)
  const entities = order.flatMap((entityIndex, rank): ReadonlyArray<Entity> => {
    const entity = facts.entities[entityIndex]
    return entity === undefined
      ? []
      : [buildEntity(entity, facts.packageName, nameOf(entity), rollupNameOf(entity), printedRanks.has(rank))]
  })
  const entryFacts = facts.entries ?? [{
    exportPath: '.',
    entryPoint: facts.entryPoint,
    entryExports: facts.entryExports,
    starExportedExternalModulePaths: facts.starExportedExternalModulePaths,
  }]
  const augmentations = rawAugmentations
    .map((item) => buildAugmentation(item, facts.packageName))
    .sort((left, right) => Order.String(left.sortKey, right.sortKey))
  return {
    packageName: facts.packageName, entryPoint: facts.entryPoint,
    entries: entryFacts.map((entry) => ({
      ...entry,
      starExportedExternalModulePaths: starPathsOf(entry.starExportedExternalModulePaths),
    })),
    entities,
    augmentations,
    starExportedExternalModulePaths: starPathsOf(facts.starExportedExternalModulePaths),
    typeReferenceDirectives: sortedUnique(facts.typeReferenceDirectives),
    libReferenceDirectives: sortedUnique(facts.libReferenceDirectives),
    hasPackageDocumentation: facts.hasPackageDocumentation,
    ...packageDocumentationField(facts.packageDocumentation),
  }
}
