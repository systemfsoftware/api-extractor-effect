import compiled from './listing.mjs'
import type { BendList } from './listing.mjs'

const toBend = (values: ReadonlyArray<number>): BendList<number> =>
  values.reduceRight<BendList<number>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

const fromBend = (list: BendList<number>): ReadonlyArray<number> => {
  const values: Array<number> = []
  let current: BendList<number> = list
  while (current.$ === 'Con') {
    values.push(current.head)
    current = current.tail
  }
  return values
}

export const printedRanksOf = (reachableRanks: ReadonlyArray<number>): ReadonlyArray<number> =>
  fromBend(compiled.listed(toBend(reachableRanks)))
