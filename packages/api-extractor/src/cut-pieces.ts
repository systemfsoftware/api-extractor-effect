import cuttingCore from '@systemfsoftware/api-extractor-next-cutting-core'
import type { List, Piece as CorePiece } from '@systemfsoftware/api-extractor-next-cutting-core'
import type { RawChildPiece, RawPiece } from './model.js'

export const listOf = <T>(items: ReadonlyArray<T>): List<T> =>
  items.reduceRight<List<T>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

export const itemsOf = <T>(list: List<T>): T[] => {
  const items: T[] = []
  let cursor = list
  while (cursor.$ === 'Con') {
    items.push(cursor.head)
    cursor = cursor.tail
  }
  return items
}

const withoutDocComment = (segment: string, docStart: number): string => {
  const docEnd = segment.indexOf('*/', docStart + 3)
  return docEnd < 0 ? segment : segment.slice(0, docStart)
}
const gapBefore = (text: string, start: number, end: number): string => {
  const segment = text.slice(start, end)
  const docStart = segment.indexOf('/**')
  return docStart < 0 ? segment : withoutDocComment(segment, docStart)
}
export const gapTextBefore = (input: { readonly text: string; readonly start: number; readonly end: number }): string =>
  gapBefore(input.text, input.start, input.end)

export type PieceCodec = {
  readonly tokenOf: (text: string) => number
  readonly registerPiece: (piece: RawPiece) => number
  readonly encodeText: (text: string) => List<number>
  readonly encodePieces: (pieces: ReadonlyArray<RawPiece>) => List<CorePiece>
  readonly decodePieces: (pieces: List<CorePiece>) => RawPiece[]
}

// Host half of the compiled core's string and handle boundary: strings become
// positive tokens, and non-text pieces become unique handles in one call.
export const createPieceCodec = (): PieceCodec => {
  const tokenByText = new Map<string, number>()
  const textByToken = new Map<number, string>()
  const pieceById = new Map<number, RawPiece>()
  let nextId = 1

  const tokenOf = (text: string): number => {
    const known = tokenByText.get(text)
    if (known !== undefined) return known
    const token = tokenByText.size + 1
    tokenByText.set(text, token)
    textByToken.set(token, text)
    return token
  }

  const textOfToken = (token: number): string => {
    const text = textByToken.get(token)
    if (text === undefined) throw new Error(`api-extractor-next invariant: cutting core returned unknown token ${token}`)
    return text
  }

  const encodeText = (text: string): List<number> =>
    text === '' ? { $: 'Nil' } : { $: 'Con', head: tokenOf(text), tail: { $: 'Nil' } }

  const decodeText = (tokens: List<number>): string => {
    const parts: string[] = []
    let cursor = tokens
    while (cursor.$ === 'Con') {
      parts.push(textOfToken(cursor.head))
      cursor = cursor.tail
    }
    return parts.join('')
  }

  const registerPiece = (piece: RawPiece): number => {
    const id = nextId
    nextId += 1
    pieceById.set(id, piece)
    return id
  }

  const encodePiece = (piece: RawPiece): CorePiece => {
    if (piece.kind === 'text') {
      const tokens = encodeText(piece.text)
      return piece.accessDot === true ? { $: 'AccessDotText', tokens } : { $: 'PlainText', tokens }
    }
    if (piece.kind === 'child') {
      return { $: 'Child', id: registerPiece(piece), separator: encodeText(piece.separator) }
    }
    return { $: 'Other', id: registerPiece(piece) }
  }

  const decodePiece = (piece: CorePiece): RawPiece => {
    if (piece.$ === 'PlainText') return { kind: 'text', text: decodeText(piece.tokens) }
    if (piece.$ === 'AccessDotText') {
      return { kind: 'text', text: decodeText(piece.tokens), accessDot: true }
    }
    const stored = pieceById.get(piece.id)
    if (stored === undefined) {
      throw new Error(`api-extractor-next invariant: cutting core returned unknown piece handle ${piece.id}`)
    }
    if (piece.$ === 'Child') {
      if (stored.kind !== 'child') {
        throw new Error(`api-extractor-next invariant: cutting core used handle ${piece.id} for a non-child piece`)
      }
      const child: RawChildPiece = stored
      child.separator = decodeText(piece.separator)
      return child
    }
    return stored
  }

  const encodePieces = (pieces: ReadonlyArray<RawPiece>): List<CorePiece> =>
    listOf(pieces.map(encodePiece))

  const decodePieces = (pieces: List<CorePiece>): RawPiece[] => {
    const result: RawPiece[] = []
    let cursor = pieces
    while (cursor.$ === 'Con') {
      result.push(decodePiece(cursor.head))
      cursor = cursor.tail
    }
    return result
  }

  return { tokenOf, registerPiece, encodeText, encodePieces, decodePieces }
}

const replacePieces = (pieces: Array<RawPiece>, next: ReadonlyArray<RawPiece>): void => {
  pieces.length = 0
  for (const piece of next) pieces.push(piece)
}

export const appendGap = (input: { readonly pieces: Array<RawPiece>; readonly gap: string }): void => {
  const codec = createPieceCodec()
  const result = cuttingCore.append_gap(codec.encodePieces(input.pieces), codec.encodeText(input.gap))
  replacePieces(input.pieces, codec.decodePieces(result))
}

export const appendPieces = (input: { readonly pieces: Array<RawPiece>; readonly next: ReadonlyArray<RawPiece> }): void => {
  const codec = createPieceCodec()
  const result = cuttingCore.append_pieces(codec.encodePieces(input.pieces), codec.encodePieces(input.next))
  replacePieces(input.pieces, codec.decodePieces(result))
}
