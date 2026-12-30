import { Effect, Path } from 'effect'
import { buildModel } from './build-model.js'
import { ExtractFailure } from './errors.schema.js'
import { extractFactsFromLoaded } from './extract-facts.js'
import { closeProgramPromise, loadLocalSources, openProgramPromise } from './program.js'
import { formatApiReport } from './report.js'
import type { ExtractReportRequest, ExtractReportResult } from './request.schema.js'

const openOf = (request: ExtractReportRequest, path: Path.Path): Effect.Effect<Awaited<ReturnType<typeof openProgramPromise>>, ExtractFailure> =>
  Effect.tryPromise({
    try: () => openProgramPromise({ request, path }),
    catch: (cause) => ExtractFailure.make({ step: 'open program', cause }),
  })

const extractWithPath = (request: ExtractReportRequest, path: Path.Path): Effect.Effect<ExtractReportResult, ExtractFailure> =>
  Effect.scoped(Effect.gen(function* () {
    const opened = yield* Effect.acquireRelease(openOf(request, path), (program) => Effect.promise(() => closeProgramPromise(program)))
    const loaded = yield* loadLocalSources(opened)
    const facts = yield* Effect.tryPromise({
      try: () => extractFactsFromLoaded({ opened, request, loaded }),
      catch: (cause) => ExtractFailure.make({ step: 'extract facts', cause }),
    })
    return { reportText: formatApiReport(buildModel(facts)) }
  }))

export const extractReport = (request: ExtractReportRequest): Effect.Effect<ExtractReportResult, ExtractFailure> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    return yield* extractWithPath(request, path)
  }).pipe(Effect.provide(Path.layer))
