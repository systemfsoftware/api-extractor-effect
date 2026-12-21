import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { TSDocConfiguration, TSDocTagDefinition, TSDocTagSyntaxKind } from '@microsoft/tsdoc'
import { Effect } from 'effect'
import { declarations } from './__fixtures__/declarations.js'

const Feature = makeFeature({ it })

type Message = FrontEnd.AnalysisMessage

const messagesOf = FrontEnd.resolveMessagesWith({ apiReport: true })

const messagesWith = (messages: ReadonlyArray<Message>, id: string): ReadonlyArray<Message> => messages.filter((message) => message.messageId === id)

const single = (text: string) => declarations([['index.d.ts', text]])

const forgottenPayloads = (messages: ReadonlyArray<Message>) =>
  messages
    .filter((message) => message.messageId === 'ae-forgotten-export')
    .map((message) => ({
      category: message.category,
      messageId: message.messageId,
      entryPoint: message.entryPoint,
      item: message.item,
      symbol: message.symbol,
      text: message.text,
    }))

Feature('Parity message scenarios for TSDoc and checker-backed R6 classification')
  .withLayer(FrontEnd.declarationParserLayer)
  .live('the checker probe runs against the real TypeScript program')
  .body(({ scenario }) => {
    scenario(
      'a doc comment with an undefined TSDoc tag reports a TSDoc parser message with its source location',
      Gherkin.Do.pipe(
        Given('an export documented with an undefined tag')('declarations', () =>
          Effect.succeed(single('/** @bogus */\nexport declare const x: number\n'))),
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
          Effect.succeed(single('/** @customTag */\nexport declare const x: number\n'))),
        When('the surface is analysed with that configuration')('messages', (scope) => {
          const configuration = new TSDocConfiguration()
          configuration.addTagDefinition(new TSDocTagDefinition({ tagName: '@customTag', syntaxKind: TSDocTagSyntaxKind.ModifierTag }))
          return FrontEnd.resolveMessagesWith({ apiReport: true, tsdocConfiguration: configuration })(scope.declarations)
        }),
        Then('no undefined-tag message is reported')((scope, expect) =>
          expect(messagesWith(scope.messages, 'tsdoc-undefined-tag')).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose constructor type is named through a type alias draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a type alias to a construct signature used only as an unexported base')('declarations', () =>
          Effect.succeed(
            single(
              'type BaseCtor = new (...args: any[]) => { x: string }\ndeclare const Foo_base: BaseCtor\nexport declare class Foo extends Foo_base {}\n',
            ),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) => expect(forgottenPayloads(scope.messages)).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose generic constructable interface has a construct signature draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a generic constructable interface used only by an unexported base variable')('declarations', () =>
          Effect.succeed(
            single(
              'interface Ctor<T> { new (): T }\ndeclare const Foo_base: Ctor<{ x: string }>\nexport declare class Foo extends Foo_base {}\n',
            ),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) => expect(forgottenPayloads(scope.messages)).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose type is a local class constructor draws no ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a local class whose constructor type is assigned to an unexported base')('declarations', () =>
          Effect.succeed(
            single(
              'declare class Local { x: string }\ndeclare const Foo_base: typeof Local\nexport declare class Foo extends Foo_base {}\n',
            ),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('no forgotten export is reported for the base')((scope, expect) => expect(forgottenPayloads(scope.messages)).toEqual([])),
      ),
    )

    scenario(
      'a heritage-only variable whose type is a local class instance draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a local class instance type assigned to an unexported base that a public class extends')('declarations', () =>
          Effect.succeed(
            single(
              'declare class Local { x: string }\ndeclare const Foo_base: Local\nexport declare class Foo extends Foo_base {}\n',
            ),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the base is reported as forgotten')((scope, expect) =>
          expect(forgottenPayloads(scope.messages)).toEqual([
            {
              category: 'Extractor',
              messageId: 'ae-forgotten-export',
              entryPoint: '.',
              item: 'Foo',
              symbol: 'Foo_base',
              text: 'The symbol "Foo_base" needs to be exported by the entry point index.d.ts',
            },
          ])),
      ),
    )

    scenario(
      'a heritage-only constructor-typed base also used as a parameter type draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('a public class extending an unexported constructor-typed base and a public function taking it')('declarations', () =>
          Effect.succeed(
            single(
              'declare const Foo_base: new (...args: any[]) => { x: string }\nexport declare class Foo extends Foo_base {}\nexport declare function takes(value: Foo_base): void\n',
            ),
          )),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the base is reported as forgotten')((scope, expect) =>
          expect(forgottenPayloads(scope.messages)).toEqual([
            {
              category: 'Extractor',
              messageId: 'ae-forgotten-export',
              entryPoint: '.',
              item: 'takes',
              symbol: 'Foo_base',
              text: 'The symbol "Foo_base" needs to be exported by the entry point index.d.ts',
            },
          ])),
      ),
    )

    scenario(
      'a non-literal string constant used only as a computed key draws ae-forgotten-export',
      Gherkin.Do.pipe(
        Given('an exported interface whose only computed key is an unexported string constant')('declarations', () =>
          Effect.succeed(single('declare const TypeId: string\nexport interface X { [TypeId]: string }\n'))),
        When('the surface is analysed')('messages', (scope) => messagesOf(scope.declarations)),
        Then('the TypeId is reported as forgotten')((scope, expect) =>
          expect(forgottenPayloads(scope.messages)).toEqual([
            {
              category: 'Extractor',
              messageId: 'ae-forgotten-export',
              entryPoint: '.',
              item: 'X',
              symbol: 'TypeId',
              text: 'The symbol "TypeId" needs to be exported by the entry point index.d.ts',
            },
          ])),
      ),
    )
  })
