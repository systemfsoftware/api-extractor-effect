import type { Amount } from './tokens.js'

/** @public */
export interface Rectangle {
  readonly width: Amount
  readonly height: Amount
}

/** @public */
export type Shape = {
  readonly kind: 'rectangle'
  readonly rectangle: Rectangle
}

/** @public */
export interface Draft {
  readonly outline: string
}

/** @public */
export const perimeterOf = (rectangle: Rectangle): Amount => ({
  cents: 2 * (rectangle.width.cents + rectangle.height.cents),
  currency: rectangle.width.currency,
})

/** @public */
export const firstOf = <S extends Shape>(shapes: ReadonlyArray<S>): S | undefined => shapes[0]

export const draftSummary = (draft: Draft): string => draft.outline
