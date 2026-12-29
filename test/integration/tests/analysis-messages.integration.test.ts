import { NodeServices } from '@effect/platform-node'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer, Path } from 'effect'
import { COUNT_ONLY_MESSAGE_IDS, declarationsOf, upstreamPairs } from './__fixtures__/upstream-messages.js'

const Feature = makeFeature({ it })

const emitters = Layer.mergeAll(FrontEnd.isolatedEmitterLayer, FrontEnd.compilerEmitterLayer).pipe(
  Layer.provideMerge(FrontEnd.operatingSystemFiles),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, FrontEnd.declarationParserLayer)),
)

const fixtureRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('../../../test/api-extractor/tests/__fixtures__/isolated-package', import.meta.url)), (root) => path.resolve(root)))

type Row = readonly [string, string, string, string]

const rowKey = (row: Row): string => row.join('\u0000')

const oracleRows = (rows: ReadonlyArray<Row>): ReadonlyArray<Row> =>
  rows
    .filter((row, index) => COUNT_ONLY_MESSAGE_IDS.includes(row[0]) || rows.findIndex((candidate) => rowKey(candidate) === rowKey(row)) === index)
    .sort((left, right) => (rowKey(left) < rowKey(right) ? -1 : 1))

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

const entryFileOf = (declarations: FrontEnd.Declarations, exportPath: string): string => {
  const entry = declarations.entryPoints.find((candidate) => candidate.exportPath === exportPath)
  return entry === undefined ? '' : baseName(entry.declarationFile)
}

const entryPointOf = (declarations: FrontEnd.Declarations, message: FrontEnd.AnalysisMessage): string =>
  message.messageId === 'ae-forgotten-export' ? entryFileOf(declarations, message.entryPoint) : ''

const asRows = (declarations: FrontEnd.Declarations, messages: ReadonlyArray<FrontEnd.AnalysisMessage>): ReadonlyArray<Row> =>
  messages.map((message) => [
    message.messageId,
    COUNT_ONLY_MESSAGE_IDS.includes(message.messageId) ? '' : message.symbol,
    entryPointOf(declarations, message),
    FrontEnd.messageTextOf(message),
  ] as const)

const bothSides = (declarations: FrontEnd.Declarations, apiReport = false, dtsRollup = true) =>
  Effect.gen(function* () {
    const messages = yield* FrontEnd.resolveMessagesWith({ apiReport, dtsRollup })(declarations)
    const upstream = yield* upstreamPairs({ declarations, apiReport, dtsRollup })
    return { declarations, messages, upstream }
  })

const forgottenAt = (messages: ReadonlyArray<FrontEnd.AnalysisMessage>): ReadonlyArray<FrontEnd.AnalysisMessage> =>
  messages.filter((message) => message.messageId === 'ae-forgotten-export')

