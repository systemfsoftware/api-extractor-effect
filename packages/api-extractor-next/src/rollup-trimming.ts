import type { ApiModel, Augmentation, Entity, Piece, ReleaseTag } from './model.js'
import { entityIdsOfPieces } from './piece-ids.js'
import { trimmedIndices } from './trimming/trimmed.js'

const RELEASE_RANK: Record<ReleaseTag, number> = { none: 3, internal: 0, alpha: 1, beta: 2, public: 3 }

export const releaseRank = (tag: ReleaseTag): number => RELEASE_RANK[tag]

export const entityLevel = (entity: Entity): number =>
  entity.kind === 'import'
    ? (entity.exportNames.length > 0 ? 3 : -1)
    : releaseRank(entity.maxEffectiveReleaseTag)

const isIncludedDeclaration = (declaration: { readonly private: boolean }): boolean => !declaration.private
export const levelIn = (request: {
  readonly byId: ReadonlyMap<string, Entity>
  readonly threshold: number
  readonly entityId: string
}): number => {
  const entity = request.byId.get(request.entityId)
  return entity === undefined ? request.threshold : entityLevel(entity)
}
const reachableMentionIdsOf = (entity: Entity): ReadonlyArray<string> => {
  if (entity.namespaceExports !== undefined) {
    return entity.namespaceExports.map((item) => item.entityId)
  }
  const content = entity.declarations
    .filter(isIncludedDeclaration)
    .flatMap((declaration) => declaration.content)
  return [...new Set(entityIdsOfPieces(isIncludedDeclaration)(content))]
}
const augmentationMentionIdsOf = (augmentation: Augmentation): ReadonlyArray<string> => {
  const ids = entityIdsOfPieces(isIncludedDeclaration)(augmentation.declaration.content)
  return [...new Set(ids)]
}
export const reachableEntitiesOf = (request: {
  readonly model: ApiModel
  readonly byId: ReadonlyMap<string, Entity>
}): ReadonlyArray<Entity> => {
  const reachable = new Set<string>()
  const entityIds = request.model.entities
    .filter((entity) => entity.exportNames.length > 0)
    .map((entity) => entity.id)
  const stack: Array<string> = entityIds
  request.model.augmentations.flatMap(augmentationMentionIdsOf).forEach((id) => stack.push(id))
  while (stack.length > 0) {
    const id = stack.pop()
    if (id === undefined || reachable.has(id)) continue
    reachable.add(id)
    const entity = request.byId.get(id)
    if (entity === undefined) continue
    reachableMentionIdsOf(entity).forEach((target) => {
      if (!reachable.has(target)) stack.push(target)
    })
  }
  return request.model.entities.filter((entity) => reachable.has(entity.id))
}

type MentionMode = 'included' | 'keptBelow'
const pieceMentionIdsOf = (
  pieces: ReadonlyArray<Piece>,
  byId: ReadonlyMap<string, Entity>,
  threshold: number,
  mode: MentionMode,
): ReadonlyArray<string> => {
  const ids: Array<string> = []
  const visitPiece = (piece: Piece): void => {
    if (piece.kind === 'text' || piece.kind === 'brace') return
    if (piece.kind === 'ref') {
      ids.push(piece.entityId)
      return
    }
    if (piece.kind === 'namespaceExport') {
      if (levelIn({ byId, threshold, entityId: piece.entityId }) >= threshold) ids.push(piece.entityId)
      return
    }
    if (piece.kind === 'importType') {
      ids.push(piece.entityId)
      piece.typeArguments.forEach((argument) => argument.forEach(visitPiece))
      return
    }
    if (!isIncludedDeclaration(piece.declaration)) return
    if (
      mode === 'included' &&
      threshold >= 0 &&
      releaseRank(piece.declaration.doc.effectiveReleaseTag) < threshold
    ) {
      return
    }
    piece.declaration.content.forEach(visitPiece)
  }
  pieces.forEach(visitPiece)
  return ids
}
const writtenMentionIdsOf = (
  entity: Entity,
  byId: ReadonlyMap<string, Entity>,
  threshold: number,
  mode: MentionMode,
): ReadonlyArray<string> => {
  if (entity.kind === 'namespace') {
    return entity.namespaceExports
      .filter((item) => levelIn({ byId, threshold, entityId: item.entityId }) >= threshold)
      .map((item) => item.entityId)
  }
  const declarations = entity.declarations
    .filter(isIncludedDeclaration)
    .filter((declaration) =>
      mode === 'keptBelow' ||
      threshold < 0 ||
      releaseRank(declaration.doc.effectiveReleaseTag) >= threshold)
  return [...new Set(declarations.flatMap((declaration) =>
    pieceMentionIdsOf(declaration.content, byId, threshold, mode)))]
}

export const keptEntityIdsOf = (request: {
  readonly reachable: ReadonlyArray<Entity>
  readonly byId: ReadonlyMap<string, Entity>
  readonly threshold: number
  readonly augmentations?: ReadonlyArray<Augmentation>
}): ReadonlySet<string> => {
  const { reachable, byId, threshold } = request
  const augmentations = request.augmentations ?? []
  const indexById = new Map(reachable.map((entity, index) => [entity.id, index]))
  const levels = [
    ...reachable.map(entityLevel),
    ...augmentations.map(() => 3),
  ]
  const toIndices = (ids: ReadonlyArray<string>): ReadonlyArray<number> =>
    ids.flatMap((id) => {
      const index = indexById.get(id)
      return index === undefined ? [] : [index]
    })
  const mentions = [
    ...reachable.map((entity) =>
      toIndices(writtenMentionIdsOf(entity, byId, threshold, 'included'))),
    ...augmentations.map((augmentation) =>
      toIndices(pieceMentionIdsOf(augmentation.declaration.content, byId, threshold, 'included'))),
  ]
  const keptBelowMentions = [
    ...reachable.map((entity) =>
      toIndices(writtenMentionIdsOf(entity, byId, threshold, 'keptBelow'))),
    ...augmentations.map((augmentation) =>
      toIndices(pieceMentionIdsOf(augmentation.declaration.content, byId, threshold, 'keptBelow'))),
  ]
  const kept = trimmedIndices({ levels, mentions, keptBelowMentions, threshold })
  return new Set(kept
    .filter((index) => index < reachable.length)
    .map((index) => reachable[index]?.id)
    .filter((id): id is string => id !== undefined))
}
