import { describe } from '@systemfsoftware/vitest'
import { sortByKey, sortKeyOf } from '../ordering.js'

describe('sort order', (it) => {
  it('Should_SortIgnoringLeadingUnderscore_When_OrderingEntries', function* ({ expect }) {
    const actual = {
      _Alpha: sortKeyOf('_Alpha'),
      alpha: sortKeyOf('alpha'),
      sortedIds: sortByKey([
        { id: 'b', sortKey: sortKeyOf('Beta') },
        { id: 'a', sortKey: sortKeyOf('_Alpha') },
        { id: 'c', sortKey: sortKeyOf('gamma') },
      ]).map((entry) => entry.id),
    }
    yield* expect(actual).toEqual({
      _Alpha: 'alpha*Alpha*_',
      alpha: 'alpha*alpha',
      sortedIds: ['a', 'b', 'c'],
    })
  })
})
