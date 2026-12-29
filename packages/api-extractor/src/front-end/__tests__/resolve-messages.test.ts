import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
import { describe, it } from '@systemfsoftware/vitest'
import { declarations } from '../../__tests__/declarations.js'

type Form = 'class' | 'construct-interface' | 'construct-const' | 'unique-symbol' | 'string-literal' | 'number-const'
type Use = 'heritage' | 'computed' | 'typeof' | 'parameter'

type Case = { readonly form: Form; readonly uses: ReadonlyArray<Use>; readonly empty: boolean }

const declarationOf: Readonly<Record<Form, string>> = {
  class: 'declare class Helper {}',
  'construct-interface': 'declare interface Helper { new (): object }',
  'construct-const': 'declare const Helper: new () => object',
  'unique-symbol': 'declare const Helper: unique symbol',
  'string-literal': "declare const Helper: 'helper'",
  'number-const': 'declare const Helper: number',
}

const useOf: Readonly<Record<Use, string>> = {
  heritage: 'export declare class User extends Helper {}',
  computed: 'export interface Keyed { [Helper]: string }',
  typeof: 'export declare type Query = typeof Helper',
  parameter: 'export declare function takes(value: Helper): void',
}

const moduleOf = (row: Case): string => [declarationOf[row.form], ...row.uses.map((use) => useOf[use])].join('\n')

const CASES: ReadonlyArray<Case> = [
  { form: 'class', uses: ['heritage'], empty: false },
  { form: 'class', uses: ['computed'], empty: false },
  { form: 'class', uses: ['heritage', 'computed'], empty: false },
  { form: 'class', uses: ['typeof'], empty: false },
  { form: 'class', uses: ['heritage', 'typeof'], empty: false },
  { form: 'class', uses: ['computed', 'typeof'], empty: false },
  { form: 'class', uses: ['heritage', 'computed', 'typeof'], empty: false },
  { form: 'class', uses: ['parameter'], empty: false },
  { form: 'class', uses: ['heritage', 'parameter'], empty: false },
  { form: 'class', uses: ['computed', 'parameter'], empty: false },
  { form: 'class', uses: ['heritage', 'computed', 'parameter'], empty: false },
  { form: 'class', uses: ['typeof', 'parameter'], empty: false },
  { form: 'class', uses: ['heritage', 'typeof', 'parameter'], empty: false },
  { form: 'class', uses: ['computed', 'typeof', 'parameter'], empty: false },
  { form: 'class', uses: ['heritage', 'computed', 'typeof', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['heritage'], empty: true },
  { form: 'construct-interface', uses: ['computed'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'computed'], empty: false },
  { form: 'construct-interface', uses: ['typeof'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'typeof'], empty: false },
  { form: 'construct-interface', uses: ['computed', 'typeof'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'computed', 'typeof'], empty: false },
  { form: 'construct-interface', uses: ['parameter'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['computed', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'computed', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['typeof', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'typeof', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['computed', 'typeof', 'parameter'], empty: false },
  { form: 'construct-interface', uses: ['heritage', 'computed', 'typeof', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['heritage'], empty: true },
  { form: 'construct-const', uses: ['computed'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'computed'], empty: false },
  { form: 'construct-const', uses: ['typeof'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'typeof'], empty: false },
  { form: 'construct-const', uses: ['computed', 'typeof'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'computed', 'typeof'], empty: false },
  { form: 'construct-const', uses: ['parameter'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['computed', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'computed', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['typeof', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'typeof', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['computed', 'typeof', 'parameter'], empty: false },
  { form: 'construct-const', uses: ['heritage', 'computed', 'typeof', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['heritage'], empty: false },
  { form: 'unique-symbol', uses: ['computed'], empty: true },
  { form: 'unique-symbol', uses: ['heritage', 'computed'], empty: false },
  { form: 'unique-symbol', uses: ['typeof'], empty: false },
  { form: 'unique-symbol', uses: ['heritage', 'typeof'], empty: false },
  { form: 'unique-symbol', uses: ['computed', 'typeof'], empty: false },
  { form: 'unique-symbol', uses: ['heritage', 'computed', 'typeof'], empty: false },
  { form: 'unique-symbol', uses: ['parameter'], empty: false },
  { form: 'unique-symbol', uses: ['heritage', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['computed', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['heritage', 'computed', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['typeof', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['heritage', 'typeof', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['computed', 'typeof', 'parameter'], empty: false },
  { form: 'unique-symbol', uses: ['heritage', 'computed', 'typeof', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['heritage'], empty: false },
  { form: 'string-literal', uses: ['computed'], empty: true },
  { form: 'string-literal', uses: ['heritage', 'computed'], empty: false },
  { form: 'string-literal', uses: ['typeof'], empty: false },
  { form: 'string-literal', uses: ['heritage', 'typeof'], empty: false },
  { form: 'string-literal', uses: ['computed', 'typeof'], empty: false },
  { form: 'string-literal', uses: ['heritage', 'computed', 'typeof'], empty: false },
  { form: 'string-literal', uses: ['parameter'], empty: false },
  { form: 'string-literal', uses: ['heritage', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['computed', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['heritage', 'computed', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['typeof', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['heritage', 'typeof', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['computed', 'typeof', 'parameter'], empty: false },
  { form: 'string-literal', uses: ['heritage', 'computed', 'typeof', 'parameter'], empty: false },
  { form: 'number-const', uses: ['heritage'], empty: false },
  { form: 'number-const', uses: ['computed'], empty: false },
  { form: 'number-const', uses: ['heritage', 'computed'], empty: false },
  { form: 'number-const', uses: ['typeof'], empty: false },
  { form: 'number-const', uses: ['heritage', 'typeof'], empty: false },
  { form: 'number-const', uses: ['computed', 'typeof'], empty: false },
  { form: 'number-const', uses: ['heritage', 'computed', 'typeof'], empty: false },
  { form: 'number-const', uses: ['parameter'], empty: false },
  { form: 'number-const', uses: ['heritage', 'parameter'], empty: false },
  { form: 'number-const', uses: ['computed', 'parameter'], empty: false },
  { form: 'number-const', uses: ['heritage', 'computed', 'parameter'], empty: false },
  { form: 'number-const', uses: ['typeof', 'parameter'], empty: false },
  { form: 'number-const', uses: ['heritage', 'typeof', 'parameter'], empty: false },
  { form: 'number-const', uses: ['computed', 'typeof', 'parameter'], empty: false },
  { form: 'number-const', uses: ['heritage', 'computed', 'typeof', 'parameter'], empty: false },
]

describe('Resolved analysis messages around forgotten-export exemptions', () => {
  it.each(CASES)('$form with $uses reports forgotten exports as $empty', function* (row, { expect }) {
    const messages = yield* FrontEnd.resolveMessagesWith({ apiReport: true })(declarations([['index.d.ts', moduleOf(row)]])).pipe(
      Effect.provide(FrontEnd.declarationParserLayer),
    )
    const reported = messages.filter((message) => message.messageId === 'ae-forgotten-export')
    yield* expect(reported.length).toSatisfy(
      (length) => (length === 0) === row.empty,
      'the forgotten-export report matches the row expectation',
    )
  })
})
