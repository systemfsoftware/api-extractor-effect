import { Effect, Layer, Path } from 'effect'
import { buildModel } from './build-model.js'
import { Compiler } from './compiler.service.js'
import { MissingExport, type CompilerFailure } from './errors.schema.js'
import { extractFactsFromLoaded } from './extract-facts.js'
import { missingExportsOf } from './missing-exports.js'
import type { ApiModel } from './model.js'
import { formatApiReport } from './report.js'
import type {
  ExtractOutputsRequest,
  ExtractOutputsResult,
  ExtractReportRequest,
  ExtractReportResult,
  ExtractRollupRequest,
  ExtractRollupResult,
  RollupVariant,
} from './request.schema.js'
import { formatRollup } from './rollup.js'

const extractedModel = (
  request: ExtractReportRequest,
): Effect.Effect<ApiModel, CompilerFailure> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const loaded = yield* compiler.sourceFiles
    const facts = yield* extractFactsFromLoaded({ request, loaded })
    const model = buildModel(facts)
    const missing = missingExportsOf(model)[0]
    if (missing !== undefined) {
      return yield* MissingExport.make({
        entryPoint: model.entryPoint,
        typeName: missing.typeName,
        declaration: missing.declaration,
      })
    }
    return model
  }).pipe(Effect.provide(Layer.provide(Compiler.layer(request), Path.layer)))

export const extractReport = (
  request: ExtractReportRequest,
): Effect.Effect<ExtractReportResult, CompilerFailure> =>
  extractedModel(request).pipe(Effect.map((model) => ({ reportText: formatApiReport(model) })))

export const extractRollup = (
  request: ExtractRollupRequest,
): Effect.Effect<ExtractRollupResult, CompilerFailure> =>
  extractedModel(request).pipe(
    Effect.map((model) => ({
      rollupText: formatRollup({
        model,
        variant: request.variant,
        omitTrimmingComments: request.omitTrimmingComments === true,
      }),
    })),
  )

export const extractOutputs = (
  request: ExtractOutputsRequest,
): Effect.Effect<ExtractOutputsResult, CompilerFailure> =>
  extractedModel(request).pipe(
    Effect.map((model) => {
      const rollupOf = (variant: RollupVariant): string =>
        formatRollup({ model, variant, omitTrimmingComments: request.omitTrimmingComments === true })
      return {
        reportText: formatApiReport(model),
        rollups: {
          untrimmed: rollupOf('untrimmed'),
          alpha: rollupOf('alpha'),
          beta: rollupOf('beta'),
          public: rollupOf('public'),
        },
      }
    }),
  )
