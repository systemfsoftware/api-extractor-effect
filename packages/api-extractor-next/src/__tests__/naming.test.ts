import { describe } from '@systemfsoftware/vitest'
import { assignNames } from '../naming.js'

describe('assignNames on a small clash state', (it) => {
  it('Should_RenameClashingNames_When_TwoEntriesShareIdealName', function* ({ expect }) {
    const names = assignNames({
      entries: [
        { idealName: 'Thing', exportNames: ['First'] },
        { idealName: 'Thing', exportNames: ['Second'] },
        { idealName: 'Free', exportNames: ['Free'] },
      ],
      globalNames: [],
    })
    yield* expect(names).toEqual(['Thing_2', 'Thing_3', 'Free'])
  })
})
