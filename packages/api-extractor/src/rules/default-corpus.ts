import { Effect, Schema } from 'effect'
import corpusV1 from './corpus.v1.json' with { type: 'json' }
import { RuleCorpus, type RuleCorpus as RuleCorpusType } from './corpus.schema.js'

// The shipped corpus is repository source, checked by this package's tests, so a
// corpus that does not decode is a defect; module load is where it surfaces.
export const defaultCorpus: RuleCorpusType = Effect.runSync(Schema.decodeUnknownEffect(RuleCorpus)(corpusV1))
