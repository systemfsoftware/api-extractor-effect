// Nodes are indices 0..n-1; levels[i] is the node's release rank, mentions[i] the indices it names when written at or
// above the threshold, and keptBelowMentions[i] the indices it names when kept below the threshold in full.
export const trimmedIndices = (request: {
  readonly levels: ReadonlyArray<number>
  readonly mentions: ReadonlyArray<ReadonlyArray<number>>
  readonly keptBelowMentions?: ReadonlyArray<ReadonlyArray<number>>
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
    const below = (request.levels[index] ?? 0) < request.threshold
    const mentions = (below ? request.keptBelowMentions?.[index] : undefined) ?? request.mentions[index] ?? []
    for (const target of mentions) {
      if (!kept.has(target)) {
        kept.add(target)
        queue.push(target)
      }
    }
  }
  return Array.from(kept).sort((left, right) => left - right)
}
