import { Effect, FileSystem, Option, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { ApiModel } from '../model/api-model.schema.ts'
import { analyse } from '../front-end/analyse.ts'
import type { CompilerEmitterId, IsolatedEmitterId } from '../front-end/declaration-emitter.service.ts'
import { DeclarationParser, type DeclarationParserId } from '../front-end/declaration-parser.service.ts'
import type { CompilerRejected, CompilerUnavailable, NotIsolated, UnsupportedDeclaration } from '../front-end/front-end-error.schema.ts'
import type { ExtractionSpec } from '../input/extraction-input.service.ts'
import { formatApiReport, type ReportVariant } from '../output/api-report.ts'
import { formatDocModel } from '../output/doc-model.ts'
import { type RollupVariantName, tagMapOf, type TrimTag, trimBundle } from '../output/release-trimming.ts'
import { formatTsdocMetadata } from '../output/tsdoc-metadata.ts'
import type { RollupBundlerId, RollupRejected } from '../output/rollup-bundler.service.ts'
import { bundledDeclarations } from './emit-declarations.cell.ts'
import type { ExtractedSurface, ReportVariantText, RollupText } from './extraction-pipeline.schema.ts'
import { ReportOutcomeCommand, type ReportOutcome, reportOutcomeFor } from './report-outcome.schema.ts'

export type SurfaceError = CompilerRejected | CompilerUnavailable | NotIsolated | UnsupportedDeclaration | RollupRejected | PlatformError

export type SurfaceServices = FileSystem.FileSystem | Path.Path | IsolatedEmitterId | CompilerEmitterId | DeclarationParserId | RollupBundlerId

const committedTextOf = (file: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    return yield* fileSystem.readFileString(file).pipe(Effect.option)
  })

const REPORT_VARIANTS: Readonly<Record<string, ReportVariant>> = { alpha: 'alpha', beta: 'beta', public: 'public' }

const variantOfReport = (kind: string): ReportVariant => Option.getOrElse(Option.fromNullishOr(REPORT_VARIANTS[kind]), (): ReportVariant => 'complete')

const reportTagsOf = (spec: ExtractionSpec): { readonly [tag: string]: boolean } => Object.fromEntries(spec.apiReport.tagsToReport.map((tag) => [tag, true]))

const outcomeOf = (text: string) => (committed: string | null) => (local: boolean): ReportOutcome =>
  reportOutcomeFor(new ReportOutcomeCommand({ newText: text, committed, local }))

export type ReportVariantRequest = {
  readonly spec: ExtractionSpec
  readonly local: boolean
  readonly model: ApiModel
  readonly variant: { readonly kind: string; readonly fileName: string }
}

const reportVariantOf = (path: Path.Path) => (request: ReportVariantRequest): Effect.Effect<ReportVariantText, PlatformError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const file = path.join(request.spec.apiReport.reportFolder, request.variant.fileName)
    const text = formatApiReport({
      model: request.model,
      variant: variantOfReport(request.variant.kind),
      tagsToReport: reportTagsOf(request.spec),
      includeForgottenExports: request.spec.apiReport.includeForgottenExports,
    })
    const committed = Option.getOrNull(yield* committedTextOf(file))
    return { kind: request.variant.kind, file, text, outcome: outcomeOf(text)(committed)(request.local) }
  })

export type ReportsRequest = {
  readonly spec: ExtractionSpec
  readonly local: boolean
  readonly model: ApiModel
}

const reportTextsOf = (path: Path.Path) => (request: ReportsRequest): Effect.Effect<ReadonlyArray<ReportVariantText>, PlatformError, FileSystem.FileSystem> =>
  request.spec.apiReport.enabled
    ? Effect.forEach(request.spec.apiReport.variants, (variant) => reportVariantOf(path)({ ...request, variant }), { concurrency: 1 })
    : Effect.succeed([])

const docModelOf = (spec: ExtractionSpec) => (model: ApiModel): { readonly file: string; readonly text: string } | null =>
  spec.docModel.enabled
    ? {
        file: spec.docModel.apiJsonFilePath,
        text: formatDocModel({ model, releaseTagsToTrim: spec.docModel.releaseTagsToTrim, projectFolderUrl: spec.docModel.projectFolderUrl }),
      }
    : null

