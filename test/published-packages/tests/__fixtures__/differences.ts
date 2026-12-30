import type { OutputName } from './prepared.js'

export type DifferenceSide = {
  readonly piece: string
  readonly ours: string
  readonly microsoft: string
}

export type OutputDifference = DifferenceSide & {
  readonly package: string
  readonly output: OutputName
}

const CONTEXT_CHARS = 80

export const singleLineOf = (text: string): string => text.replace(/\s+/g, ' ').trim()

const firstDifferenceIndex = (left: string, right: string): number => {
  const limit = Math.min(left.length, right.length)
  let index = 0
  while (index < limit && left[index] === right[index]) index += 1
  return index
}

const excerptAround = (line: string, index: number): string => {
  if (line === '') return '<empty>'
  const start = Math.max(0, index - CONTEXT_CHARS)
  const end = Math.min(line.length, index + CONTEXT_CHARS)
  return `${start > 0 ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`
}

export const formatOutputDifference = (difference: OutputDifference): string => {
  const ours = singleLineOf(difference.ours)
  const microsoft = singleLineOf(difference.microsoft)
  const index = firstDifferenceIndex(ours, microsoft)
  return `${difference.package} · ${difference.output} · ${singleLineOf(difference.piece)} · first difference at character ${index} · ours: ${excerptAround(ours, index)} · Microsoft: ${excerptAround(microsoft, index)}`
}

export const formatRemoveKnownDifference = (difference: {
  readonly package: string
  readonly output: OutputName
  readonly piece: string
  readonly digest: string
  readonly cause: string
}): string =>
  `${difference.package} · ${difference.output} · ${singleLineOf(difference.piece)} · remove this entry · digest: ${difference.digest} · cause: ${difference.cause}`
