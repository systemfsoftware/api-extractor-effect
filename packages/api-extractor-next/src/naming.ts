/// <reference types="vitest/importMeta" />
import { describe } from '@systemfsoftware/vitest'
import { AssignNamesRequestSchema } from './naming.schema.js'

export type NameEntry = {
  readonly idealName: string
  readonly exportNames: ReadonlyArray<string>
}

export type AssignNamesRequest = {
  readonly entries: ReadonlyArray<NameEntry>
  readonly globalNames: ReadonlyArray<string>
}

const firstPartOf = (idealName: string): string => {
  const part = idealName.split('.')[0]
  return part === undefined ? idealName : part
}

const idealOf = (entry: NameEntry): string =>
  entry.idealName.includes('.') ? firstPartOf(entry.idealName) : entry.idealName

const candidateOf = (base: string, suffix: number): string => (suffix === 1 ? base : `${base}_${suffix}`)

const isBlocked = (candidate: string, used: ReadonlySet<string>, globalNames: ReadonlySet<string>): boolean =>
  [candidate === 'default', used.has(candidate), globalNames.has(candidate)].some(Boolean)

const freeName = (
  base: string,
  suffix: number,
  used: ReadonlySet<string>,
  globalNames: ReadonlySet<string>,
): string => {
  const candidate = candidateOf(base, suffix)
  return isBlocked(candidate, used, globalNames) ? freeName(base, suffix + 1, used, globalNames) : candidate
}

const isFreeIdeal = (entry: NameEntry, ideal: string, globalNames: ReadonlySet<string>): boolean =>
  [entry.exportNames.includes(ideal), !globalNames.has(ideal), ideal !== 'default'].every(Boolean)

const chosenNameOf = (
  entry: NameEntry,
  ideal: string,
  used: ReadonlySet<string>,
  globalNames: ReadonlySet<string>,
): string => (isFreeIdeal(entry, ideal, globalNames) ? ideal : freeName(ideal, 1, used, globalNames))

type AssignmentState = {
  readonly names: ReadonlyArray<string>
}

const appendAssignment = (
  state: AssignmentState,
  entry: NameEntry,
  used: Set<string>,
  globalNames: ReadonlySet<string>,
): AssignmentState => {
  const ideal = idealOf(entry)
  const chosen = chosenNameOf(entry, ideal, used, globalNames)
  used.add(chosen)
  return { names: [...state.names, chosen] }
}

export const assignNames = (request: AssignNamesRequest): ReadonlyArray<string> => {
  const used = new Set(request.entries.flatMap((entry) => [...entry.exportNames]))
  const globalNames = new Set(request.globalNames)
  return request.entries.reduce<AssignmentState>(
    (state, entry) => appendAssignment(state, entry, used, globalNames),
    { names: [] },
  ).names
}

if (import.meta.vitest !== undefined) {
  describe('assignNames laws', (it) => {
    it.prop(
      '∀c_AssignNamesRequest_≡NamesDistinctAndFreeIdealsStay',
      { of: [AssignNamesRequestSchema], subject: assignNames },
      (assign, [request]: readonly [AssignNamesRequest]): boolean => {
        const names = assign(request)
        const distinct = new Set(names).size === names.length
        const avoidsGlobals = names.every((name) => !request.globalNames.includes(name))
        const freeIdealsStay = request.entries.every((entry, index) => {
          const first = entry.idealName.split('.')[0]
          const ideal = first === undefined ? entry.idealName : first
          const otherExport = request.entries.some((other, otherIndex) =>
            [otherIndex !== index, other.exportNames.includes(ideal)].every(Boolean),
          )
          const clashingIdeal = request.entries.some((other, otherIndex) => {
            const otherFirst = other.idealName.split('.')[0]
            const otherIdeal = otherFirst === undefined ? other.idealName : otherFirst
            return [otherIndex !== index, otherIdeal === ideal].every(Boolean)
          })
          const free = [ideal !== 'default', !request.globalNames.includes(ideal), !otherExport, !clashingIdeal].every(
            Boolean,
          )
          return [!free, names[index] === ideal].some(Boolean)
        })
        return [distinct, avoidsGlobals, freeIdealsStay].every(Boolean)
      },
    )
  })
}
