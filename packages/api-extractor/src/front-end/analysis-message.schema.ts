import { Schema } from 'effect'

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

export const MessageCategory: Schema.Codec<'Extractor' | 'TSDoc' | 'Compiler'> = Schema.Literals(['Extractor', 'TSDoc', 'Compiler'])
export type MessageCategory = typeof MessageCategory.Type

export type AnalysisMessage = {
  readonly category?: MessageCategory
  readonly messageId: string
  readonly entryPoint: string
  readonly item: string
  readonly symbol: string
  readonly text?: string
  readonly sourceFile?: string
  readonly line?: number
  readonly column?: number
}

export const AnalysisMessage: Schema.Codec<AnalysisMessage> = Schema.Struct({
  category: Schema.optionalKey(MessageCategory),
  messageId: Schema.String,
  entryPoint: Schema.String,
  item: Schema.String,
  symbol: Schema.String,
  text: Schema.optionalKey(Schema.String),
  sourceFile: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.Int),
  column: Schema.optionalKey(Schema.Int),
})
