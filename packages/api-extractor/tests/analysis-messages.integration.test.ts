import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { TSDocConfiguration, TSDocTagDefinition, TSDocTagSyntaxKind } from '@microsoft/tsdoc'
import { Effect } from 'effect'
import { declarations } from './__fixtures__/declarations.js'

const Feature = makeFeature({ it })

type Message = FrontEnd.AnalysisMessage

const messagesOf = FrontEnd.resolveMessagesWith({ apiReport: true })

const idsOf = (messages: ReadonlyArray<Message>): ReadonlyArray<string> => messages.map((message) => message.messageId)

const hasId = (messages: ReadonlyArray<Message>) => (id: string): boolean => idsOf(messages).includes(id)

const messagesWith = (messages: ReadonlyArray<Message>, id: string): ReadonlyArray<Message> => messages.filter((message) => message.messageId === id)

const single = (files: ReadonlyArray<readonly [string, string]>) => declarations([...files])

Feature('Analysing a declaration surface for extractor messages')
  .withLayer(FrontEnd.declarationParserLayer)
  .body(({ scenario }) => {
    scenario(
      'a doc comment with an undefined TSDoc tag reports a TSDoc parser message with its source location',
      Gherkin.Do.pipe(
        Given('an export documented with an undefined tag')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @bogus */\nexport declare const x: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the TSDoc parser message names the tag and the declaration source')((scope, expect) =>
          expect(messagesWith(scope.messages, 'tsdoc-undefined-tag').filter((message): message is FrontEnd.TSDocMessage => message.category === 'TSDoc').map((message) => ({
            category: message.category,
            text: message.text,
            sourceFile: message.sourceFile,
            line: message.line,
          }))).toEqual([
            {
              category: 'TSDoc',
              text: 'The TSDoc tag "@bogus" is not defined in this configuration',
              sourceFile: 'index.d.ts',
              line: 1,
            },
          ])),
      ),
    )

    scenario(
      'a configured custom TSDoc tag suppresses the undefined-tag message',
      Gherkin.Do.pipe(
        Given('an export documented with a custom tag declared in the TSDoc configuration')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @customTag */\nexport declare const x: number\n']]))),
        When('the surface is analysed with that configuration')('messages', (scope) => {
          const configuration = new TSDocConfiguration()
          configuration.addTagDefinition(new TSDocTagDefinition({ tagName: '@customTag', syntaxKind: TSDocTagSyntaxKind.ModifierTag }))
          return FrontEnd.resolveMessagesWith({ apiReport: true, tsdocConfiguration: configuration })(scope.declarations)
        }),
        Then('no undefined-tag message is reported')((scope, expect) =>
          expect({ reported: hasId(scope.messages)('tsdoc-undefined-tag') }).toEqual({ reported: false })),
      ),
    )

    scenario(
      'a doc comment carrying two release tags draws ae-extra-release-tag',
      Gherkin.Do.pipe(
        Given('an export documented with both @public and @beta')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @public @beta */\nexport declare const x: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the extra release tag is reported')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-extra-release-tag')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-extra-release-tag', entryPoint: '.', item: 'x', symbol: 'x' }])),
      ),
    )

    scenario(
      'an export with no doc comment draws ae-undocumented only when the report is enabled',
      Gherkin.Do.pipe(
        Given('an export with no doc comment')('declarations', () => Effect.succeed(single([['index.d.ts', 'export declare const plain: number\n']]))),
        When('the surface is analysed with and without the report')('both', (scope) =>
          Effect.zip(FrontEnd.resolveMessagesWith({ apiReport: true })(scope.declarations), FrontEnd.resolveMessages(scope.declarations), {
            concurrent: true,
          }),
        ),
        Then('the report-enabled run reports ae-undocumented and the default run does not')((scope, expect) =>
          expect({
            withReport: hasId(scope.both[0])('ae-undocumented'),
            withoutReport: hasId(scope.both[1])('ae-undocumented'),
          }).toEqual({ withReport: true, withoutReport: false })),
      ),
    )

    scenario(
      'two declarations of one symbol with different release tags draw ae-different-release-tags',
      Gherkin.Do.pipe(
        Given('an interface declared twice, once @public and once @beta')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** @public */\nexport interface Twice { a: string }\n/** @beta */\nexport interface Twice { b: string }\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the differing release tags are reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-different-release-tags') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a package documentation comment after the first one draws ae-misplaced-package-tag',
      Gherkin.Do.pipe(
        Given('an entry whose second doc comment carries @packageDocumentation')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** A value. */\nexport declare const a: number\n/** @packageDocumentation */\nexport declare const b: number\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the misplaced tag is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-misplaced-package-tag') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a public export naming an internal helper draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported type naming an unexported helper')('declarations', () =>
          Effect.succeed(single([['index.d.ts', 'declare interface Helper { a: string }\nexport declare type Uses = Helper\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the forgotten helper is reported')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-forgotten-export')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-forgotten-export', entryPoint: '.', item: 'Uses', symbol: 'Helper' }])),
      ),
    )

    scenario(
      'a public declaration naming an internal type draws ae-incompatible-release-tags',
      Gherkin.Do.pipe(
        Given('a public alias naming an internal type')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @internal */\nexport declare type Hidden = string\n/** @public */\nexport declare type Shown = Hidden\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the incompatible tags are reported')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-incompatible-release-tags')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-incompatible-release-tags', entryPoint: '.', item: 'Shown', symbol: 'Shown' }])),
      ),
    )

    scenario(
      'an internal export whose name has no underscore draws ae-internal-missing-underscore',
      Gherkin.Do.pipe(
        Given('an @internal export named without a leading underscore')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @internal */\nexport declare const hidden: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the missing underscore is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-internal-missing-underscore') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a symbol with an internal declaration beside a public one draws ae-internal-mixed-release-tag',
      Gherkin.Do.pipe(
        Given('an interface declared once @public and once @internal')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** @public */\nexport interface M { a: string }\n/** @internal */\nexport interface M { b: string }\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the mixed internal tag is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-internal-mixed-release-tag') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'an export with no release tag draws ae-missing-release-tag',
      Gherkin.Do.pipe(
        Given('an export with no release tag')('declarations', () => Effect.succeed(single([['index.d.ts', '/** A value. */\nexport declare const value: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the missing release tag is reported')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-missing-release-tag')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-missing-release-tag', entryPoint: '.', item: 'value', symbol: 'value' }])),
      ),
    )

    scenario(
      '@preapproved on a class without @internal draws ae-preapproved-bad-release-tag',
      Gherkin.Do.pipe(
        Given('a class documented with @preapproved and @public')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @preapproved @public */\nexport declare class Big {}\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the bad preapproved release tag is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-preapproved-bad-release-tag') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      '@preapproved on a function draws ae-preapproved-unsupported-type',
      Gherkin.Do.pipe(
        Given('a function documented with @preapproved and @internal')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @preapproved @internal */\nexport declare function small(): void\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the unsupported preapproved declaration type is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-preapproved-unsupported-type') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      '@inheritDoc with no reference draws ae-unresolved-inheritdoc-base',
      Gherkin.Do.pipe(
        Given('an export documented with a bare @inheritDoc')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @inheritDoc */\nexport declare const inherited: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the missing inheritDoc base is reported')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-unresolved-inheritdoc-base')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-unresolved-inheritdoc-base', entryPoint: '.', item: 'inherited', symbol: 'inherited' }])),
      ),
    )

    scenario(
      '@inheritDoc naming an unknown declaration draws ae-unresolved-inheritdoc-reference',
      Gherkin.Do.pipe(
        Given('an export documented with @inheritDoc {@link Missing}')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @inheritDoc Missing */\nexport declare const inherited: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the unresolved inheritDoc reference is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-unresolved-inheritdoc-reference') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      '@inheritDoc naming the declaration itself draws ae-cyclic-inherit-doc',
      Gherkin.Do.pipe(
        Given('an export documented with @inheritDoc naming itself')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @inheritDoc Looped */\nexport declare const Looped: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the cyclic inheritDoc is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-cyclic-inherit-doc') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a multi-hop @inheritDoc cycle draws ae-cyclic-inherit-doc',
      Gherkin.Do.pipe(
        Given('two exports that inheritDoc each other')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** @inheritDoc B */\nexport declare const A: number\n/** @inheritDoc A */\nexport declare const B: number\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('both cycle members are reported')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-cyclic-inherit-doc').map((message) => message.symbol)).toEqual(['A', 'B'])),
      ),
    )

    scenario(
      'a link to an unknown declaration draws ae-unresolved-link',
      Gherkin.Do.pipe(
        Given('an export documented with a link to a name it cannot reach')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** See {@link Nowhere} for details. */\nexport declare const linked: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the unresolved link is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-unresolved-link') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a TSDoc meaning selector resolves the declaration it qualifies',
      Gherkin.Do.pipe(
        Given('a class and two values linking and inheriting it with the :class selector')('declarations', () =>
          Effect.succeed(
            single([
              [
                'index.d.ts',
                '/** @public */\nexport declare class Thing {\n  value: string\n}\n/** @public See {@link (Thing:class)}. */\nexport declare const linked: number\n/** @public @inheritDoc (Thing:class) */\nexport declare const inherited: number\n',
              ],
            ]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('neither the link nor the inheritDoc reference is reported unresolved')((scope, expect) =>
          expect({
            unresolvedLink: hasId(scope.messages)('ae-unresolved-link'),
            unresolvedInheritDoc: hasId(scope.messages)('ae-unresolved-inheritdoc-reference'),
          }).toEqual({ unresolvedLink: false, unresolvedInheritDoc: false })),
      ),
    )

    scenario(
      'a setter carrying the doc comment draws ae-setter-with-docs',
      Gherkin.Do.pipe(
        Given('a getter without a comment and a documented setter')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** @public */\nexport declare class Pair {\n  get value(): number\n  /** Sets it. */\n  set value(input: number)\n}\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the setter comment is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-setter-with-docs') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a setter without a getter draws ae-missing-getter',
      Gherkin.Do.pipe(
        Given('a class declaring only a set accessor')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @public */\nexport declare class Lone {\n  set value(input: number)\n}\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the missing getter is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-missing-getter') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'an inline import path that names no file draws ae-unresolved-import-path',
      Gherkin.Do.pipe(
        Given('an export whose type is an inline import of a missing module')('declarations', () =>
          Effect.succeed(single([['index.d.ts', 'export declare const value: import("./missing.js").Thing\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the unresolved inline import path is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-unresolved-import-path') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'an input that is not a declaration file draws ae-wrong-input-file-type',
      Gherkin.Do.pipe(
        Given('an entry loaded from a .ts source file')('declarations', () => Effect.succeed(single([['index.ts', 'export declare const value: number\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the wrong input file type is reported')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-wrong-input-file-type')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-wrong-input-file-type', entryPoint: '.', item: '.', symbol: 'index.ts' }])),
      ),
    )

    scenario(
      'a configured .ts entry point reports ae-wrong-input-file-type',
      Gherkin.Do.pipe(
        Given('a declaration surface reached from a configured TypeScript source entry')('declarations', () =>
          Effect.succeed(single([['index.d.ts', 'export declare const value: number\n']]))),
        When('the surface is analysed with that configured entry')('messages', (scope) => FrontEnd.resolveMessagesWith({ apiReport: true, mainEntryPointFilePath: 'index.ts' })(scope.declarations)),
        Then('the wrong input file type is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-wrong-input-file-type') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'members of a namespace re-export are analysed as separate entry exports',
      Gherkin.Do.pipe(
        Given('an entry re-exporting a module whose exported type references a private and an internal declaration')('declarations', () =>
          Effect.succeed(
            declarations([
              ['index.d.ts', "export * as Ns from './ns.js'\n"],
              [
                'ns.d.ts',
                'interface Hidden { readonly a: number }\n/** @internal */\nexport interface Inner { readonly b: string }\n/** @public */\nexport interface Shown { readonly h: Hidden; readonly i: Inner }\n',
              ],
            ]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the referenced declarations are reported as missing exports')((scope, expect) =>
          expect({
            forgotten: hasId(scope.messages)('ae-forgotten-export'),
          }).toEqual({ forgotten: true })),
      ),
    )

    scenario(
      'an instance getter does not mask a static setter for ae-missing-getter',
      Gherkin.Do.pipe(
        Given('a class with a static setter and only an instance getter')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** @public */\nexport declare class Pair {\n  static set value(input: number)\n  get value(): number\n}\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the static setter is still reported as missing a getter')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-missing-getter').map((message) => message.symbol)).toEqual(['value'])),
      ),
    )

    scenario(
      'a heritage-only constructor-typed Foo_base variable draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported class extending an unexported base class used nowhere else')('declarations', () =>
          Effect.succeed(single([['index.d.ts', 'declare const Foo_base: new (...args: any[]) => { x: string }\nexport declare class Foo extends Foo_base {}\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export')).toEqual([])),
      ),
    )

    scenario(
      'a class member with two release tags draws ae-extra-release-tag',
      Gherkin.Do.pipe(
        Given('a public class whose field carries @public and @beta')('declarations', () =>
          Effect.succeed(single([['index.d.ts', '/** @public */\nexport declare class C {\n  /** @public @beta */\n  field: string\n}\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the member is reported')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-extra-release-tag').map((message) => message.symbol)).toEqual(['field'])),
      ),
    )

    scenario(
      'a getter and setter with different release tags draw ae-different-release-tags',
      Gherkin.Do.pipe(
        Given('a public class whose accessors disagree')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', '/** @public */\nexport declare class C {\n  /** @public */\n  get value(): number\n  /** @beta */\n  set value(input: number)\n}\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the accessor pair is reported')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-different-release-tags').map((message) => message.symbol)).toEqual(['value'])),
      ),
    )

    scenario(
      'packageDocumentation in a secondary input file draws ae-misplaced-package-tag',
      Gherkin.Do.pipe(
        Given('an entry importing a file whose doc comment carries the package tag')('declarations', () =>
          Effect.succeed(
            single([
              ['index.d.ts', 'import "./secondary.js"\nexport declare const x: number\n'],
              ['secondary.d.ts', '/** @packageDocumentation */\nexport declare const y: number\n'],
            ]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the misplaced tag is reported')((scope, expect) => expect({ reported: hasId(scope.messages)('ae-misplaced-package-tag') }).toEqual({ reported: true })),
      ),
    )

    scenario(
      'a plain unexported base class still draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported class extending an unexported class')('declarations', () =>
          Effect.succeed(single([['index.d.ts', 'declare class InternalBase {}\nexport declare class PublicChild extends InternalBase {}\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the base class is reported as forgotten')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-forgotten-export')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-forgotten-export', entryPoint: '.', item: 'PublicChild', symbol: 'InternalBase' }])),
      ),
    )

    scenario(
      'a string-literal TypeId used only as a computed key draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported interface whose only computed key is an unexported literal-typed constant')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', "declare const TypeId: '@scope/pkg/X'\nexport interface X { [TypeId]: string }\n"]]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the TypeId')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export')).toEqual([])),
      ),
    )

    scenario(
      'a unique symbol used only as a computed key draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported type whose computed key names an unexported unique symbol')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', 'declare const Mark: unique symbol\nexport declare type Marked = { [Mark]: string }\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the symbol')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export')).toEqual([])),
      ),
    )

    scenario(
      'a unique symbol used in a typeof query outside a computed key draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported type whose typeof query names an unexported unique symbol')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', 'declare const Mark: unique symbol\nexport declare type Query = typeof Mark\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the forgotten symbol is reported')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export').map((message) => message.symbol)).toEqual(['Mark'])),
      ),
    )

    scenario(
      'a helper also used as a parameter type still draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an unexported literal-typed constant used as a computed key and a parameter type')('declarations', () =>
          Effect.succeed(
            single([
              [
                'index.d.ts',
                "declare const TypeId: '@scope/pkg/X'\nexport interface X { [TypeId]: string }\nexport declare function takes(value: TypeId): void\n",
              ],
            ]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the forgotten export is reported for that helper')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export').map((message) => message.symbol)).toEqual(['TypeId'])),
      ),
    )

    scenario(
      'a non-exported const named Foo_base that is not constructable draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported alias naming an unexported number constant named Foo_base')('declarations', () =>
          Effect.succeed(single([['index.d.ts', 'declare const Foo_base: number\nexport declare type Uses = Foo_base\n']]))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the message fires, so the name is never the test')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-forgotten-export')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-forgotten-export', entryPoint: '.', item: 'Uses', symbol: 'Foo_base' }])),
      ),
    )

    scenario(
      'a heritage-only variable whose constructor type is named through a type alias draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a type alias to a construct signature used only as an unexported base')('declarations', () =>
          Effect.succeed(
            single([[
              'index.d.ts',
              'type BaseCtor = new (...args: any[]) => { x: string }\ndeclare const Foo_base: BaseCtor\nexport declare class Foo extends Foo_base {}\n',
            ]]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export')).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose generic constructable interface has a construct signature draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a generic constructable interface used only by an unexported base variable')('declarations', () =>
          Effect.succeed(
            single([[
              'index.d.ts',
              'interface Ctor<T> { new (): T }\ndeclare const Foo_base: Ctor<{ x: string }>\nexport declare class Foo extends Foo_base {}\n',
            ]]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export')).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose type is a local class constructor draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a local class whose constructor type is assigned to an unexported base')('declarations', () =>
          Effect.succeed(
            single([[
              'index.d.ts',
              'declare class Local { x: string }\ndeclare const Foo_base: typeof Local\nexport declare class Foo extends Foo_base {}\n',
            ]]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export')).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose type is a local class instance draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a local class instance type assigned to an unexported base that a public class extends')('declarations', () =>
          Effect.succeed(
            single([[
              'index.d.ts',
              'declare class Local { x: string }\ndeclare const Foo_base: Local\nexport declare class Foo extends Foo_base {}\n',
            ]]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the base is reported as forgotten')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export').map((message) => message.symbol)).toEqual(['Foo_base'])),
      ),
    )

    scenario(
      'a heritage-only constructor-typed base also used as a parameter type draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a public class extending an unexported constructor-typed base and a public function taking it')('declarations', () =>
          Effect.succeed(
            single([[
              'index.d.ts',
              'declare const Foo_base: new (...args: any[]) => { x: string }\nexport declare class Foo extends Foo_base {}\nexport declare function takes(value: Foo_base): void\n',
            ]]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the base is reported as forgotten')((scope, expect) =>
          expect(
            scope.messages
              .filter((message) => message.messageId === 'ae-forgotten-export')
              .map((message) => ({
                category: message.category,
                messageId: message.messageId,
                entryPoint: message.entryPoint,
                item: message.item,
                symbol: message.symbol,
              })),
          ).toEqual([{ category: 'Extractor', messageId: 'ae-forgotten-export', entryPoint: '.', item: 'takes', symbol: 'Foo_base' }])),
      ),
    )

    scenario(
      'a non-literal string constant used only as a computed key draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported interface whose only computed key is an unexported string constant')('declarations', () =>
          Effect.succeed(
            single([['index.d.ts', 'declare const TypeId: string\nexport interface X { [TypeId]: string }\n']]),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the TypeId is reported as forgotten')((scope, expect) =>
          expect(messagesWith(scope.messages, 'ae-forgotten-export').map((message) => message.symbol)).toEqual(['TypeId'])),
      ),
    )
  })
