import { describe, it } from '@systemfsoftware/vitest'
import { Effect, Result } from 'effect'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { defaultCorpus } from '../rules/default-corpus.js'
import type { CompareSurfaces } from '../verdict.schema.js'
import { empty } from './surfaces.js'

describe('judgeSurfaces', () => {
  it('Should_VerifyTheVerdictEchoesTheCommand_When_Judged', function* ({ expect }) {
    const command: CompareSurfaces = {
      _tag: 'CompareSurfaces',
      engine: 'fixture@1.2.3',
      before: { ...empty, producer: { ...empty.producer, declarations: 'before-declarations' } },
      after: { ...empty, producer: { ...empty.producer, declarations: 'after-declarations' } },
      corpus: defaultCorpus,
    }
    const outcome = yield* Effect.sync(() => judgeSurfaces(command))
    const echoed = Result.match(outcome, {
      onSuccess: (verdict) => ({
        engine: verdict.engine,
        corpusVersion: verdict.corpusVersion,
        declarations: verdict.declarations,
      }),
      onFailure: () => undefined,
    })
    yield* expect(echoed).toEqual({
      engine: 'fixture@1.2.3',
      corpusVersion: defaultCorpus.corpusVersion,
      declarations: { before: 'before-declarations', after: 'after-declarations' },
    })
  })
})
