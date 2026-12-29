import { Function, Order } from 'effect'
import type { OutputName } from './prepared.js'

type KnownDifference = {
  readonly package: string
  readonly output: OutputName
  readonly entries: ReadonlyArray<string>
  readonly cause: string
}

const KNOWN_DIFFERENCES: ReadonlyArray<KnownDifference> = []

export const knownEntriesFor: {
  (output: OutputName): (packageName: string) => ReadonlyArray<string>
  (packageName: string, output: OutputName): ReadonlyArray<string>
} = Function.dual(2, (packageName: string, output: OutputName): ReadonlyArray<string> =>
  KNOWN_DIFFERENCES.filter((difference) => difference.package === packageName && difference.output === output)
    .flatMap((difference) => difference.entries)
    .sort((left, right) => Order.String(left, right)),
)