const tsdocMetadataOf = (spec: ExtractionSpec): { readonly file: string; readonly text: string } | null =>
  spec.tsdocMetadata.enabled ? { file: spec.tsdocMetadata.tsdocMetadataFilePath, text: formatTsdocMetadata() } : null

type RollupTarget = { readonly variant: RollupVariantName | 'untrimmed'; readonly file: string }

const rollupTargetsOf = (spec: ExtractionSpec): ReadonlyArray<RollupTarget> =>
  spec.dtsRollup.enabled
    ? [
        { variant: 'untrimmed' as const, file: spec.dtsRollup.untrimmedFilePath },
        { variant: 'alpha' as const, file: spec.dtsRollup.alphaTrimmedFilePath },
        { variant: 'beta' as const, file: spec.dtsRollup.betaTrimmedFilePath },
        { variant: 'public' as const, file: spec.dtsRollup.publicTrimmedFilePath },
      ].filter((target) => target.file !== '')
    : []

const trimmedTextOf = (request: { readonly code: string; readonly tags: ReadonlyMap<string, TrimTag>; readonly target: RollupTarget; readonly statements: Parameters<typeof trimBundle>[0]['statements']; readonly comments: Parameters<typeof trimBundle>[0]['comments'] }): RollupText => {
  if (request.target.variant === 'untrimmed') return { variant: request.target.variant, file: request.target.file, text: request.code, incompatible: [] }
  const trimmed = trimBundle({ text: request.code, statements: request.statements, comments: request.comments, tags: request.tags, variant: request.target.variant })
  return { variant: request.target.variant, file: request.target.file, text: trimmed.code, incompatible: trimmed.incompatible }
}

export type RollupTextsRequest = {
  readonly spec: ExtractionSpec
  readonly model: ApiModel
  readonly code: string
}

const rollupTextsOf = (request: RollupTextsRequest): Effect.Effect<ReadonlyArray<RollupText>, UnsupportedDeclaration, DeclarationParserId> =>
  Effect.gen(function* () {
    const parser = yield* DeclarationParser
    const parsed = yield* parser.parse('rollup.d.ts', request.code)
    const tags: ReadonlyMap<string, TrimTag> = tagMapOf(request.model)
    return rollupTargetsOf(request.spec).map((target) => trimmedTextOf({ code: request.code, tags, target, statements: parsed.program.body, comments: parsed.comments }))
  })

export type RollupsRequest = {
  readonly spec: ExtractionSpec
  readonly model: ApiModel
  readonly bundles: ReadonlyArray<{ readonly exportPath: string; readonly code: string }>
}

const rollupsOf = (request: RollupsRequest): Effect.Effect<ReadonlyArray<RollupText>, UnsupportedDeclaration, DeclarationParserId> =>
  Effect.forEach(
    request.bundles,
    (bundle) => rollupTextsOf({ spec: request.spec, model: request.model, code: bundle.code }),
    { concurrency: 1 },
  ).pipe(Effect.map((perEntry) => perEntry.flat()))

export type ExtractSurfaceRequest = { readonly spec: ExtractionSpec; readonly local: boolean }

export const extractSurface = (request: ExtractSurfaceRequest): Effect.Effect<ExtractedSurface, SurfaceError, SurfaceServices> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const analysis = yield* analyse(request.spec.source)
    const reports = yield* reportTextsOf(path)({ spec: request.spec, local: request.local, model: analysis.model })
    const bundles = yield* bundledDeclarations({ spec: request.spec, declarations: analysis.declarations })
    const rollups = yield* rollupsOf({ spec: request.spec, model: analysis.model, bundles })
    return {
      spec: request.spec,
      model: analysis.model,
      messages: analysis.messages,
      reports,
      docModel: docModelOf(request.spec)(analysis.model),
      tsdocMetadata: tsdocMetadataOf(request.spec),
      rollups,
    }
  })
