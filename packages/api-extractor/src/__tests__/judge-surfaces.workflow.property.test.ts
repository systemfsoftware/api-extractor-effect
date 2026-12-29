import { describe } from '@systemfsoftware/vitest'
import { Result } from 'effect'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { type AmbiguousRuleCorpus, type Verdict, VerdictFacts } from '../verdict.schema.js'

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

const uniqueRuleIds = (command: VerdictFacts): ReadonlyArray<string> =>
  [...new Set(command.findings.map((finding) => finding.rule_id))].sort()

const hasLocation = (command: VerdictFacts, ruleId: string, location: string): boolean =>
  command.findings.some((finding) => finding.rule_id === ruleId && finding.locations.includes(location))

describe('judgeSurfaces', (it) => {
  it.prop(
    '∀c_VerdictFacts_≡BumpIsHighestFinding',
    {
      of: [VerdictFacts],
      subject: judgeSurfaces,
      cover: {
        emptyFindings: [(command: VerdictFacts) => command.findings.length === 0, 0.05],
        someFindings: [(command: VerdictFacts) => command.findings.length > 0, 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      return Result.match(outcome, {
        onSuccess: (verdict: Verdict) =>
          command.ambiguities.length === 0 &&
          verdict.bump === highestBump(command.findings),
        onFailure: (failure: AmbiguousRuleCorpus) =>
          command.ambiguities.length > 0 &&
          failure.ambiguities.length === command.ambiguities.length,
      })
    },
  )

  it.prop(
    '∀c_VerdictFacts_≡FindingsAndLocationsOrdered',
    {
      of: [VerdictFacts],
      subject: judgeSurfaces,
      cover: {
        emptyFindings: [(command: VerdictFacts) => command.findings.length === 0, 0.05],
        someFindings: [(command: VerdictFacts) => command.findings.length > 0, 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      const expectedRuleIds = uniqueRuleIds(command)
      return Result.match(outcome, {
        onSuccess: (verdict: Verdict) =>
          command.ambiguities.length === 0 &&
          verdict.findings.length === expectedRuleIds.length &&
          verdict.findings.every(
            (finding, index) =>
              finding.rule_id === expectedRuleIds[index] &&
              strictlyOrdered(finding.locations) &&
              finding.locations.every((location) => hasLocation(command, finding.rule_id, location)),
          ),
        onFailure: (failure: AmbiguousRuleCorpus) =>
          command.ambiguities.length > 0 &&
          failure.ambiguities.length > 0,
      })
    },
  )

  it.prop(
    '∀c_VerdictFacts_≡RefusalNamesAmbiguity',
    {
      of: [VerdictFacts],
      subject: judgeSurfaces,
      cover: {
        emptyAmbiguities: [(command: VerdictFacts) => command.ambiguities.length === 0, 0.05],
        someAmbiguities: [(command: VerdictFacts) => command.ambiguities.length > 0, 0.05],
      },
    },
    (judge, [command]) => {
      const outcome = judge(command)
      return Result.match(outcome, {
        onSuccess: (verdict: Verdict) =>
          command.ambiguities.length === 0 &&
          verdict.corpusVersion === command.corpusVersion,
        onFailure: (failure: AmbiguousRuleCorpus) =>
          command.ambiguities.length > 0 &&
          failure.corpusVersion === command.corpusVersion &&
          failure.ambiguities.length === command.ambiguities.length &&
          failure.ambiguities.every((ambiguity, index) => ambiguity === command.ambiguities[index]),
      })
    },
  )
})
