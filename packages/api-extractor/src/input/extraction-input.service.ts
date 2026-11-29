import type { TSDocConfiguration } from '@microsoft/tsdoc'
import { Context, type Effect } from 'effect'
import type { FileSystem } from 'effect/FileSystem'
import type { Path } from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import type { PackageSource } from '../front-end/declarations.schema.ts'
import type { ManifestRejected, NoSourceEntry } from '../front-end/front-end-error.schema.ts'
import { type EnumMemberOrder, type MessageReportingTable, type NewlineKind, type ReleaseTagName, type ReportVariantKind } from './api-extractor-file.schema.ts'
import type { ConfigRejected } from './extraction-input-error.schema.ts'

export type ReportVariant = { readonly kind: ReportVariantKind; readonly fileName: string }

export type ApiReportSettings = {
  readonly enabled: boolean
  readonly variants: ReadonlyArray<ReportVariant>
  readonly reportFolder: string
  readonly reportTempFolder: string
  readonly includeForgottenExports: boolean
  readonly tagsToReport: ReadonlyArray<string>
}

export type DocModelSettings = {
  readonly enabled: boolean
  readonly apiJsonFilePath: string
  readonly includeForgottenExports: boolean
  readonly projectFolderUrl: string
  readonly releaseTagsToTrim: ReadonlyArray<ReleaseTagName>
}

export type RollupSettings = {
  readonly enabled: boolean
  readonly untrimmedFilePath: string
  readonly alphaTrimmedFilePath: string
  readonly betaTrimmedFilePath: string
  readonly publicTrimmedFilePath: string
  readonly omitTrimmingComments: boolean
}

export type TsdocMetadataSettings = { readonly enabled: boolean; readonly tsdocMetadataFilePath: string }

export type MessageSettings = {
  readonly compiler: MessageReportingTable
  readonly extractor: MessageReportingTable
  readonly tsdoc: MessageReportingTable
}

export type ExtractionSpec = {
  readonly configFile: string
  readonly projectFolder: string
  readonly packageFolder: string
  readonly packageName: string
  readonly unscopedPackageName: string
  readonly packageVersion: string
  readonly entryPointsFromExports: boolean
  readonly mainEntryPointFilePath: string
  readonly source: PackageSource
  readonly bundledPackages: ReadonlyArray<string>
  readonly newlineKind: NewlineKind
  readonly enumMemberOrder: EnumMemberOrder
  readonly testMode: boolean
  readonly apiReport: ApiReportSettings
  readonly docModel: DocModelSettings
  readonly dtsRollup: RollupSettings
  readonly tsdocMetadata: TsdocMetadataSettings
  readonly messages: MessageSettings
  readonly tsdocConfiguration: TSDocConfiguration
}

export type LoadExtractionInputRequest = {
  readonly folder: string
  readonly configFile: string | undefined
}

export type ExtractionInputShape = {
  readonly load: (request: LoadExtractionInputRequest) => Effect.Effect<ExtractionSpec, ConfigRejected | ManifestRejected | NoSourceEntry | PlatformError, FileSystem | Path>
}

export class ExtractionInput extends Context.Service<ExtractionInput, ExtractionInputShape>()('@systemfsoftware/api-extractor/ExtractionInput') {}

export type ExtractionInputId = ExtractionInput
