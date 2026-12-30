// Mirrors the proved step in listing.bend and PROOF.bend.
const listedKept = (head: number, rest: ReadonlyArray<number>): ReadonlyArray<number> =>
  rest.includes(head) ? rest : [head, ...rest]

const listed = (values: ReadonlyArray<number>): ReadonlyArray<number> => {
  const [head, ...tail] = values
  return head === undefined ? [] : listedKept(head, listed(tail))
}

export const printedRanksOf = (reachableRanks: ReadonlyArray<number>): ReadonlyArray<number> =>
  listed(reachableRanks)
