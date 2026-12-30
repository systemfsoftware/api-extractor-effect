export type NameEntry = {
  readonly idealName: string
  readonly exportNames: ReadonlyArray<string>
  readonly declared?: boolean
  readonly forbidden?: ReadonlyArray<string>
}
export type AssignNamesRequest = { readonly entries: ReadonlyArray<NameEntry>; readonly globalNames: ReadonlyArray<string> }

const idealOf = (entry: NameEntry): string => {
  const first = entry.idealName.split('.')[0]
  return first === undefined ? entry.idealName : first
}
const candidateOf = (base: string, suffix: number): string => (suffix === 1 ? base : `${base}_${suffix}`)
const isTaken = (
  candidate: string, used: ReadonlySet<string>, globals: ReadonlySet<string>, forbidden: ReadonlySet<string>,
): boolean => used.has(candidate) || globals.has(candidate) || forbidden.has(candidate)
const isBlocked = (
  candidate: string, used: ReadonlySet<string>, globals: ReadonlySet<string>, forbidden: ReadonlySet<string>,
): boolean => candidate === 'default' || isTaken(candidate, used, globals, forbidden)
const freeName = (
  base: string, suffix: number, used: ReadonlySet<string>, globals: ReadonlySet<string>, forbidden: ReadonlySet<string>,
): string => {
  const candidate = candidateOf(base, suffix)
  return isBlocked(candidate, used, globals, forbidden)
    ? freeName(base, suffix + 1, used, globals, forbidden)
    : candidate
}
const exportedAndNotGlobal = (entry: NameEntry, ideal: string, globals: ReadonlySet<string>): boolean =>
  entry.exportNames.includes(ideal) && !globals.has(ideal)
const isFreeIdeal = (
  entry: NameEntry, ideal: string, claimed: ReadonlySet<string>, globals: ReadonlySet<string>,
  forbidden: ReadonlySet<string>,
): boolean =>
  exportedAndNotGlobal(entry, ideal, globals) && ideal !== 'default' && !forbidden.has(ideal) &&
  !claimed.has(ideal)
const NO_GLOBALS: ReadonlySet<string> = new Set()
const globalsFor = (entry: NameEntry, globals: ReadonlySet<string>): ReadonlySet<string> =>
  entry.declared === false ? NO_GLOBALS : globals
const chosenNameOf = (input: {
  readonly entry: NameEntry
  readonly ideal: string
  readonly used: ReadonlySet<string>
  readonly claimed: ReadonlySet<string>
  readonly globals: ReadonlySet<string>
}): string => {
  const { entry, ideal, used, claimed, globals } = input
  const applicableGlobals = globalsFor(entry, globals)
  const forbidden = new Set(entry.forbidden ?? [])
  return isFreeIdeal(entry, ideal, claimed, applicableGlobals, forbidden)
    ? ideal
    : freeName(ideal, 1, used, applicableGlobals, forbidden)
}

export const assignNames = (request: AssignNamesRequest): ReadonlyArray<string> => {
  const used = new Set(request.entries.flatMap((entry) => [...entry.exportNames]))
  const globals = new Set(request.globalNames)
  const claimed = new Set<string>()
  return request.entries.reduce<ReadonlyArray<string>>((names, entry) => {
    const chosen = chosenNameOf({ entry, ideal: idealOf(entry), used, claimed, globals })
    used.add(chosen)
    claimed.add(chosen)
    return [...names, chosen]
  }, [])
}
