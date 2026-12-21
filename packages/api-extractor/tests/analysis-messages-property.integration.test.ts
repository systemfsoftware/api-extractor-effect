import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
import { declarations } from './__fixtures__/declarations.js'

const Feature = makeFeature({ it })

type Form = 'class' | 'construct-interface' | 'construct-const' | 'unique-symbol' | 'string-literal' | 'number-const'
type Use = 'heritage' | 'computed' | 'typeof' | 'parameter'

type Case = { readonly form: Form; readonly uses: ReadonlyArray<Use> }

const FORMS: ReadonlyArray<Form> = ['class', 'construct-interface', 'construct-const', 'unique-symbol', 'string-literal', 'number-const']
const USES: ReadonlyArray<Use> = ['heritage', 'computed', 'typeof', 'parameter']

const declarationOf = (form: Form): string =>
  ({
    class: 'declare class Helper {}',
    'construct-interface': 'declare interface Helper { new (): object }',
    'construct-const': 'declare const Helper: new () => object',
    'unique-symbol': 'declare const Helper: unique symbol',
    'string-literal': "declare const Helper: 'helper'",
    'number-const': 'declare const Helper: number',
  })[form]

const useOf = (use: Use): string =>
  ({
    heritage: 'export declare class User extends Helper {}',
    computed: 'export interface Keyed { [Helper]: string }',
    typeof: 'export declare type Query = typeof Helper',
    parameter: 'export declare function takes(value: Helper): void',
  })[use]

const moduleOf = (record: Case): string => [declarationOf(record.form), ...record.uses.map(useOf)].join('\n')

const subsetsOf = (values: ReadonlyArray<Use>): ReadonlyArray<ReadonlyArray<Use>> =>
  Array.from({ length: 2 ** values.length - 1 }, (_, offset) =>
    values.filter((_, index) => ((offset + 1) & (2 ** index)) !== 0),
  )

const CASES: ReadonlyArray<Case> = FORMS.flatMap((form) => subsetsOf(USES).map((uses) => ({ form, uses })))

const CONSTRUCTABLE_FORMS: ReadonlyArray<Form> = ['construct-interface', 'construct-const']
const KEY_FORMS: ReadonlyArray<Form> = ['unique-symbol', 'string-literal']

const oracleExempt = (record: Case): boolean => {
  const heritageOnly = record.uses.every((use) => use === 'heritage')
  const keyOnly = record.uses.every((use) => use === 'computed')
  return CONSTRUCTABLE_FORMS.includes(record.form) && heritageOnly ? true : KEY_FORMS.includes(record.form) && keyOnly
}

const forgottenOf = (messages: ReadonlyArray<FrontEnd.AnalysisMessage>): ReadonlyArray<string> =>
  messages.filter((message) => message.messageId === 'ae-forgotten-export').map((message) => message.symbol)

const analysedOf = (record: Case) =>
  FrontEnd.resolveMessagesWith({ apiReport: true })(declarations([['index.d.ts', moduleOf(record)]])).pipe(
    Effect.map((messages) => ({ record, exempt: oracleExempt(record), reported: forgottenOf(messages) })),
  )

Feature('Exemption of a declaration used only through the exempt reference kinds')
  .withLayer(FrontEnd.declarationParserLayer)
  .live('the checker probe runs against the real TypeScript program')
  .body(({ scenario }) => {
    scenario(
      'every generated module reports a forgotten export exactly when the oracle says it is not exempt',
      Gherkin.Do.pipe(
        Given('the generated matrix of declared forms and recorded reference positions')('cases', () => Effect.succeed(CASES)),
        When('each module is analysed')('analysed', (scope) => Effect.forEach(scope.cases, analysedOf, { concurrency: 1 })),
        Then('the reported forgotten export matches the oracle for every case')((scope, expect) =>
          expect(
            scope.analysed
              .filter((entry) => (entry.reported.length === 0) !== entry.exempt)
              .map((entry) => ({ form: entry.record.form, uses: entry.record.uses, exempt: entry.exempt, reported: entry.reported })),
          ).toEqual([])),
      ),
    )
  })
