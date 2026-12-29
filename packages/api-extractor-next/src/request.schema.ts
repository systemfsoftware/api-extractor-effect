import { Schema } from 'effect'

export const ExtractReportRequestSchema = Schema.Struct({
  projectFolder: Schema.String,
  entryPoint: Schema.String,
  tsconfigFilePath: Schema.String,
  packageName: Schema.String,
})

export type ExtractReportRequest = typeof ExtractReportRequestSchema.Type

export type ExtractReportResult = {
  readonly reportText: string
}
