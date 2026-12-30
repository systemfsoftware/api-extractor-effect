export type NameEntry = { readonly idealName: string; readonly exportNames: ReadonlyArray<string> }
export type AssignNamesRequest = { readonly entries: ReadonlyArray<NameEntry>; readonly globalNames: ReadonlyArray<string> }

const idealOf = (entry: NameEntry): string => {
  const first = entry.idealName.split('.')[0]
  return first === undefined ? entry.idealName : first
}
const candidateOf = (base: string, suffix: number): string => (suffix === 1 ? base : `${base}_${suffix}`)
const isBlocked = (candidate: string, used: ReadonlySet<string>): boolean =>
  candidate === 'default' || used.has(candidate)
const freeName = (base: string, suffix: number, used: ReadonlySet<string>): string => {
  const candidate = candidateOf(base, suffix)
  return isBlocked(candidate, used) ? freeName(base, suffix + 1, used) : candidate
}
const isFreeIdeal = (entry: NameEntry, ideal: string): boolean =>
  entry.exportNames.includes(ideal) && ideal !== 'default'
const chosenNameOf = (entry: NameEntry, ideal: string, used: ReadonlySet<string>): string =>
  isFreeIdeal(entry, ideal) ? ideal : freeName(ideal, 1, used)

export const assignNames = (request: AssignNamesRequest): ReadonlyArray<string> => {
  const used = new Set(request.entries.flatMap((entry) => [...entry.exportNames]))
  return request.entries.reduce<ReadonlyArray<string>>((names, entry) => {
    const chosen = chosenNameOf(entry, idealOf(entry), used)
    used.add(chosen)
    return [...names, chosen]
  }, [])
}
