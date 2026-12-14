import { Option } from 'effect'

const ORDER_BY_LESS: Readonly<Record<string, number>> = { true: -1, false: 1 }

const orderOf = (less: boolean): number => Option.getOrElse(Option.fromNullishOr(ORDER_BY_LESS[String(less)]), () => 0)

export const sortKeyIgnoringUnderscore = (name: string): string =>
  name.startsWith('_') ? `${name.slice(1).toLowerCase()}*${name.slice(1)}*_` : `${name.toLowerCase()}*${name}`

const compareIgnoringUnderscore = (left: string, right: string): number =>
  left === right ? 0 : orderOf(sortKeyIgnoringUnderscore(left) < sortKeyIgnoringUnderscore(right))

export const sortByKey = <A>(keyOf: (item: A) => string) => (items: ReadonlyArray<A>): ReadonlyArray<A> =>
  [...items].sort((left, right) => compareIgnoringUnderscore(keyOf(left), keyOf(right)))

export const sortByName = <A extends { readonly name: string }>(items: ReadonlyArray<A>): ReadonlyArray<A> => sortByKey<A>((item) => item.name)(items)
