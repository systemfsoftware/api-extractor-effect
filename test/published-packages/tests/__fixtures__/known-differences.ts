import { Order } from 'effect'
import type { OutputName } from './prepared.js'

export type KnownDifference = {
  readonly package: string
  readonly output: OutputName
  readonly entries: ReadonlyArray<string>
  readonly cause: string
}

export const KNOWN_DIFFERENCES: ReadonlyArray<KnownDifference> = []

export const knownEntriesFor = (packageName: string, output: OutputName): ReadonlyArray<string> =>
  KNOWN_DIFFERENCES.filter((difference) => difference.package === packageName && difference.output === output)
    .flatMap((difference) => difference.entries)
    .sort((left, right) => Order.String(left, right))
