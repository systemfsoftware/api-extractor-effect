import { Schema } from 'effect'

const ExtractRequestFields = {
  projectFolder: Schema.String,
  entryPoint: Schema.String,
  tsconfigFilePath: Schema.String,
  packageName: Schema.String,
} as const

export const ExtractReportRequestSchema = Schema.Struct(ExtractRequestFields)
export type ExtractReportRequest = typeof ExtractReportRequestSchema.Type
export type ExtractReportResult = { readonly reportText: string }

export const RollupVariantSchema = Schema.Literals(['untrimmed', 'alpha', 'beta', 'public'])
export type RollupVariant = typeof RollupVariantSchema.Type

export const ExtractRollupRequestSchema = Schema.Struct({
  ...ExtractRequestFields,
  variant: RollupVariantSchema,
  omitTrimmingComments: Schema.optionalKey(Schema.Boolean),
})
export type ExtractRollupRequest = typeof ExtractRollupRequestSchema.Type
export type ExtractRollupResult = { readonly rollupText: string }

export type ExtractOutputsRequest = ExtractReportRequest & {
  readonly omitTrimmingComments?: boolean
}
export type ExtractOutputsResult = {
  readonly reportText: string
  readonly rollups: Readonly<Record<RollupVariant, string>>
}
