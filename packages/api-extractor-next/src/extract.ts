import { Duration, Effect, Match, Path, Stream } from 'effect'
import { Machine } from '@systemfsoftware/effect-machine'
import { buildModel } from './build-model.js'
import { ExtractFailure } from './errors.schema.js'
import { extractAnswer } from './extract-answer.workflow.js'
import { ExtractionState } from './extract.schema.js'
import { extractFacts } from './extract-facts.js'
import { closeProgram, openProgram, type OpenedProgram } from './program.js'
import { formatApiReport } from './report.js'
import type { ExtractReportRequest, ExtractReportResult } from './request.schema.js'
import { ExtractAnswer, ExtractionFailed, ReportReady } from './service.schema.js'

type ExtractTextOutcome =
  | { readonly ok: true; readonly reportText: string }
  | { readonly ok: false; readonly failure: ExtractFailure }

const reportOutcome = (facts: Awaited<ReturnType<typeof extractFacts>>): ExtractTextOutcome => ({
  ok: true,
  reportText: formatApiReport(buildModel(facts)),
})

const finishExtraction = (input: {
  readonly opened: OpenedProgram
  readonly request: ExtractReportRequest
}): Promise<ExtractTextOutcome> =>
  extractFacts({ opened: input.opened, request: input.request }).then(
    (facts) => closeProgram(input.opened).then(() => reportOutcome(facts)),
    (cause) => closeProgram(input.opened).then(() => Promise.reject(cause)),
  )

export const extractReportText = (input: {
  readonly request: ExtractReportRequest
  readonly path: Path.Path
}): Promise<ExtractTextOutcome> =>
  openProgram({ request: input.request, path: input.path })
    .then((outcome) =>
      outcome.ok
        ? finishExtraction({ opened: outcome.opened, request: input.request })
        : Promise.resolve({ ok: false, failure: outcome.failure }),
    )
    .catch((cause) => Promise.resolve({ ok: false, failure: ExtractFailure.make({ step: 'extract', cause }) }))

export type ExtractorShape = {
  readonly extractAnswer: (request: ExtractReportRequest) => Effect.Effect<ExtractAnswer, ExtractFailure>
}

export class Extractor extends Machine.Service<Extractor, ExtractorShape>()('api-extractor-next/Extractor') {}

const extractAnswerEffect = (input: {
  readonly request: ExtractReportRequest
  readonly path: Path.Path
}): Effect.Effect<ExtractAnswer, ExtractFailure> =>
  Effect.tryPromise({
    try: () => extractReportText(input),
    catch: (cause) => ExtractFailure.make({ step: 'extract', cause }),
  }).pipe(
    Effect.flatMap((outcome) =>
      outcome.ok
        ? Effect.succeed(ExtractAnswer.make({ reportText: outcome.reportText }))
        : Effect.fail(outcome.failure),
    ),
  )

const extractorLayer = Extractor.layer({
  extractAnswer: (request) =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      return yield* extractAnswerEffect({ request, path })
    }).pipe(Effect.provide(Path.layer)),
})

const extractionMachine = Machine.make({
  outcomes: [ReportReady, ExtractionFailed],
  start: (request: ExtractReportRequest) => ExtractionState.make({ request }),
  states: {
    ExtractionState: Machine.work(ExtractionState, {
      run: (state) => Extractor.calls.extractAnswer(state.request),
      answer: ExtractAnswer,
      within: () => Duration.minutes(5),
      decide: {
        workflow: extractAnswer,
        command: (_state, answer) => ExtractAnswer.make({ reportText: answer.reportText }),
      },
      on: {
        ReportReady: (_state, decision) => decision,
        ReportEmpty: () =>
          ExtractionFailed.make({ step: 'empty report', cause: 'the extractor produced no report text' }),
        ExtractFailure: (_state, failure) =>
          ExtractionFailed.make({ step: failure.step, cause: failure.cause }),
        Undecodable: (_state, fact) =>
          ExtractionFailed.make({ step: 'decode answer', cause: fact.message }),
        TimedOut: () =>
          ExtractionFailed.make({ step: 'compiler timeout', cause: 'the compiler did not answer in time' }),
      },
    }),
  },
})

export const extractReport = (request: ExtractReportRequest): Effect.Effect<ExtractReportResult, ExtractFailure> =>
  Machine.run(extractionMachine, {
    input: request,
    signals: Stream.empty,
    layer: extractorLayer,
  }).pipe(
    Effect.flatMap((outcome) =>
      Match.value(outcome).pipe(
        Match.tag('ReportReady', (ready) => Effect.succeed({ reportText: ready.reportText })),
        Match.tag('ExtractionFailed', (failed) =>
          Effect.fail(ExtractFailure.make({ step: failed.step, cause: failed.cause })),
        ),
        Match.exhaustive,
      ),
    ),
  )
