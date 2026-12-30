import { Schema } from 'effect'

export const MessageLogLevel: Schema.Codec<'error' | 'warning' | 'none'> = Schema.Literals(['error', 'warning', 'none'])

export type MessageLogLevel = typeof MessageLogLevel.Type

export const MessageReportingRule: Schema.Codec<{
  readonly logLevel: MessageLogLevel
  readonly addToApiReportFile?: boolean
}> = Schema.Struct({
  logLevel: MessageLogLevel,
  addToApiReportFile: Schema.optionalKey(Schema.Boolean),
})

export type MessageReportingRule = typeof MessageReportingRule.Type

export const MessageReportingTable: Schema.Codec<{ readonly [id: string]: MessageReportingRule }> = Schema.Record(Schema.String, MessageReportingRule)

export type MessageReportingTable = typeof MessageReportingTable.Type

export const ReportVariantKind: Schema.Codec<'public' | 'beta' | 'alpha' | 'complete'> = Schema.Literals(['public', 'beta', 'alpha', 'complete'])

export type ReportVariantKind = typeof ReportVariantKind.Type

export const NewlineKind: Schema.Codec<'crlf' | 'lf' | 'os'> = Schema.Literals(['crlf', 'lf', 'os'])

export type NewlineKind = typeof NewlineKind.Type

export const EnumMemberOrder: Schema.Codec<'by-name' | 'preserve'> = Schema.Literals(['by-name', 'preserve'])

export type EnumMemberOrder = typeof EnumMemberOrder.Type

export const ReleaseTagName: Schema.Codec<'@internal' | '@alpha' | '@beta' | '@public'> = Schema.Literals(['@internal', '@alpha', '@beta', '@public'])

export type ReleaseTagName = typeof ReleaseTagName.Type

const CompilerConfig: Schema.Codec<{
  readonly tsconfigFilePath?: string
  readonly overrideTsconfig?: { readonly [key: string]: Schema.Json }
  readonly skipLibCheck?: boolean
}> = Schema.Struct({
  tsconfigFilePath: Schema.optionalKey(Schema.String),
  overrideTsconfig: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
  skipLibCheck: Schema.optionalKey(Schema.Boolean),
})

const ApiReportConfig: Schema.Codec<{
  readonly enabled?: boolean
  readonly reportFileName?: string
  readonly reportVariants?: ReadonlyArray<ReportVariantKind>
  readonly reportFolder?: string
  readonly reportTempFolder?: string
  readonly includeForgottenExports?: boolean
  readonly tagsToReport?: { readonly [tag: string]: boolean }
}> = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  reportFileName: Schema.optionalKey(Schema.String),
  reportVariants: ReportVariantKind.pipe(Schema.Array, Schema.optionalKey),
  reportFolder: Schema.optionalKey(Schema.String),
  reportTempFolder: Schema.optionalKey(Schema.String),
  includeForgottenExports: Schema.optionalKey(Schema.Boolean),
  tagsToReport: Schema.optionalKey(Schema.Record(Schema.String, Schema.Boolean)),
})

const DocModelConfig: Schema.Codec<{
  readonly enabled?: boolean
  readonly apiJsonFilePath?: string
  readonly includeForgottenExports?: boolean
  readonly projectFolderUrl?: string
  readonly releaseTagsToTrim?: ReadonlyArray<ReleaseTagName>
}> = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  apiJsonFilePath: Schema.optionalKey(Schema.String),
  includeForgottenExports: Schema.optionalKey(Schema.Boolean),
  projectFolderUrl: Schema.optionalKey(Schema.String),
  releaseTagsToTrim: ReleaseTagName.pipe(Schema.Array, Schema.optionalKey),
})

const DtsRollupConfig: Schema.Codec<{
  readonly enabled?: boolean
  readonly untrimmedFilePath?: string
  readonly alphaTrimmedFilePath?: string
  readonly betaTrimmedFilePath?: string
  readonly publicTrimmedFilePath?: string
  readonly omitTrimmingComments?: boolean
}> = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  untrimmedFilePath: Schema.optionalKey(Schema.String),
  alphaTrimmedFilePath: Schema.optionalKey(Schema.String),
  betaTrimmedFilePath: Schema.optionalKey(Schema.String),
  publicTrimmedFilePath: Schema.optionalKey(Schema.String),
  omitTrimmingComments: Schema.optionalKey(Schema.Boolean),
})

const TsdocMetadataConfig: Schema.Codec<{
  readonly enabled?: boolean
  readonly tsdocMetadataFilePath?: string
}> = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  tsdocMetadataFilePath: Schema.optionalKey(Schema.String),
})

const MessagesConfig: Schema.Codec<{
  readonly compilerMessageReporting?: { readonly [id: string]: MessageReportingRule }
  readonly extractorMessageReporting?: { readonly [id: string]: MessageReportingRule }
  readonly tsdocMessageReporting?: { readonly [id: string]: MessageReportingRule }
}> = Schema.Struct({
  compilerMessageReporting: Schema.optionalKey(MessageReportingTable),
  extractorMessageReporting: Schema.optionalKey(MessageReportingTable),
  tsdocMessageReporting: Schema.optionalKey(MessageReportingTable),
})

export const ApiExtractorFileFields = {
  $schema: Schema.optionalKey(Schema.String),
  extends: Schema.optionalKey(Schema.String),
  projectFolder: Schema.optionalKey(Schema.String),
  mainEntryPointFilePath: Schema.optionalKey(Schema.String),
  bundledPackages: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  trimUnusedImports: Schema.optionalKey(Schema.Boolean),
  newlineKind: Schema.optionalKey(NewlineKind),
  enumMemberOrder: Schema.optionalKey(EnumMemberOrder),
  testMode: Schema.optionalKey(Schema.Boolean),
  compiler: Schema.optionalKey(CompilerConfig),
  apiReport: Schema.optionalKey(ApiReportConfig),
  docModel: Schema.optionalKey(DocModelConfig),
  dtsRollup: Schema.optionalKey(DtsRollupConfig),
  tsdocMetadata: Schema.optionalKey(TsdocMetadataConfig),
  messages: Schema.optionalKey(MessagesConfig),
}

export const ApiExtractorFile = Schema.Struct(ApiExtractorFileFields)

export type ApiExtractorFile = typeof ApiExtractorFile.Type
