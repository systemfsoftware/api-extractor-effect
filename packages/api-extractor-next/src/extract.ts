import { Effect, Path } from 'effect'
import { buildModel } from './build-model.js'
import { compilerLayer } from './compiler.service.js'
import type { CompilerFailure } from './errors.schema.js'
import { extractFactsFromLoaded } from './extract-facts.js'
import { loadLocalSources } from './program.js'
import { formatApiReport } from './report.js'
import type { ExtractReportRequest, ExtractReportResult } from './request.schema.js'

const extractWithCompiler = (
  request: ExtractReportRequest, path: Path.Path,
): Effect.Effect<ExtractReportResult, CompilerFailure> =>
  Effect.gen(function* () {
    const loaded = yield* loadLocalSources
    const facts = yield* extractFactsFromLoaded({ request, loaded })
    return { reportText: formatApiReport(buildModel(facts)) }
  }).pipe(Effect.provide(compilerLayer({ request, path })))

export const extractReport = (
  request: ExtractReportRequest,
): Effect.Effect<ExtractReportResult, CompilerFailure> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    return yield* extractWithCompiler(request, path)
  }).pipe(Effect.provide(Path.layer))
