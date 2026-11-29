/** @public */
export type EntryKind = 'debit' | 'credit'

/** @public */
export interface Amount {
  readonly cents: number
  readonly currency: string
}

/** @public */
export type Token = {
  readonly name: string
  readonly kind: EntryKind
}

/** @public */
export const SEPARATOR: string = ':'

/** @public */
export const labelOf = (token: Token): string => `${token.name}${SEPARATOR}${token.kind}`

/** @deprecated use `labelOf` instead. @public */
export const describe = (token: Token): string => labelOf(token)
