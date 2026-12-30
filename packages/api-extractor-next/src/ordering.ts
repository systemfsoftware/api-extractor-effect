import { Order } from 'effect'

const keyOfCore = (identifier: string, suffix: string): string =>
  [identifier.toLowerCase(), '*', identifier, suffix].join('')
const prefixedKey = (identifier: string): string => keyOfCore(identifier.slice(1), '*_')
const nonEmptyKey = (identifier: string): string =>
  identifier.startsWith('_') ? prefixedKey(identifier) : keyOfCore(identifier, '')
export const sortKeyOf = (identifier: string): string => (identifier === '' ? '' : nonEmptyKey(identifier))
export const sortByKey = <T extends { readonly sortKey: string }>(entries: ReadonlyArray<T>): ReadonlyArray<T> =>
  [...entries].sort((left, right) => Order.String(left.sortKey, right.sortKey))
