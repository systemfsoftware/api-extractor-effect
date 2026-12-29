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

const SIDE_LIMIT = 160

export const singleLineOf = (text: string): string => text.replace(/\s+/g, ' ').trim()

export const clippedSideOf = (text: string): string => {
  const line = singleLineOf(text)
  const shown = line === '' ? '<empty>' : line
  return shown.length <= SIDE_LIMIT ? shown : `${shown.slice(0, SIDE_LIMIT - 1)}…`
}

export const formatOutputDifference = (difference: OutputDifference): string =>
  `${difference.package} · ${difference.output} · ${singleLineOf(difference.piece)} · ours: ${clippedSideOf(difference.ours)} · Microsoft: ${clippedSideOf(difference.microsoft)}`

export const formatRemoveKnownDifference = (difference: {
  readonly package: string
  readonly output: OutputName
  readonly piece: string
  readonly digest: string
  readonly cause: string
}): string =>
  `${difference.package} · ${difference.output} · ${singleLineOf(difference.piece)} · remove this entry · digest: ${difference.digest} · cause: ${difference.cause}`
