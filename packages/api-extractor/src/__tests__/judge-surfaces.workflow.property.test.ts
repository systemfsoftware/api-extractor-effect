import { describe } from '@systemfsoftware/vitest'
import { Result } from 'effect'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { CompareSurfaces } from '../verdict.schema.js'

type Bump = 'none' | 'patch' | 'minor' | 'major'

const BUMP_RANK: Readonly<Record<Bump, number>> = { none: 0, patch: 1, minor: 2, major: 3 }

const highestBump = (findings: ReadonlyArray<{ readonly bump: Bump }>): Bump =>
  findings.reduce<Bump>(
    (highest, finding) => (BUMP_RANK[finding.bump] > BUMP_RANK[highest] ? finding.bump : highest),
    'none',
  )

const strictlyOrdered = (values: ReadonlyArray<string>): boolean =>
  values.every((value, index) => {
    const previous = values[index - 1]
    return previous === undefined || previous < value
  })

describe('judgeSurfaces', (it) => {
  it.prop(
    '∀c_CompareSurfaces_≡BumpIsHighestFinding',
    {
      of: [CompareSurfaces],
      subject: judgeSurfaces,
      cover: {
        emptyCorpus: [(command) => command.corpus.rules.length === 0, 0.05],
        someRules: [(command) => command.corpus.rules.length > 0, 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      return Result.match(outcome, {
        onSuccess: (verdict) => verdict.bump === highestBump(verdict.findings),
        onFailure: () => true,
      })
    },
  )

  it.prop(
    '∀c_CompareSurfaces_≡FindingsAndLocationsOrdered',
    {
      of: [CompareSurfaces],
      subject: judgeSurfaces,
      cover: {
        emptyCorpus: [(command) => command.corpus.rules.length === 0, 0.05],
        someRules: [(command) => command.corpus.rules.length > 0, 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      return Result.match(outcome, {
        onSuccess: (verdict) =>
          strictlyOrdered(verdict.findings.map((finding) => finding.rule_id)) &&
          verdict.findings.every((finding) => strictlyOrdered(finding.locations)),
        onFailure: () => true,
      })
    },
  )

  it.prop(
    '∀c_CompareSurfaces_≡RefusalNamesAmbiguity',
    {
      of: [CompareSurfaces],
      subject: judgeSurfaces,
      cover: {
        singleRule: [(command) => command.corpus.rules.length === 1, 0.05],
        severalRules: [(command) => command.corpus.rules.length > 1, 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      return Result.match(outcome, {
        onSuccess: () => true,
        onFailure: (failure) => failure.ambiguities.length > 0,
      })
    },
  )
})
