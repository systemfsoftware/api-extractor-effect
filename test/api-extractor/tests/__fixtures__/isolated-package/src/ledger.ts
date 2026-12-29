import type { Amount, Token } from './tokens.js'
import { labelOf } from './tokens.js'

/** @public */
export interface Entry {
  readonly token: Token
  readonly amount: Amount
}

/** @public */
export abstract class Ledger {
  readonly name: string

  constructor(name: string) {
    this.name = name
  }

  /** @public */
  labelOf(entry: Entry): string {
    return labelOf(entry.token)
  }

  /** @public */
  abstract priceOf(entry: Entry): Amount
}

/** @public */
export class ExactLedger extends Ledger {
  constructor() {
    super('exact')
  }

  priceOf(entry: Entry): Amount {
    return entry.amount
  }
}
