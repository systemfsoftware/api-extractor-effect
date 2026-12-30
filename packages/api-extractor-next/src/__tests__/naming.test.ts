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
    yield* expect(names).toEqual(['Thing', 'Thing_2', 'Free'])
  })

  it('Should_KeepCandidatesForEmptyBase_When_ExportsAndForbiddenBlockEarlySuffixes', function* ({ expect }) {
    const names = assignNames({
      entries: [{ idealName: '', exportNames: ['_2', '_3'], forbidden: [''] }],
      globalNames: [],
    })
    yield* expect(names).toEqual(['_4'])
  })
})
