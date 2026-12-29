import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { Effect, Schema } from 'effect'
import { canonicalJson } from './canonical-json.schema.js'
import { judgeSurfaces, verdictFacts } from './judge-surfaces.workflow.js'
import type { ApiModel } from './model/api-model.schema.js'
import type { RuleCorpus } from './rules/corpus.schema.js'
import { defaultCorpus } from './rules/default-corpus.js'
import { CompareSurfaces, RuleCorpusRejected, SurfaceRejected, type Verdict } from './verdict.schema.js'
import { ENGINE } from './version.js'

/** Two encoded surfaces of one package, and the corpus to judge them by (the shipped one when absent). */
export type VerdictInput = {
  readonly before: ApiModel
  readonly after: ApiModel
  readonly corpus?: RuleCorpus
}

/**
 * Judges two surfaces and answers the verdict document as canonical JSON bytes,
 * stamped with this engine. Both surfaces and the corpus are decoded before the
 * diff and rule matching prepare the decision's facts.
 */
export const verdictCell: Sandwich.WrittenCell<VerdictInput, never, never, typeof Verdict, string, RuleCorpusRejected | SurfaceRejected, never> = Sandwich.named(
  'api_extractor.verdict',
)((input: VerdictInput) =>
  Schema.decodeUnknownEffect(CompareSurfaces)({
    _tag: 'CompareSurfaces' as const,
    engine: ENGINE,
    before: input.before,
    after: input.after,
    corpus: input.corpus ?? defaultCorpus,
  }).pipe(
    Effect.map(verdictFacts),
    Effect.catchTag('SchemaError', (error) => Effect.fail(new SurfaceRejected({ issue: error.message }))),
  ),
)
  .decide(judgeSurfaces)
  .write({
    Verdict: (verdict) => Effect.succeed(canonicalJson(verdict)),
    AmbiguousRuleCorpus: ({ corpusVersion, ambiguities }) => Effect.fail(new RuleCorpusRejected({ corpusVersion, ambiguities })),
    CommandRejected: ({ issue }) => Effect.fail(new SurfaceRejected({ issue })),
  })
