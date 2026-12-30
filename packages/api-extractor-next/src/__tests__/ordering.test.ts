import { describe } from '@systemfsoftware/vitest'
import { sortByKey, sortKeyOf } from '../ordering.js'

describe('sort order', (it) => {
  it('Should_SortIgnoringLeadingUnderscore_When_OrderingEntries', function* ({ expect }) {
    yield* expect(sortKeyOf('_Alpha')).toBe('alpha*Alpha*_')
    yield* expect(sortKeyOf('alpha')).toBe('alpha*alpha')
    yield* expect(
      sortByKey([
        { id: 'b', sortKey: sortKeyOf('Beta') },
        { id: 'a', sortKey: sortKeyOf('_Alpha') },
        { id: 'c', sortKey: sortKeyOf('gamma') },
      ]).map((entry) => entry.id),
    ).toEqual(['a', 'b', 'c'])
  })
})
