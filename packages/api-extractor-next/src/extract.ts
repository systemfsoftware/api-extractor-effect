import { Effect, Layer, Path } from 'effect'
import { buildModel } from './build-model.js'
import { Compiler } from './compiler.service.js'
import type { CompilerFailure } from './errors.schema.js'
import { extractFactsFromLoaded } from './extract-facts.js'
import { formatApiReport } from './report.js'
import type { ExtractReportRequest, ExtractReportResult } from './request.schema.js'

export const extractReport = (
  request: ExtractReportRequest,
): Effect.Effect<ExtractReportResult, CompilerFailure> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const loaded = yield* compiler.sourceFiles
    const facts = yield* extractFactsFromLoaded({ request, loaded })
    return { reportText: formatApiReport(buildModel(facts)) }
  }).pipe(Effect.provide(Layer.provide(Compiler.layer(request), Path.layer)))
