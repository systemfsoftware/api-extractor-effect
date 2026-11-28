import { Result } from 'effect'
import { Workflow } from '@systemfsoftware/effect-cell-types'
import { ReportOutcomeCommand, ReportOutcome, ReportRejected, reportOutcomeFor } from './report-outcome.schema.ts'

export const reportOutcome: Workflow.MadeWorkflow<typeof ReportOutcomeCommand, typeof ReportOutcome, typeof ReportRejected> = Workflow.make({
  command: ReportOutcomeCommand,
  decision: ReportOutcome,
  error: ReportRejected,
  decide: (command) => Result.succeed(reportOutcomeFor(command)),
})
