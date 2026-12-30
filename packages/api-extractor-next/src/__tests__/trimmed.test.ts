import { describe } from '@systemfsoftware/vitest'
import { trimmedIndices } from '../trimming/trimmed.js'

describe('trimmedIndices', (it) => {
  it('Should_KeepAboveLevelAndMentionedNodesOnly_When_GraphHasCycles', function* ({ expect }) {
    const kept = trimmedIndices({
      levels: [3, 0, 1, 2, 0],
      mentions: [[2], [0], [1], [4], [3]],
      threshold: 3,
    })
    yield* expect(kept).toEqual([0, 1, 2])
  })

  it('Should_KeepEachNodeOnceInIndexOrder_When_SeedsShareMentions', function* ({ expect }) {
    const kept = trimmedIndices({
      levels: [2, 2, 0, 1, 0],
      mentions: [[4, 3, 4], [3], [0], [], [1]],
      threshold: 2,
    })
    yield* expect(kept).toEqual([0, 1, 3, 4])
  })

  it('Should_KeepEveryNode_When_UntrimmedThresholdIsBelowInternalLevels', function* ({ expect }) {
    const kept = trimmedIndices({
      levels: [0, 1, 2, 3],
      mentions: [[], [], [], []],
      threshold: -1,
    })
    yield* expect(kept).toEqual([0, 1, 2, 3])
  })

  it('Should_KeepNothing_When_NoNodeReachesTheThreshold', function* ({ expect }) {
    const kept = trimmedIndices({
      levels: [0, 1, 2],
      mentions: [[1], [2], [0]],
      threshold: 3,
    })
    yield* expect(kept).toEqual([])
  })
})
