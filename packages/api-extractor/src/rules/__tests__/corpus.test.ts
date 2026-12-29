import { Verdict } from '@systemfsoftware/api-extractor'
import { describe, it } from '@systemfsoftware/vitest'

type ChangeExtras = Partial<Pick<Verdict.Change, 'channel' | 'direction'>>

describe('The shipped rule corpus classifies every change and keeps no dead rule', () => {
  it('Should_ClassifyEveryDiffChangeKind_When_Judged', function* ({ expect }) {
    const corpus = Verdict.defaultCorpus
    const unclassified = Verdict.ChangeKind.literals.filter(
      (kind) => !corpus.rules.some((rule) => rule.match.kind === kind),
    )
    yield* expect(unclassified).toEqual([])
  })

  it('Should_ClassifyAtLeastOneChangeWithEveryShippedRule_When_Judged', function* ({ expect }) {
    const corpus = Verdict.defaultCorpus
    const channels: ReadonlyArray<ChangeExtras> = [
      {},
      ...corpus.channelTypes.flatMap((type) =>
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
    const fired = new Set(changes.map((change) => Verdict.classify(corpus, change).rule_id))
    const dead = corpus.rules.map((rule) => rule.rule_id).filter((id) => !fired.has(id))
    yield* expect(dead).toEqual([])
  })
})
