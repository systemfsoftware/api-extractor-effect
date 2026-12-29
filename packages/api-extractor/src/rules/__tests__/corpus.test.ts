import { Verdict } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
import { describe, it } from '@systemfsoftware/vitest'

type ChangeExtras = Partial<Pick<Verdict.Change, 'channel' | 'direction'>>

describe('The shipped rule corpus classifies every change and keeps no dead rule', () => {
  it('Should_VerifyEveryChangeKindTheDiffEmitsIsClassifiedBySomeRule_When_Classified', function* ({ expect }) {
    const s_corpus = yield* (Effect.sync(() => Verdict.defaultCorpus))
    const s_unclassified = yield* (Effect.sync(() => Verdict.ChangeKind.literals.filter((kind) => !s_corpus.rules.some((rule) => rule.match.kind === kind))))
    yield* (expect(s_unclassified).toEqual([]))
  })

  it('Should_VerifyEveryShippedRuleClassifiesAtLeastOneChange_When_Classified', function* ({ expect }) {
    const s_corpus = yield* (Effect.sync(() => Verdict.defaultCorpus))
    const s_dead = yield* (Effect.sync(() => {
            const channels: ReadonlyArray<ChangeExtras> = [
              {},
              ...s_corpus.channelTypes.flatMap((type) =>
                type.channels.map((slot): ChangeExtras => ({ channel: slot.name })),
              ),
            ]
            const directions: ReadonlyArray<ChangeExtras> = [
              {},
              ...Verdict.Direction.literals.map((direction): ChangeExtras => ({ direction })),
            ]
            const changes: ReadonlyArray<Verdict.Change> = Verdict.ChangeKind.literals.flatMap((kind) =>
              Verdict.Position.literals.flatMap((position) =>
                channels.flatMap((channel) =>
                  directions.map(
                    (direction): Verdict.Change => ({
                      kind,
                      location: '.:x',
                      position,
                      ...channel,
                      ...direction,
                    }),
                  ),
                ),
              ),
            )
            const fired = new Set(changes.map((change) => Verdict.classify(s_corpus, change).rule_id))
            return s_corpus.rules.map((rule) => rule.rule_id).filter((id) => !fired.has(id))
          }))
    yield* (expect(s_dead).toEqual([]))
  })
})