const entry = (lines: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> => [['index.d.ts', lines.join('\n')]]

const QUALIFIED_IMPORT_DECLARATIONS = declarationsOf({
  entry: 'index.d.ts',
  files: [
    ['Bar.d.ts', 'export declare enum Bar { A = "A" }\n'],
    ['index.d.ts', 'export { Bar } from "./Bar.js"\nexport declare const value: import("./Bar.js").Bar.A\n'],
  ],
})

const EXTRACTOR_MESSAGE_CASES = [
  {
    name: 'a doc comment carrying two release tags draws ae-extra-release-tag',
    expectedMessageId: 'ae-extra-release-tag',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** @public @beta */', 'export declare const x: number']) }),
  },
  {
    name: 'two declarations of one symbol with different release tags draw ae-different-release-tags',
    expectedMessageId: 'ae-different-release-tags',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: entry(['/** @public */', 'export interface Twice { a: string }', '/** @beta */', 'export interface Twice { b: string }']),
    }),
  },
  {
    name: 'a public signature referencing an internal type draws ae-incompatible-release-tags',
    expectedMessageId: 'ae-incompatible-release-tags',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: entry([
        '/** @internal */',
        'export interface _Hidden { x: string }',
        '/** @public */',
        'export declare function uses(): _Hidden',
      ]),
    }),
  },
  {
    name: 'public and internal declarations of one symbol draw ae-internal-mixed-release-tag',
    expectedMessageId: 'ae-internal-mixed-release-tag',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: entry(['/** @public */', 'export interface Mixed { a: string }', '/** @internal */', 'export interface Mixed { b: number }']),
    }),
  },
  {
    name: 'a package documentation comment after the first one draws ae-misplaced-package-tag',
    expectedMessageId: 'ae-misplaced-package-tag',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: entry(['/** A value. */', 'export declare const a: number', '/** @packageDocumentation */', 'export declare const b: number']),
    }),
  },
  {
    name: '@preapproved on a class without @internal draws ae-preapproved-bad-release-tag',
    expectedMessageId: 'ae-preapproved-bad-release-tag',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** @preapproved @public */', 'export declare class Big {}']) }),
  },
  {
    name: '@preapproved on a function draws ae-preapproved-unsupported-type',
    expectedMessageId: 'ae-preapproved-unsupported-type',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** @preapproved @internal */', 'export declare function small(): void']) }),
  },
  {
    name: '@inheritDoc with no reference draws ae-unresolved-inheritdoc-base',
    expectedMessageId: 'ae-unresolved-inheritdoc-base',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** {@inheritDoc} */', 'export declare const inherited: number']) }),
  },
  {
    name: '@inheritDoc naming an unknown declaration draws ae-unresolved-inheritdoc-reference',
    expectedMessageId: 'ae-unresolved-inheritdoc-reference',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** {@inheritDoc Missing} */', 'export declare const inherited: number']) }),
  },
  {
    name: '@inheritDoc naming the declaration itself draws ae-cyclic-inherit-doc',
    expectedMessageId: 'ae-cyclic-inherit-doc',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** {@inheritDoc Looped} */', 'export declare const Looped: number']) }),
  },
  {
    name: 'a link to an unknown declaration draws ae-unresolved-link',
    expectedMessageId: 'ae-unresolved-link',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['/** See {@link Nowhere} for details. */', 'export declare const linked: number']) }),
  },
  {
    name: 'a setter carrying the doc comment draws ae-setter-with-docs',
    expectedMessageId: 'ae-setter-with-docs',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: entry(['/** @public */', 'export declare class Pair {', '  get value(): number', '  /** Sets it. */', '  set value(input: number)', '}']),
    }),
  },
  {
    name: 'a setter without a getter draws ae-missing-getter',
    expectedMessageId: 'ae-missing-getter',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: entry(['/** @public */', 'export declare class Lone {', '  set value(input: number)', '}']),
    }),
  },
  {
    name: 'an inline import path naming a qualified member draws ae-unresolved-import-path',
    expectedMessageId: 'ae-unresolved-import-path',
    declarations: QUALIFIED_IMPORT_DECLARATIONS,
  },
  {
    name: 'an input that is not a declaration file draws ae-wrong-input-file-type',
    expectedMessageId: 'ae-wrong-input-file-type',
    declarations: declarationsOf({
      entry: 'index.d.ts',
      files: [
        ['other.ts', 'export declare const other: number\n'],
        ['index.d.ts', 'import "./other.ts";\nexport declare const value: number\n'],
      ],
    }),
  },
  {
    name: 'an export with no doc comment draws ae-undocumented when the report is enabled',
    expectedMessageId: 'ae-undocumented',
    declarations: declarationsOf({ entry: 'index.d.ts', files: entry(['export declare const plain: number']) }),
    apiReport: true,
  },
] as const satisfies ReadonlyArray<{
  readonly name: string
  readonly expectedMessageId: string
  readonly declarations: FrontEnd.Declarations
  readonly apiReport?: boolean
}>

const REVIEW = 'the package is checked for release-note problems'

