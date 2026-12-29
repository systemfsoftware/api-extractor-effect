import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Array as Arr, Result } from 'effect'
import { diffModels } from './diff/change.schema.js'
import { ambiguitiesOf } from './rules/corpus.schema.js'
import { bumpOf, findingsOf } from './rules/finding.schema.js'
import { AmbiguousRuleCorpus, CompareSurfaces, Verdict, VERDICT_SCHEMA_VERSION, VerdictFacts } from './verdict.schema.js'

/** The diff and rule matching for two surfaces: the decision's only input. */
export const verdictFacts = (surfaces: CompareSurfaces): VerdictFacts => {
  const ambiguities = ambiguitiesOf(surfaces.corpus)
  return {
    _tag: 'VerdictFacts',
    engine: surfaces.engine,
    corpusVersion: surfaces.corpus.corpusVersion,
    declarations: {
      before: surfaces.before.producer.declarations,
      after: surfaces.after.producer.declarations,
    },
    findings: ambiguities.length === 0
      ? findingsOf(surfaces.corpus, diffModels(surfaces.before, surfaces.after, surfaces.corpus.channelTypes))
      : [],
    ambiguities,
  }
}

/**
 * The verdict decision: a corpus that cannot pick one rule per change is refused,
 * otherwise the findings become a verdict with the highest bump among them.
 */
export const judgeSurfaces: Workflow.MadeWorkflow<typeof VerdictFacts, typeof Verdict, typeof AmbiguousRuleCorpus> = Workflow.make({
  command: VerdictFacts,
  decision: Verdict,
  error: AmbiguousRuleCorpus,
  decide: ({ engine, corpusVersion, declarations, findings, ambiguities }) =>
    Arr.match(ambiguities, {
      onEmpty: () => Result.succeed(
        new Verdict({
          schemaVersion: VERDICT_SCHEMA_VERSION,
          engine,
          corpusVersion,
          declarations,
          bump: bumpOf(findings),
          findings,
        }),
      ),
      onNonEmpty: (nonEmpty) => Result.fail(new AmbiguousRuleCorpus({ corpusVersion, ambiguities: nonEmpty })),
    }),
})

/** Judges two surfaces against their corpus by preparing the facts and applying the decision. */
export const judge = (surfaces: CompareSurfaces): Result.Result<Verdict, AmbiguousRuleCorpus> =>
  judgeSurfaces(verdictFacts(surfaces))
