import { Order } from 'effect'

const keyOfCore = (identifier: string, suffix: string): string =>
  [identifier.toLowerCase(), '*', identifier, suffix].join('')

const withoutLeadingUnderscore = (identifier: string): string => identifier.slice(1)

const prefixedKey = (identifier: string): string => keyOfCore(withoutLeadingUnderscore(identifier), '*_')

const plainKey = (identifier: string): string => keyOfCore(identifier, '')

const nonEmptyKey = (identifier: string): string =>
  identifier.startsWith('_') ? prefixedKey(identifier) : plainKey(identifier)

export const sortKeyOf = (identifier: string): string => (identifier === '' ? '' : nonEmptyKey(identifier))

export const sortByKey = <T extends { readonly sortKey: string }>(entries: ReadonlyArray<T>): ReadonlyArray<T> =>
  [...entries].sort((left, right) => Order.String(left.sortKey, right.sortKey))
