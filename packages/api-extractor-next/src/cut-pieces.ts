import type { RawPiece, RawTextPiece } from './model.js'

const withoutDocComment = (segment: string, docStart: number): string => {
  const docEnd = segment.indexOf('*/', docStart + 3)
  return docEnd < 0 ? segment : segment.slice(0, docStart)
}
const gapBefore = (text: string, start: number, end: number): string => {
  const segment = text.slice(start, end)
  const docStart = segment.indexOf('/**')
  return docStart < 0 ? segment : withoutDocComment(segment, docStart)
}
const appendGapToLast = (pieces: Array<RawPiece>, last: RawPiece, gap: string): void => {
  if (last.kind === 'child') {
    last.separator += gap
    return
  }
  pieces.push({ kind: 'text', text: gap })
}
const appendNonEmptyGap = (pieces: Array<RawPiece>, gap: string): void => {
  const last = pieces[pieces.length - 1]
  if (last === undefined) {
    pieces.push({ kind: 'text', text: gap })
    return
  }
  appendGapToLast(pieces, last, gap)
}
export const appendGap = (input: { readonly pieces: Array<RawPiece>; readonly gap: string }): void => {
  if (input.gap === '') return
  appendNonEmptyGap(input.pieces, input.gap)
}
export const gapTextBefore = (input: { readonly text: string; readonly start: number; readonly end: number }): string =>
  gapBefore(input.text, input.start, input.end)

const isTextPiece = (piece: RawPiece): piece is RawTextPiece => piece.kind === 'text'
const mergeTextOrPush = (pieces: Array<RawPiece>, last: RawPiece, piece: RawTextPiece): void => {
  if (isTextPiece(last) && last.accessDot !== true && piece.accessDot !== true) {
    pieces[pieces.length - 1] = { kind: 'text', text: last.text + piece.text }
    return
  }
  pieces.push(piece)
}
const appendTextPiece = (pieces: Array<RawPiece>, piece: RawTextPiece): void => {
  const last = pieces[pieces.length - 1]
  if (last === undefined) {
    pieces.push(piece)
    return
  }
  mergeTextOrPush(pieces, last, piece)
}
const appendPiece = (pieces: Array<RawPiece>, piece: RawPiece): void => {
  if (isTextPiece(piece)) {
    appendTextPiece(pieces, piece)
    return
  }
  pieces.push(piece)
}
export const appendPieces = (input: { readonly pieces: Array<RawPiece>; readonly next: ReadonlyArray<RawPiece> }): void => {
  input.next.forEach((piece) => appendPiece(input.pieces, piece))
}
