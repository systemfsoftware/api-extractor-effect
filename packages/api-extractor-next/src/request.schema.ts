import { Schema } from 'effect'

const ExtractRequestFields = {
  projectFolder: Schema.String,
  entryPoint: Schema.optionalKey(Schema.String),
  tsconfigFilePath: Schema.String,
  packageName: Schema.optionalKey(Schema.String),
  declarationsFolder: Schema.optionalKey(Schema.String),
} as const

export const ExtractReportRequestSchema = Schema.Struct(ExtractRequestFields)
export type ExtractReportRequest = typeof ExtractReportRequestSchema.Type
export type ResolvedExtractRequest = ExtractReportRequest & { readonly packageName: string }
export type PackageEntryPoint = {
  readonly exportPath: string
  readonly entryPoint: string
  readonly rawEntryPoint?: string
  readonly label: string
  readonly declaredInExports: boolean
}
export type CompilerRequest = ResolvedExtractRequest & {
  readonly entries: ReadonlyArray<PackageEntryPoint>
}
export type ExtractReportResult = { readonly reportText: string }

export const RollupVariantSchema = Schema.Literals(['untrimmed', 'alpha', 'beta', 'public'])
export type RollupVariant = typeof RollupVariantSchema.Type

export const ExtractRollupRequestSchema = Schema.Struct({
  ...ExtractRequestFields,
  variant: RollupVariantSchema,
  omitTrimmingComments: Schema.optionalKey(Schema.Boolean),
})
export type ExtractRollupRequest = typeof ExtractRollupRequestSchema.Type
export type ExtractRollupResult = { readonly rollupText: string; readonly rollupFiles?: RollupFiles }

export type ExtractOutputsRequest = ExtractReportRequest & {
  readonly omitTrimmingComments?: boolean
}
export type RollupFile = {
  readonly fileName: string
  readonly text: string
}
export type EntryRollupFile = RollupFile & {
  readonly exportPath: string
}
export type RollupFiles = {
  readonly shared: RollupFile
  readonly extra: ReadonlyArray<RollupFile>
  readonly entries: ReadonlyArray<EntryRollupFile>
}
export type ExtractOutputsResult = {
  readonly reportText: string
  readonly reportFileName: string
  readonly declarationFiles: ReadonlyArray<RollupFile>
  readonly rollups: Readonly<Record<RollupVariant, string>>
  readonly rollupFiles?: Readonly<Record<RollupVariant, RollupFiles>>
}
