// Mirrors the proved trimming step in trimming.bend and PROOF.bend.
// Nodes are indices 0..n-1; levels[i] is the node's release rank and mentions[i] the indices it names.
export const trimmedIndices = (request: {
  readonly levels: ReadonlyArray<number>
  readonly mentions: ReadonlyArray<ReadonlyArray<number>>
  readonly threshold: number
}): ReadonlyArray<number> => {
  const kept = new Set<number>()
  const queue: Array<number> = []
  request.levels.forEach((level, index) => {
    if (level >= request.threshold) {
      kept.add(index)
      queue.push(index)
    }
  })
  while (queue.length > 0) {
    const index = queue.shift()
    if (index === undefined) break
    for (const target of request.mentions[index] ?? []) {
      if (!kept.has(target)) {
        kept.add(target)
        queue.push(target)
      }
    }
  }
  return Array.from(kept).sort((left, right) => left - right)
}
