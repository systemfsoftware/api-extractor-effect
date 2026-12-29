import { describe, it } from '@systemfsoftware/vitest'
import { Result } from 'effect'
import { defaultCorpus } from '../rules/default-corpus.js'
import { type AmbiguousRuleCorpus, type CompareSurfaces, type Verdict, judge } from '../verdict.schema.js'
import { empty } from './surfaces.js'

describe('judgeSurfaces', () => {
  it('Should_EchoEngineCorpusVersionAndDeclarations_When_JudgingSurfaces', function* ({ expect }) {
    const command: CompareSurfaces = {
      _tag: 'CompareSurfaces',
      engine: 'fixture@1.2.3',
      before: { ...empty, producer: { ...empty.producer, declarations: 'before-declarations' } },
      after: { ...empty, producer: { ...empty.producer, declarations: 'after-declarations' } },
      corpus: defaultCorpus,
    }
    const outcome = judge(command)
    const echoed = Result.match(outcome, {
      onSuccess: (verdict: Verdict) => ({
        engine: verdict.engine,
        corpusVersion: verdict.corpusVersion,
        declarations: verdict.declarations,
      }),
      onFailure: (_failure: AmbiguousRuleCorpus) => undefined,
    })
    yield* expect(echoed).toEqual({
      engine: 'fixture@1.2.3',
      corpusVersion: defaultCorpus.corpusVersion,
      declarations: { before: 'before-declarations', after: 'after-declarations' },
    })
  })
})
