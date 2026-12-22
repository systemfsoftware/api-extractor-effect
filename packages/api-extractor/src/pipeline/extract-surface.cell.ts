import { Array as Arr, Effect, FileSystem, Option, Path, Schema } from 'effect'
import { TSDocConfigFile } from '@microsoft/tsdoc-config'
import type { PlatformError } from 'effect/PlatformError'
import type { ApiModel } from '../model/api-model.schema.js'
import { analyseWith } from '../front-end/analyse.js'
import type { DeclarationGraph } from '../front-end/declaration-graph.js'
import { messageRoutingOf, reportWarnings } from '../front-end/message-reporting.js'
import { docModelSourceOf } from '../front-end/doc-model-source.js'
import { packageDocumentationOf, reportSourceEntries, sourceBlocksOf } from '../front-end/report-source.js'
import type { CompilerEmitterId, IsolatedEmitterId } from '../front-end/declaration-emitter.service.js'
import type { DeclarationTypeProbeId } from '../front-end/declaration-type-probe.js'
import { DeclarationParser, type DeclarationParserId } from '../front-end/declaration-parser.service.js'
import type { CompilerRejected, CompilerUnavailable, NotIsolated, UnsupportedDeclaration } from '../front-end/front-end-error.schema.js'
import type { ExtractionSpec } from '../input/extraction-input.service.js'
import { formatApiReport, type ReportVariant } from '../output/api-report.js'
import { formatDocModel } from '../output/doc-model.js'
import { type RollupVariantName, tagTreeOf, type TagTree, trimBundle } from '../output/release-trimming.js'
import { formatTsdocMetadata } from '../output/tsdoc-metadata.js'
import type { RollupBundlerId, RollupRejected } from '../output/rollup-bundler.service.js'
import { bundledDeclarations } from './emit-declarations.cell.js'
import type { ExtractedSurface, ReportVariantText, RollupText } from './extraction-pipeline.schema.js'
import { ReportOutcomeCommand, type ReportOutcome, reportOutcomeFor } from './report-outcome.schema.js'

export type SurfaceError = CompilerRejected | CompilerUnavailable | NotIsolated | UnsupportedDeclaration | RollupRejected | PlatformError

export type SurfaceServices = FileSystem.FileSystem | Path.Path | IsolatedEmitterId | CompilerEmitterId | DeclarationParserId | DeclarationTypeProbeId | RollupBundlerId

const committedTextOf = (file: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    return yield* fileSystem.readFileString(file).pipe(Effect.option)
  })

const OS_NEWLINE: string = process.platform === 'win32' ? '\r\n' : '\n'

const NEWLINES: Readonly<Record<ExtractionSpec['newlineKind'], string>> = { crlf: '\r\n', lf: '\n', os: OS_NEWLINE }

const newlineOf = (kind: ExtractionSpec['newlineKind']): string => NEWLINES[kind]

const withNewline = (spec: ExtractionSpec) => (text: string): string => text.replace(/\r\n/g, '\n').replace(/\n/g, newlineOf(spec.newlineKind))

const REPORT_VARIANTS: Readonly<Record<string, ReportVariant>> = { alpha: 'alpha', beta: 'beta', public: 'public' }

const variantOfReport = (kind: string): ReportVariant => Option.getOrElse(Option.fromNullishOr(REPORT_VARIANTS[kind]), (): ReportVariant => 'complete')

const reportTagsOf = (spec: ExtractionSpec): { readonly [tag: string]: boolean } => Object.fromEntries(spec.apiReport.tagsToReport.map((tag) => [tag, true]))

const outcomeOf = (text: string) => (committed: string | null) => (local: boolean): ReportOutcome =>
  reportOutcomeFor(new ReportOutcomeCommand({ newText: text, committed, local }))

export type ReportVariantRequest = {
  readonly spec: ExtractionSpec
  readonly local: boolean
  readonly model: ApiModel
  readonly graph: DeclarationGraph
  readonly messages: ReadonlyArray<import('../front-end/analysis-message.schema.js').AnalysisMessage>
  readonly variant: { readonly kind: string; readonly fileName: string }
}

