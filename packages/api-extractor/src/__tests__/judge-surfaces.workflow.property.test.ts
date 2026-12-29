import { describe } from '@systemfsoftware/vitest'
import { Result } from 'effect'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { Bump } from '../rules/corpus.schema.js'
import { type AmbiguousRuleCorpus, type Verdict, VerdictFacts } from '../verdict.schema.js'

const rankOf = (bump: Bump): number => Bump.literals.indexOf(bump)

const strictlyOrdered = (values: ReadonlyArray<string>): boolean =>
  values.every((value, index) => {
    const previous = values[index - 1]
    return previous === undefined || previous < value
  })

const hasLocation = (command: VerdictFacts, ruleId: string, location: string): boolean =>
  command.findings.some((finding) => finding.rule_id === ruleId && finding.locations.includes(location))

const bumpRuleHolds = (command: VerdictFacts, verdict: Verdict): boolean => {
  const verdictRank = rankOf(verdict.bump)
  const noFindingOutranks = command.findings.every((finding) => rankOf(finding.bump) <= verdictRank)
  const topBumpIsPresent = command.findings.length === 0
    ? verdict.bump === 'none'
    : command.findings.some((finding) => finding.bump === verdict.bump)
  return noFindingOutranks && topBumpIsPresent
}

const orderedFindingsHold = (command: VerdictFacts, verdict: Verdict): boolean => {
  const ruleIds = new Set(command.findings.map((finding) => finding.rule_id))
  return (
    verdict.findings.length === ruleIds.size &&
    strictlyOrdered(verdict.findings.map((finding) => finding.rule_id)) &&
    verdict.findings.every(
      (finding) =>
        strictlyOrdered(finding.locations) &&
        finding.locations.every((location) => hasLocation(command, finding.rule_id, location)) &&
        command.findings
          .filter((source) => source.rule_id === finding.rule_id)
          .every((source) => source.locations.every((location) => finding.locations.includes(location))),
    )
  )
}

const refusalNamesAmbiguities = (command: VerdictFacts, failure: AmbiguousRuleCorpus): boolean =>
  failure.ambiguities.length === command.ambiguities.length &&
  failure.ambiguities.every((ambiguity, index) => ambiguity === command.ambiguities[index])

describe('judgeSurfaces', (it) => {
  it.prop(
    '∀c_VerdictFacts_≡BumpFollowsFindings',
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
        onSuccess: (verdict: Verdict) => bumpRuleHolds(command, verdict),
        onFailure: () => true,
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
      return Result.match(outcome, {
        onSuccess: (verdict: Verdict) => orderedFindingsHold(command, verdict),
        onFailure: () => true,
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
        onSuccess: () => command.ambiguities.length === 0,
        onFailure: (failure: AmbiguousRuleCorpus) =>
          command.ambiguities.length > 0 && refusalNamesAmbiguities(command, failure),
      })
    },
  )
})
