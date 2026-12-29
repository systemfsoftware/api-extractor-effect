import { Match, Result, Schema } from 'effect'
import { Workflow } from '@systemfsoftware/effect-machine'
import { ExtractAnswer, ReportEmpty, ReportReady } from './service.schema.js'

export const extractAnswer = Workflow.make({
  name: 'api-extractor-next.extract-answer',
  command: ExtractAnswer,
  decision: Schema.Union([ReportReady, ReportEmpty]),
  error: Schema.Never,
  decide: (command) =>
    Match.value(command.reportText.trim() === '').pipe(
      Match.when(true, () => Result.succeed(ReportEmpty.make({}))),
      Match.when(false, () => Result.succeed(ReportReady.make({ reportText: command.reportText }))),
      Match.exhaustive,
    ),
})
