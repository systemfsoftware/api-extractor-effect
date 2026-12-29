import { describe } from '@systemfsoftware/vitest'
import { Result } from 'effect'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { CompareSurfaces } from '../verdict.schema.js'

type FindingSummary = {
  readonly bump: 'none' | 'patch' | 'minor' | 'major'
  readonly locations: ReadonlyArray<string>
  readonly rule_id: string
}

const BUMP_RANK: Readonly<Record<FindingSummary['bump'], number>> = { none: 0, patch: 1, minor: 2, major: 3 }

const highestBump = (findings: ReadonlyArray<FindingSummary>): FindingSummary['bump'] =>
  findings.reduce<FindingSummary['bump']>(
    (highest, finding) => (BUMP_RANK[finding.bump] > BUMP_RANK[highest] ? finding.bump : highest),
    'none',
  )

const strictlyOrdered = (values: ReadonlyArray<string>): boolean =>
  values.every((value, index) => {
    const previous = values[index - 1]
    return previous === undefined || previous < value
  })

const orderedByRuleId = (findings: ReadonlyArray<FindingSummary>): boolean =>
  strictlyOrdered(findings.map((finding) => finding.rule_id))

describe('judgeSurfaces', (it) => {
  it.prop(
    '∀c_CompareSurfaces_≡EchoedAndRanked',
    {
      of: [CompareSurfaces],
      subject: judgeSurfaces,
      cover: {
        succeeded: [(command) => Result.isSuccess(judgeSurfaces(command)), 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      if (Result.isSuccess(outcome)) {
        const verdict = outcome.success
        return (
          verdict.engine === command.engine &&
          verdict.corpusVersion === command.corpus.corpusVersion &&
          verdict.declarations.before === command.before.producer.declarations &&
          verdict.declarations.after === command.after.producer.declarations &&
          verdict.bump === highestBump(verdict.findings) &&
          orderedByRuleId(verdict.findings) &&
          verdict.findings.every((finding) => strictlyOrdered(finding.locations))
        )
      }
      return outcome.failure.corpusVersion === command.corpus.corpusVersion && outcome.failure.ambiguities.length > 0
    },
  )
})
