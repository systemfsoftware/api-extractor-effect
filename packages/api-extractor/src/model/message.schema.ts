import { Schema } from 'effect'
import { Anchor } from './anchor.schema.js'

const ANALYSIS_MESSAGE_IDS = [
  'ae-extra-release-tag',
  'ae-undocumented',
  'ae-different-release-tags',
  'ae-incompatible-release-tags',
  'ae-missing-release-tag',
  'ae-misplaced-package-tag',
  'ae-forgotten-export',
  'ae-internal-missing-underscore',
  'ae-internal-mixed-release-tag',
  'ae-preapproved-unsupported-type',
  'ae-preapproved-bad-release-tag',
  'ae-unresolved-inheritdoc-reference',
  'ae-unresolved-inheritdoc-base',
  'ae-cyclic-inherit-doc',
  'ae-unresolved-link',
  'ae-setter-with-docs',
  'ae-missing-getter',
  'ae-unresolved-import-path',
  'ae-wrong-input-file-type',
] as const

export const AnalysisMessageId: Schema.Literals<typeof ANALYSIS_MESSAGE_IDS> = Schema.Literals(ANALYSIS_MESSAGE_IDS)
export type AnalysisMessageId = typeof AnalysisMessageId.Type

/** One analysis finding about one item; `anchor` is the declaration the finding is about. */
export type AnalysisMessage = {
  readonly messageId: AnalysisMessageId
  readonly entryPoint: string
  readonly item: string
  readonly symbol: string
  readonly anchor: Anchor | null
}

export const AnalysisMessage: Schema.Codec<AnalysisMessage> = Schema.Struct({
  messageId: AnalysisMessageId,
  entryPoint: Schema.String,
  item: Schema.String,
  symbol: Schema.String,
  anchor: Schema.NullOr(Anchor),
})