Feature('Release-note warnings for a package')
  .withLayer(emitters)
  .live('it reads the package from disk and compares with the reference extractor over declarations written to a temporary directory')
  .body(({ scenario }) => {
    scenario(
      'A function returning a type the entry does not export is noted as a forgotten export',
      Gherkin.Do.pipe(
        Given('a package whose exported function returns a type the entry does not export')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { Schema } from 'effect'",
                    "import type { Widget } from './widget.ts'",
                    'export declare function makeWidget(input: Schema.Json): Widget',
                    '',
                  ].join('\n'),
                ],
                ['widget.d.ts', 'export interface Widget { readonly name: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the function is reported as hiding Widget and the imported effect type draws no note')((scope, expect) =>
          expect({ pairs: asRows(scope.both.declarations, scope.both.messages), forgotten: forgottenAt(scope.both.messages) }).toEqual({
            pairs: oracleRows(scope.both.upstream),
            forgotten: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'makeWidget',
                symbol: 'Widget',
                text: 'The symbol "Widget" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 3,
                column: 1,
              },
            ],
          })),
      ),
    )

    scenario(
      'An exported value with no release tag is noted as untagged',
      Gherkin.Do.pipe(
        Given('a package exporting a value with no release tag')('declarations', () =>
          Effect.sync(() => declarationsOf({ entry: 'index.d.ts', files: entry(['export declare const value: string']) }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the value is reported as untagged')((scope, expect) => expect(asRows(scope.both.declarations, scope.both.messages)).toEqual(oracleRows(scope.both.upstream))),
      ),
    )

    scenario(
      'An internal value whose name lacks an underscore is noted',
      Gherkin.Do.pipe(
        Given('a package exporting an internal value whose name lacks an underscore')('declarations', () =>
          Effect.sync(() => declarationsOf({ entry: 'index.d.ts', files: entry(['/** @internal */', 'export declare const secret: string']) }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the value is reported as internal without an underscore')((scope, expect) => expect(asRows(scope.both.declarations, scope.both.messages)).toEqual(oracleRows(scope.both.upstream))),
      ),
    )

    scenario(
      'A release tag written inside a code sample or a code span is not a release tag',
      Gherkin.Do.pipe(
        Given('a package whose doc comments name a release tag only inside a fenced code block and inside an inline code span')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: entry([
                '/**',
                ' * Summary.',
                ' * @example',
                ' * ```ts',
                ' * // @internal',
                ' * ```',
                ' */',
                'export declare function g(): void',
                '/** Not `@beta` at all. */',
                'export declare function h(): void',
              ]),
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the two functions are reported as untagged')((scope, expect) =>
          expect({ derived: asRows(scope.both.declarations, scope.both.messages), upstream: oracleRows(scope.both.upstream) }).toEqual({
            derived: [
              ['ae-missing-release-tag', 'g', '', '"g" is part of the package\'s API, but it is missing a release tag (@alpha, @beta, @public, or @internal)'],
              ['ae-missing-release-tag', 'h', '', '"h" is part of the package\'s API, but it is missing a release tag (@alpha, @beta, @public, or @internal)'],
            ],
            upstream: [
              ['ae-missing-release-tag', 'g', '', '"g" is part of the package\'s API, but it is missing a release tag (@alpha, @beta, @public, or @internal)'],
              ['ae-missing-release-tag', 'h', '', '"h" is part of the package\'s API, but it is missing a release tag (@alpha, @beta, @public, or @internal)'],
            ],
          })),
      ),
    )

    scenario(
      "A release tag belongs to its own declaration, not to the one after it",
      Gherkin.Do.pipe(
        Given('a package where a tagged value and an interface member\'s doc comment precede untagged values')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: entry([
                '/** @internal */',
                'export declare const _hidden: string',
                'export declare const shown: string',
                'export interface I {',
                '  /** @beta */',
                '  readonly x: string',
                '}',
                'export declare const after: string',
              ]),
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the untagged values are reported and the tagged ones are not')((scope, expect) =>
          expect({
            notes: asRows(scope.both.declarations, scope.both.messages),
            shownUntaggedUpstream: oracleRows(scope.both.upstream).some(([id, symbol]) => id === 'ae-missing-release-tag' && symbol === 'shown'),
          }).toEqual({ notes: oracleRows(scope.both.upstream), shownUntaggedUpstream: true })),
      ),
    )

    scenario(
      'A public function using a beta type is noted as incompatible',
      Gherkin.Do.pipe(
        Given('a package whose public function uses a beta type')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: entry(['/** @beta */', 'export interface B { readonly x: string }', '/** @public */', 'export declare function f(): B']),
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the function is reported as incompatible with the beta type')((scope, expect) => expect(asRows(scope.both.declarations, scope.both.messages)).toEqual(oracleRows(scope.both.upstream))),
      ),
    )

    scenario(
      'A class merged with an internal namespace is noted as mixed',
      Gherkin.Do.pipe(
        Given('a package with a public class merged with an internal namespace')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: entry(['/** @public */', 'export declare class C { }', '/** @internal */', 'export declare namespace C { }']),
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the class is reported as mixing public and internal release tags')((scope, expect) => expect(asRows(scope.both.declarations, scope.both.messages)).toEqual(oracleRows(scope.both.upstream))),
      ),
    )

    scenario(
      'A generic declaration does not hide a forgotten export of the same name',
      Gherkin.Do.pipe(
        Given('a package where a generic function and an imported type share a name but only the function binds it')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { A } from './inner.ts'",
                    'export declare function wrap<A>(a: A): A',
                    'export declare function use(a: A): A',
                    '',
                  ].join('\n'),
                ],
                ['inner.d.ts', 'export interface A { readonly x: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the imported type is reported as a forgotten export of the function that uses it')((scope, expect) =>
          expect({
            notes: asRows(scope.both.declarations, scope.both.messages),
            forgotten: forgottenAt(scope.both.messages),
          }).toEqual({
            notes: oracleRows(scope.both.upstream),
            forgotten: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'use',
                symbol: 'A',
                text: 'The symbol "A" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 3,
                column: 1,
              },
            ],
          })),
      ),
    )

    scenario(
      'A mapped-type key or an inferred type variable does not stand for a declaration of the same name',
      Gherkin.Do.pipe(
        Given('a package whose mapped type and conditional type bind K and U while an exported function uses imported types K and U')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { K, U } from './inner.ts'",
                    '/** @public */',
                    "export declare const keyed: { [K in 'a' | 'b']: K }",
                    '/** @public */',
                    'export type Unwrap<T> = T extends Promise<infer U> ? U : never',
                    '/** @public */',
                    'export declare function use(k: K, u: U): void',
                    '',
                  ].join('\n'),
                ],
                ['inner.d.ts', 'export interface K { readonly k: string }\nexport interface U { readonly u: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('K and U are reported as forgotten exports of the function only')((scope, expect) =>
          expect({
            notes: asRows(scope.both.declarations, scope.both.messages),
            forgotten: forgottenAt(scope.both.messages),
          }).toEqual({
            notes: oracleRows(scope.both.upstream),
            forgotten: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'use',
                symbol: 'K',
                text: 'The symbol "K" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 7,
                column: 1,
              },
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'use',
                symbol: 'U',
                text: 'The symbol "U" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 7,
                column: 1,
              },
            ],
          })),
      ),
    )

    scenario(
      'A package that repeats one note reports it once, in code-unit order',
      Gherkin.Do.pipe(
        Given('a package whose exported function names one non-exported type twice beside an internal export without an underscore')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { Missing } from './missing.ts'",
                    '/** @internal */',
                    'export declare const secret: string',
                    'export declare function f(a: Missing, b: Missing): void',
                    '',
                  ].join('\n'),
                ],
                ['missing.d.ts', 'export interface Missing { readonly x: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('each note appears once in code-unit order')((scope, expect) =>
          expect({
            notes: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            notes: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'f',
                symbol: 'Missing',
                text: 'The symbol "Missing" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 4,
                column: 1,
              },
              {
                category: 'Extractor',
                messageId: 'ae-internal-missing-underscore',
                entryPoint: '.',
                item: 'secret',
                symbol: 'secret',
                sourceFile: 'index.d.ts',
                line: 3,
                column: 22,
              },
              {
                category: 'Extractor',
                messageId: 'ae-missing-release-tag',
                entryPoint: '.',
                item: 'f',
                symbol: 'f',
                sourceFile: 'index.d.ts',
                line: 4,
                column: 1,
              },
            ],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    scenario(
      'Each entry point of a package carries the notes its own file causes, under its own path',
      Gherkin.Do.pipe(
        Given('a package whose `.` entry exports one public value and whose `./util` entry exports an untagged function returning a type its file declares but does not export')(
          'declarations',
          () =>
            Effect.sync((): FrontEnd.Declarations => ({
              producer: 'fixture',
              package: { name: 'fixture', version: '1.0.0' },
              entryPoints: [
                { exportPath: '.', declarationFile: 'index.d.ts' },
                { exportPath: './util', declarationFile: 'util.d.ts' },
              ],
              files: [
                { path: 'index.d.ts', text: '/** @public */\nexport declare const main: string\n' },
                { path: 'util.d.ts', text: 'interface Hidden { readonly a: string }\nexport declare function helper(): Hidden\nexport {}\n' },
              ],
            }))),
        When('the notes for each entry point are derived')('messages', (scope) => FrontEnd.resolveMessages(scope.declarations)),
        Then('the notes naming the util function are reported under `./util` and none under `.`')((scope, expect) =>
          expect({
            messages: scope.messages,
            underMain: scope.messages.filter((message) => message.entryPoint === '.'),
          }).toEqual({
            messages: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: './util',
                item: 'helper',
                symbol: 'Hidden',
                text: 'The symbol "Hidden" needs to be exported by the entry point util.d.ts',
                sourceFile: 'util.d.ts',
                line: 2,
                column: 1,
              },
              {
                category: 'Extractor',
                messageId: 'ae-missing-release-tag',
                entryPoint: './util',
                item: 'helper',
                symbol: 'helper',
                sourceFile: 'util.d.ts',
                line: 2,
                column: 1,
              },
            ],
            underMain: [],
          })),
      ),
    )

    scenario(
      "A namespace body's own type declarations shadow a reference to an imported type of the same name",
      Gherkin.Do.pipe(
        Given('a package whose namespace declares an interface named like an imported type and uses that name in a function')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { A } from './a.js'",
                    '/** @public */',
                    'export declare namespace N {',
                    '  interface A { y: number }',
                    '  function f(): A',
                    '}',
                    '',
                  ].join('\n'),
                ],
                ['a.d.ts', '/** @public */\nexport interface A { readonly x: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('no note is reported for the name the namespace declares')((scope, expect) =>
          expect({
            messages: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            messages: [],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    scenario(
      'A value-only declaration in a namespace body does not shadow a type reference to an imported type of the same name',
      Gherkin.Do.pipe(
        Given('a package whose namespace declares a value named like an imported type and returns that name from a function')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { A } from './a.js'",
                    'export declare namespace N {',
                    '  const A: number',
                    '  function f(): A',
                    '}',
                    '',
                  ].join('\n'),
                ],
                ['a.d.ts', '/** @public */\nexport interface A { readonly x: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the imported type is still reported as a forgotten export')((scope, expect) =>
          expect({
            messages: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            messages: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'N',
                symbol: 'A',
                text: 'The symbol "A" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 2,
                column: 1,
              },
              {
                category: 'Extractor',
                messageId: 'ae-missing-release-tag',
                entryPoint: '.',
                item: 'N',
                symbol: 'N',
                sourceFile: 'index.d.ts',
                line: 2,
                column: 1,
              },
            ],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    scenario(
      "A `typeof` query reads a namespace body's value declarations rather than its type declarations",
      Gherkin.Do.pipe(
        Given('a package whose namespace declares a value named like an imported value and queries it with `typeof`')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import { A } from './a.js'",
                    '/** @public */',
                    'export declare namespace N {',
                    '  const A: number',
                    '  /** @public */',
                    '  export type T = typeof A',
                    '}',
                    '',
                  ].join('\n'),
                ],
                ['a.d.ts', '/** @public */\nexport declare const A: number\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('no note is reported for the value the namespace declares')((scope, expect) =>
          expect({
            messages: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            messages: [],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    scenario(
      'A type-only declaration in a namespace body does not shadow a `typeof` query of an imported value of the same name',
      Gherkin.Do.pipe(
        Given('a package whose namespace declares an interface named like an imported value and queries that name with `typeof`')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import { A } from './a.js'",
                    '/** @public */',
                    'export declare namespace N {',
                    '  interface A { y: number }',
                    '  /** @public */',
                    '  export type T = typeof A',
                    '}',
                    '',
                  ].join('\n'),
                ],
                ['a.d.ts', '/** @public */\nexport declare const A: number\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('the imported value is still reported as a forgotten export')((scope, expect) =>
          expect({
            messages: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            messages: [
              {
                category: 'Extractor',
                messageId: 'ae-forgotten-export',
                entryPoint: '.',
                item: 'N',
                symbol: 'A',
                text: 'The symbol "A" needs to be exported by the entry point index.d.ts',
                sourceFile: 'index.d.ts',
                line: 3,
                column: 1,
              },
            ],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    scenario(
      'A reference in one block of a merged namespace is bound by a declaration in the other block',
      Gherkin.Do.pipe(
        Given('a package declaring a namespace twice, one block declaring an interface named like an imported type and the other referring to that name')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { A } from './a.js'",
                    '/** @public */',
                    'export declare namespace N {',
                    '  interface A { y: number }',
                    '}',
                    '/** @public */',
                    'export declare namespace N {',
                    '  function f(): A',
                    '}',
                    '',
                  ].join('\n'),
                ],
                ['a.d.ts', '/** @public */\nexport interface A { readonly x: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('no note is reported for the name the merged namespace declares')((scope, expect) =>
          expect({
            messages: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            messages: [],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    scenario(
      'A reference in one block of merged nested namespaces is bound by a declaration in the other block of the inner namespace',
      Gherkin.Do.pipe(
        Given('a package declaring nested namespaces twice, one inner block declaring an interface named like an imported type and the other referring to that name')('declarations', () =>
          Effect.sync(() =>
            declarationsOf({
              entry: 'index.d.ts',
              files: [
                [
                  'index.d.ts',
                  [
                    "import type { A } from './a.js'",
                    '/** @public */',
                    'export declare namespace N {',
                    '  namespace M {',
                    '    interface A { y: number }',
                    '  }',
                    '}',
                    '/** @public */',
                    'export declare namespace N {',
                    '  namespace M {',
                    '    function f(): A',
                    '  }',
                    '}',
                    '',
                  ].join('\n'),
                ],
                ['a.d.ts', '/** @public */\nexport interface A { readonly x: string }\n'],
              ],
            }))),
        When(REVIEW)('both', (scope) => bothSides(scope.declarations)),
        Then('no note is reported for the name the merged inner namespace declares')((scope, expect) =>
          expect({
            messages: scope.both.messages,
            pairs: asRows(scope.both.declarations, scope.both.messages),
          }).toEqual({
            messages: [],
            pairs: oracleRows(scope.both.upstream),
          })),
      ),
    )

    for (const item of EXTRACTOR_MESSAGE_CASES) {
      scenario(
        item.name,
        Gherkin.Do.pipe(
          Given(item.name)('declarations', () => Effect.succeed(item.declarations)),
          When(REVIEW)('both', (scope) => bothSides(scope.declarations, 'apiReport' in item ? item.apiReport : false)),
          Then('the target note fires and every note matches the reference')((scope, expect) => {
            const rows = asRows(scope.both.declarations, scope.both.messages)
            return expect({
              fired: rows.some(([messageId]) => messageId === item.expectedMessageId),
              rows,
            }).toEqual({ fired: true, rows: oracleRows(scope.both.upstream) })
          }),
        ),
      )
    }

    scenario(
      'A qualified inline import path reports only when a report or rollup is enabled',
      Gherkin.Do.pipe(
        Given('a package with a qualified relative inline import path')('declarations', () => Effect.succeed(QUALIFIED_IMPORT_DECLARATIONS)),
        When('the package is checked with both the API report and rollup disabled')('both', (scope) => bothSides(scope.declarations, false, false)),
        Then('the disabled run matches upstream and reports no import-path note')((scope, expect) => {
          const rows = asRows(scope.both.declarations, scope.both.messages)
          return expect({
            rows,
            hasImportPath: rows.some(([messageId]) => messageId === 'ae-unresolved-import-path'),
          }).toEqual({ rows: oracleRows(scope.both.upstream), hasImportPath: false })
        }),
      ),
    )

    scenario(
      'A committed multi-file fixture package draws every expected note',
      Gherkin.Do.pipe(
        Given('the committed isolatedDeclarations-clean fixture package')('source', () =>
          Effect.flatMap(fixtureRoot, (root) => FrontEnd.readPackage({ packageRoot: root }))),
        When('its declarations are written and checked')('both', (scope) =>
          Effect.gen(function* () {
            const isolated = yield* FrontEnd.IsolatedEmitter
            const compiler = yield* FrontEnd.CompilerEmitter
            return yield* bothSides(yield* isolated.emit(scope.source).pipe(Effect.catchTag('NotIsolated', () => compiler.emit(scope.source))))
          })),
        Then('every note for the fixture package matches the reference')((scope, expect) => expect(asRows(scope.both.declarations, scope.both.messages)).toEqual(oracleRows(scope.both.upstream))),
      ),
    )
  })
