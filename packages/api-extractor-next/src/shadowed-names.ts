import type { RawDeclaration, RawEntityFact, RawPiece } from './model.js'

type AddShadow = (entityId: string, name: string) => void

const visitPieces = (pieces: ReadonlyArray<RawPiece>, add: AddShadow): void => {
  pieces.forEach((piece) => visitPiece(piece, add))
}

const visitPiece = (piece: RawPiece, add: AddShadow): void => {
  if (piece.kind === 'ref' || piece.kind === 'importType') {
    piece.shadowedNames?.forEach((name) => add(piece.entityId, name))
  }
  if (piece.kind === 'child') visitPieces(piece.declaration.content, add)
  if (piece.kind === 'importType') piece.typeArguments.forEach((argument) => visitPieces(argument, add))
}

export const shadowedNamesByEntity = (input: {
  readonly entities: ReadonlyArray<RawEntityFact>
  readonly extraDeclarations?: ReadonlyArray<RawDeclaration>
}): ReadonlyMap<string, ReadonlySet<string>> => {
  const byEntity = new Map<string, Set<string>>()
  const add: AddShadow = (entityId, name) => {
    const names = byEntity.get(entityId) ?? new Set<string>()
    names.add(name)
    byEntity.set(entityId, names)
  }
  input.entities.forEach((entity) =>
    entity.declarations.forEach((declaration) => visitPieces(declaration.content, add)))
  input.extraDeclarations?.forEach((declaration) => visitPieces(declaration.content, add))
  return byEntity
}
