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

export const TSDocMessageId: Schema.TemplateLiteral<['tsdoc-', Schema.String]> = Schema.TemplateLiteral(['tsdoc-', Schema.String])
export type TSDocMessageId = typeof TSDocMessageId.Type

export const CompilerMessageId: Schema.TemplateLiteral<['TS', Schema.Finite]> = Schema.TemplateLiteral(['TS', Schema.Finite])
export type CompilerMessageId = typeof CompilerMessageId.Type

export type ExtractorMessage = {
  readonly category: 'Extractor'
  readonly messageId: AnalysisMessageId
  readonly entryPoint: string
  readonly item: string
  readonly symbol: string
  readonly text?: string
  readonly sourceFile?: string
  readonly line?: number
  readonly column?: number
}

export type TSDocMessage = {
  readonly category: 'TSDoc'
  readonly messageId: TSDocMessageId
  readonly entryPoint: string
  readonly item: string
  readonly symbol: string
  readonly text: string
  readonly sourceFile: string
  readonly line: number
  readonly column: number
}

export type CompilerMessage = {
  readonly category: 'Compiler'
  readonly messageId: CompilerMessageId
  readonly entryPoint: string
  readonly item: string
  readonly symbol: string
  readonly text: string
  readonly sourceFile?: string
  readonly line?: number
  readonly column?: number
}

export type AnalysisMessage = ExtractorMessage | TSDocMessage | CompilerMessage

export const ExtractorMessage: Schema.Codec<ExtractorMessage> = Schema.Struct({
  category: Schema.Literal('Extractor'),
  messageId: AnalysisMessageId,
  entryPoint: Schema.String,
  item: Schema.String,
  symbol: Schema.String,
  text: Schema.optionalKey(Schema.String),
  sourceFile: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.Int),
  column: Schema.optionalKey(Schema.Int),
})

export const TSDocMessage: Schema.Codec<TSDocMessage> = Schema.Struct({
  category: Schema.Literal('TSDoc'),
  messageId: TSDocMessageId,
  entryPoint: Schema.String,
  item: Schema.String,
  symbol: Schema.String,
  text: Schema.String,
  sourceFile: Schema.String,
  line: Schema.Int,
  column: Schema.Int,
})

export const CompilerMessage: Schema.Codec<CompilerMessage> = Schema.Struct({
  category: Schema.Literal('Compiler'),
  messageId: CompilerMessageId,
  entryPoint: Schema.String,
  item: Schema.String,
  symbol: Schema.String,
  text: Schema.String,
  sourceFile: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.Int),
  column: Schema.optionalKey(Schema.Int),
})

export const AnalysisMessage: Schema.Codec<AnalysisMessage> = Schema.Union([ExtractorMessage, TSDocMessage, CompilerMessage])
