import namingCore from '@systemfsoftware/api-extractor-next-naming-core'
import type {
  AssignNamesRequest as CoreAssignNamesRequest,
  List,
  NameEntry as CoreNameEntry,
} from '@systemfsoftware/api-extractor-next-naming-core'

export type NameEntry = {
  readonly idealName: string
  readonly exportNames: ReadonlyArray<string>
  readonly declared?: boolean
  readonly forbidden?: ReadonlyArray<string>
}
export type AssignNamesRequest = {
  readonly entries: ReadonlyArray<NameEntry>
  readonly globalNames: ReadonlyArray<string>
}

const DEFAULT_NAME = 'default'
const SUFFIXED_NAME = /^[1-9]\d*$/

const listOf = <T>(items: ReadonlyArray<T>): List<T> =>
  items.reduceRight<List<T>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

const itemsOf = <T>(list: List<T>): T[] => {
  const items: T[] = []
  let cursor = list
  while (cursor.$ === 'Con') {
    items.push(cursor.head)
    cursor = cursor.tail
  }
  return items
}

const idealOf = (entry: NameEntry): string => {
  const first = entry.idealName.split('.')[0]
  return first === undefined ? entry.idealName : first
}

const candidateNameOf = (base: string, suffix: number): string => (suffix === 1 ? base : `${base}_${suffix}`)

const textOfToken = (texts: ReadonlyMap<number, string>, token: number): string => {
  if (token === 0) {
    throw new Error('api-extractor-next invariant: naming core returned the zero name token')
  }
  const text = texts.get(token)
  if (text === undefined) {
    throw new Error(`api-extractor-next invariant: naming core returned unknown name token ${token}`)
  }
  return text
}

// How many suffixed candidate names of the base already appear in the request: base_2, base_3, ...
const suffixCollisionsOf = (names: ReadonlySet<string>, bases: ReadonlySet<string>): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>()
  for (const name of names) {
    const cut = name.lastIndexOf('_')
    if (cut < 0) continue
    const base = name.slice(0, cut)
    if (!bases.has(base)) continue
    const suffix = name.slice(cut + 1)
    if (!SUFFIXED_NAME.test(suffix) || suffix === '1') continue
    counts.set(base, (counts.get(base) ?? 0) + 1)
  }
  return counts
}

// A candidate can be blocked by the request's names (default, exports, forbidden or global names,
// which are all in inputNames) or by an earlier entry choosing it. At most suffixCollisions suffixed
// names (base_2, base_3, ...) are in inputNames, the base candidate itself can be blocked, and at most
// sharedBaseEntries - 1 earlier entries share the base and can each take one candidate. That is at
// most suffixCollisions + sharedBaseEntries blocked candidates; two spares leave at least two free.
const candidateCountOf = (suffixCollisions: number, sharedBaseEntries: number): number =>
  suffixCollisions + sharedBaseEntries + 2

export const assignNames = (request: AssignNamesRequest): ReadonlyArray<string> => {
  const bases = request.entries.map(idealOf)
  const basesSet = new Set(bases)
  const baseCounts = new Map<string, number>()
  for (const base of bases) baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1)
  const inputNames = new Set<string>([DEFAULT_NAME, ...bases])
  for (const entry of request.entries) {
    for (const name of entry.exportNames) inputNames.add(name)
    for (const name of entry.forbidden ?? []) inputNames.add(name)
  }
  for (const name of request.globalNames) inputNames.add(name)
  const collisions = suffixCollisionsOf(inputNames, basesSet)
  const tokens = new Map<string, number>()
  const texts = new Map<number, string>()
  const tokenOf = (text: string): number => {
    const known = tokens.get(text)
    if (known !== undefined) return known
    const token = tokens.size + 1
    tokens.set(text, token)
    texts.set(token, text)
    return token
  }
  const defaultToken = tokenOf(DEFAULT_NAME)
  for (const name of inputNames) tokenOf(name)
  const coreEntries = request.entries.map((entry, index) => {
    const base = bases[index] ?? entry.idealName
    const forbidden = entry.forbidden ?? []
    const count = candidateCountOf(collisions.get(base) ?? 0, baseCounts.get(base) ?? 1)
    const candidates: number[] = []
    for (let suffix = 1; suffix <= count; suffix++) candidates.push(tokenOf(candidateNameOf(base, suffix)))
    return {
      $: 'NameEntry',
      ideal: tokenOf(base),
      exports: listOf(entry.exportNames.map(tokenOf)),
      declared: entry.declared !== false,
      forbidden: listOf(forbidden.map(tokenOf)),
      candidates: listOf(candidates),
    } satisfies CoreNameEntry
  })
  const coreRequest: CoreAssignNamesRequest = {
    $: 'AssignNamesRequest',
    entries: listOf(coreEntries),
    globals: listOf(request.globalNames.map(tokenOf)),
    default_token: defaultToken,
  }
  return itemsOf(namingCore.assign_names(coreRequest)).map((token) => textOfToken(texts, token))
}