const reportVariantOf = (path: Path.Path) => (request: ReportVariantRequest): Effect.Effect<ReportVariantText, PlatformError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const file = path.join(request.spec.apiReport.reportFolder, request.variant.fileName)
    const tempFile = path.join(request.spec.apiReport.reportTempFolder, request.variant.fileName)
    const variant = variantOfReport(request.variant.kind)
    const tagsToReport = reportTagsOf(request.spec)
    const warnings = reportWarnings(messageRoutingOf({ settings: request.spec.messages, reportEnabled: request.spec.apiReport.enabled }))(request.messages)
    const sourceEntries = reportSourceEntries({
      graph: request.graph,
      variant,
      warnings,
      tagsToReport,
      tsdocConfiguration: request.spec.tsdocConfiguration,
      includeForgottenExports: request.spec.apiReport.includeForgottenExports,
    })
    const sourceBlocks = sourceBlocksOf(sourceEntries)
    const sourceImports = sourceEntries.flatMap((entry) => entry.imports)
    const text = withNewline(request.spec)(formatApiReport({
      model: request.model,
      variant,
      tagsToReport,
      includeForgottenExports: request.spec.apiReport.includeForgottenExports,
      warnings,
      sourceBlocks,
      sourceImports,
      packageDocumentation: request.graph.entryPoints.some((entry) => packageDocumentationOf(entry.declarationFile)(request.graph)),
    }))
    const committed = Option.getOrNull(yield* committedTextOf(file))
    return { kind: request.variant.kind, file, tempFile, text, outcome: outcomeOf(text)(committed)(request.local) }
  })

export type ReportsRequest = {
  readonly spec: ExtractionSpec
  readonly local: boolean
  readonly model: ApiModel
  readonly graph: DeclarationGraph
  readonly messages: ReadonlyArray<import('../front-end/analysis-message.schema.js').AnalysisMessage>
}

const reportTextsOf = (path: Path.Path) => (request: ReportsRequest): Effect.Effect<ReadonlyArray<ReportVariantText>, PlatformError, FileSystem.FileSystem> =>
  request.spec.apiReport.enabled
    ? Effect.forEach(request.spec.apiReport.variants, (variant) => reportVariantOf(path)({ ...request, variant }), { concurrency: 1 })
    : Effect.succeed([])

const tsdocConfigOf = (spec: ExtractionSpec): Schema.Json =>
  Option.getOrElse(
    Schema.encodeUnknownOption(Schema.Json)(TSDocConfigFile.loadFromParser(spec.tsdocConfiguration).saveToObject()),
    () => ({}),
  )

const projectFolderUrlFieldOf = (spec: ExtractionSpec): { readonly projectFolderUrl?: string } =>
  spec.docModel.projectFolderUrl === '' ? {} : { projectFolderUrl: spec.docModel.projectFolderUrl }

const docModelSourceOfSpec = (spec: ExtractionSpec, graph: DeclarationGraph) =>
  docModelSourceOf({
    graph,
    packageName: spec.packageName,
    projectFolder: spec.projectFolder,
    tsdocConfiguration: spec.tsdocConfiguration,
    enumMemberOrder: spec.enumMemberOrder,
    includeForgottenExports: spec.docModel.includeForgottenExports,
  })

const docModelOf = (spec: ExtractionSpec) => (model: ApiModel, graph: DeclarationGraph): { readonly file: string; readonly text: string } | null =>
  spec.docModel.enabled
    ? {
        file: spec.docModel.apiJsonFilePath,
        text: withNewline(spec)(formatDocModel({
          model,
          source: docModelSourceOfSpec(spec, graph),
          releaseTagsToTrim: spec.docModel.releaseTagsToTrim,
          ...projectFolderUrlFieldOf(spec),
          enumMemberOrder: spec.enumMemberOrder,
          tsdocConfig: tsdocConfigOf(spec),
          testMode: spec.testMode,
        })),
      }
    : null

const tsdocMetadataOf = (spec: ExtractionSpec): { readonly file: string; readonly text: string } | null =>
  spec.tsdocMetadata.enabled ? { file: spec.tsdocMetadata.tsdocMetadataFilePath, text: withNewline(spec)(formatTsdocMetadata()) } : null

type RollupTarget = { readonly variant: RollupVariantName | 'untrimmed'; readonly file: string }

const rollupTargetsOf = (spec: ExtractionSpec): ReadonlyArray<RollupTarget> =>
  spec.dtsRollup.enabled
    ? [
        { variant: 'public' as const, file: spec.dtsRollup.publicTrimmedFilePath },
        { variant: 'alpha' as const, file: spec.dtsRollup.alphaTrimmedFilePath },
        { variant: 'beta' as const, file: spec.dtsRollup.betaTrimmedFilePath },
        { variant: 'untrimmed' as const, file: spec.dtsRollup.untrimmedFilePath },
      ].filter((target) => target.file !== '')
    : []

