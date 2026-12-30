import { Match, pipe } from 'effect'
export type WalkablePiece =
  | { readonly kind: 'text' } | { readonly kind: 'brace' }
  | { readonly kind: 'ref'; readonly entityId: string }
  | { readonly kind: 'namespaceExport'; readonly entityId: string }
  | { readonly kind: 'importType'; readonly entityId: string; readonly typeArguments: ReadonlyArray<ReadonlyArray<WalkablePiece>> }
  | { readonly kind: 'child'; readonly declaration: WalkableDeclaration }
export type WalkableDeclaration = { readonly private: boolean; readonly content: ReadonlyArray<WalkablePiece> }
export type IncludedDeclaration = (declaration: WalkableDeclaration) => boolean
type WalkPieces = (pieces: ReadonlyArray<WalkablePiece>) => ReadonlyArray<string>
const walkPiece = pipe(
  Match.fn((_walkPieces: WalkPieces, _included: IncludedDeclaration, piece: WalkablePiece) => piece),
  Match.discriminatorsExhaustive('kind')({
    text: () => [],
    brace: () => [],
    ref: (piece) => [piece.entityId],
    namespaceExport: (piece) => [piece.entityId],
    importType: (piece, walkPieces) => [piece.entityId, ...piece.typeArguments.flatMap(walkPieces)],
    child: (piece, walkPieces, included) => (included(piece.declaration) ? walkPieces(piece.declaration.content) : []),
  }),
)
export const entityIdsOfPieces = (included: IncludedDeclaration) =>
  (pieces: ReadonlyArray<WalkablePiece>): ReadonlyArray<string> => {
    const walk: WalkPieces = (content) => content.flatMap((piece) => walkPiece(walk, included, piece))
    return walk(pieces)
  }
