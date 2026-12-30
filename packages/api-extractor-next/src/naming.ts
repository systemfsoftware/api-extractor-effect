export type NameEntry = { readonly idealName: string; readonly exportNames: ReadonlyArray<string> }
export type AssignNamesRequest = { readonly entries: ReadonlyArray<NameEntry>; readonly globalNames: ReadonlyArray<string> }

const idealOf = (entry: NameEntry): string => {
  const first = entry.idealName.split('.')[0]
  return first === undefined ? entry.idealName : first
}
const candidateOf = (base: string, suffix: number): string => (suffix === 1 ? base : `${base}_${suffix}`)
const isTaken = (candidate: string, used: ReadonlySet<string>, globals: ReadonlySet<string>): boolean =>
  used.has(candidate) || globals.has(candidate)
const isBlocked = (candidate: string, used: ReadonlySet<string>, globals: ReadonlySet<string>): boolean =>
  candidate === 'default' || isTaken(candidate, used, globals)
const freeName = (base: string, suffix: number, used: ReadonlySet<string>, globals: ReadonlySet<string>): string => {
  const candidate = candidateOf(base, suffix)
  return isBlocked(candidate, used, globals) ? freeName(base, suffix + 1, used, globals) : candidate
}
const exportedAndNotGlobal = (entry: NameEntry, ideal: string, globals: ReadonlySet<string>): boolean =>
  entry.exportNames.includes(ideal) && !globals.has(ideal)
const isFreeIdeal = (entry: NameEntry, ideal: string, globals: ReadonlySet<string>): boolean =>
  exportedAndNotGlobal(entry, ideal, globals) && ideal !== 'default'
const chosenNameOf = (entry: NameEntry, ideal: string, used: ReadonlySet<string>, globals: ReadonlySet<string>): string =>
  isFreeIdeal(entry, ideal, globals) ? ideal : freeName(ideal, 1, used, globals)

export const assignNames = (request: AssignNamesRequest): ReadonlyArray<string> => {
  const used = new Set(request.entries.flatMap((entry) => [...entry.exportNames]))
  const globals = new Set(request.globalNames)
  return request.entries.reduce<ReadonlyArray<string>>((names, entry) => {
    const chosen = chosenNameOf(entry, idealOf(entry), used, globals)
    used.add(chosen)
    return [...names, chosen]
  }, [])
}
