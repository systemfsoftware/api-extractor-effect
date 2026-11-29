import type { ApiModel } from '../model/api-model.schema.ts'
import type { ExtractionSpec } from '../input/extraction-input.service.ts'
import type { AnalysisMessage } from '../front-end/analysis-message.schema.ts'
import type { ReportOutcome } from './report-outcome.schema.ts'
import type { RollupVariantName } from '../output/release-trimming.ts'

export type ExtractPackageRequest = {
  readonly folder: string
  readonly configFile: string | undefined
  readonly local: boolean
}

export type ReportVariantText = {
  readonly kind: string
  readonly file: string
  readonly tempFile: string
  readonly text: string
  readonly outcome: ReportOutcome
}

export type RollupText = {
  readonly variant: RollupVariantName | 'untrimmed'
  readonly file: string
  readonly text: string
  readonly incompatible: ReadonlyArray<{ readonly name: string; readonly referenced: string }>
}

export type ExtractedSurface = {
  readonly spec: ExtractionSpec
  readonly local: boolean
  readonly model: ApiModel
  readonly messages: ReadonlyArray<AnalysisMessage>
  readonly reports: ReadonlyArray<ReportVariantText>
  readonly docModel: { readonly file: string; readonly text: string } | null
  readonly tsdocMetadata: { readonly file: string; readonly text: string } | null
  readonly rollups: ReadonlyArray<RollupText>
}

export type ExtractPackageOutcome = {
  readonly packageName: string
  readonly packageVersion: string
  readonly local: boolean
  readonly reportChanged: boolean
  readonly written: ReadonlyArray<string>
  readonly reports: ReadonlyArray<{ readonly file: string; readonly outcome: ReportOutcome }>
  readonly messages: ReadonlyArray<AnalysisMessage>
  readonly errors: number
  readonly warnings: number
}
