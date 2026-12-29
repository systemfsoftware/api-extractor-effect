import { Workflow } from '@systemfsoftware/effect-cell-types'
import { AmbiguousRuleCorpus, Verdict, VerdictFacts, decideVerdict } from './verdict.schema.js'

/**
 * The verdict decision: a corpus that cannot pick one rule per change is refused,
 * otherwise the findings become a verdict with the highest bump among them.
 */
export const judgeSurfaces: Workflow.MadeWorkflow<typeof VerdictFacts, typeof Verdict, typeof AmbiguousRuleCorpus> = Workflow.make({
  command: VerdictFacts,
  decision: Verdict,
  error: AmbiguousRuleCorpus,
  decide: (facts: VerdictFacts) => decideVerdict(facts),
})