const trimmedTextOf = (request: { readonly code: string; readonly tags: TagTree; readonly target: RollupTarget; readonly statements: Parameters<typeof trimBundle>[0]['statements']; readonly comments: Parameters<typeof trimBundle>[0]['comments']; readonly omitTrimmingComments: boolean }): RollupText => {
  if (request.target.variant === 'untrimmed') return { variant: request.target.variant, file: request.target.file, text: request.code, incompatible: [] }
  const trimmed = trimBundle({ text: request.code, statements: request.statements, comments: request.comments, tags: request.tags, variant: request.target.variant, omitTrimmingComments: request.omitTrimmingComments })
  return { variant: request.target.variant, file: request.target.file, text: trimmed.code, incompatible: trimmed.incompatible }
}

export type RollupTextsRequest = {
  readonly spec: ExtractionSpec
  readonly model: ApiModel
  readonly code: string
}

const normalizedDeclarationCode = (code: string): string => code.replace(/^export interface /gm, 'export declare interface ')

const rollupTextsOf = (request: RollupTextsRequest): Effect.Effect<ReadonlyArray<RollupText>, UnsupportedDeclaration, DeclarationParserId> =>
  Effect.gen(function* () {
    const parser = yield* DeclarationParser
    const code = normalizedDeclarationCode(request.code)
    const parsed = yield* parser.parse('rollup.d.ts', code)
    const tags: TagTree = tagTreeOf(request.model)
    return rollupTargetsOf(request.spec).map((target) =>
      trimmedTextOf({
        code,
        tags,
        target,
        statements: parsed.program.body,
        comments: parsed.comments,
        omitTrimmingComments: request.spec.dtsRollup.omitTrimmingComments,
      }),
    )
  })

export type RollupsRequest = {
  readonly spec: ExtractionSpec
  readonly model: ApiModel
  readonly bundles: ReadonlyArray<{ readonly exportPath: string; readonly code: string }>
}

const rollupsOf = (request: RollupsRequest): Effect.Effect<ReadonlyArray<RollupText>, UnsupportedDeclaration, DeclarationParserId> =>
  request.bundles.length === 0
    ? Effect.succeed([])
    : rollupTextsOf({ spec: request.spec, model: request.model, code: request.bundles.map((bundle) => bundle.code).join('\n') })

export type ExtractSurfaceRequest = { readonly spec: ExtractionSpec; readonly local: boolean }

export const extractSurface = (request: ExtractSurfaceRequest): Effect.Effect<ExtractedSurface, SurfaceError, SurfaceServices> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const analysis = yield* analyseWith({
      apiReport: request.spec.apiReport.enabled,
      apiReportVariantCount: request.spec.apiReport.enabled ? request.spec.apiReport.variants.length : 0,
      dtsRollup: request.spec.dtsRollup.enabled,
      dtsRollupOutputCount: rollupTargetsOf(request.spec).length,
      mainEntryPointFilePath: request.spec.mainEntryPointFilePath,
      tsdocConfiguration: request.spec.tsdocConfiguration,
      enumMemberOrder: request.spec.enumMemberOrder,
      includeForgottenExports: request.spec.apiReport.includeForgottenExports,
    })(request.spec.source)
    const reports = yield* reportTextsOf(path)({ spec: request.spec, local: request.local, model: analysis.model, graph: analysis.graph, messages: analysis.messages })
    const bundles = yield* bundledDeclarations({ spec: request.spec, declarations: analysis.declarations })
    const rollups = (yield* rollupsOf({ spec: request.spec, model: analysis.model, bundles })).map((rollup) => ({ ...rollup, text: withNewline(request.spec)(rollup.text) }))
    const entryPoint = Option.getOrElse(Option.map(Arr.head(analysis.model.entryPoints), (entry) => entry.path), () => '.')
    const incompatibleMessages = rollups.flatMap((rollup) =>
      rollup.incompatible.map((incompatible) => ({
        category: 'Extractor' as const,
        messageId: 'ae-incompatible-release-tags' as const,
        entryPoint,
        item: incompatible.name,
        symbol: incompatible.referenced,
      })),
    )
    return {
      spec: request.spec,
      local: request.local,
      model: analysis.model,
      messages: [...analysis.messages, ...incompatibleMessages],
      reports,
      docModel: docModelOf(request.spec)(analysis.model, analysis.graph),
      tsdocMetadata: tsdocMetadataOf(request.spec),
      rollups,
    }
  })
