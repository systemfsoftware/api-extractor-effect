import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
import { isolatedDeclarationSync } from 'oxc-transform'
import { builtOf, declarations, entryAt, itemOf, itemsNamed, type Model } from '../../__tests__/declarations.js'
import { describe, it } from '@systemfsoftware/vitest'

const itemNames = (model: Model, path: string): ReadonlyArray<string> => entryAt(model, path).items.map((item) => item.name)

describe('Building a package API model from its declaration text', () => {
  it('Should_VerifyTheSameExternalTypeWrittenTwoWaysIsOneReference_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { Effect } from 'effect'\n" +
                  'export declare const viaImport: Effect.Effect<string>\n' +
                  'export declare const viaImportType: import("effect").Effect.Effect<string>\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            viaImport: itemOf(s_model, '.', 'viaImport', 'variable'),
            viaImportType: itemOf(s_model, '.', 'viaImportType', 'variable'),
          }).toMatchObject({
            viaImport: {
              kind: 'variable',
              constant: true,
              type: { kind: 'reference', name: 'Effect.Effect', module: 'effect', args: [{ kind: 'keyword', name: 'string' }] },
            },
            viaImportType: {
              kind: 'variable',
              constant: true,
              type: { kind: 'reference', name: 'Effect.Effect', module: 'effect', args: [{ kind: 'keyword', name: 'string' }] },
            },
          }))
  })

  it('Should_VerifyAMappedTypePrintedByTwoEmittersAndByHandIsOneCanonicalText_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.sync(() => {
            const emitted = isolatedDeclarationSync('mapped.ts', 'export type M = { readonly [K in "a" | "b"]?: string }\n')
            return declarations(
              [
                ['emitted.d.ts', emitted.code],
                ['spaced.d.ts', 'export declare type M = { readonly [K in "a" | "b"]?: string }\n'],
                ['tight.d.ts', 'export declare type M = {readonly[K in "a"|"b"]?:string}\n'],
              ],
              [
                ['.', 'emitted.d.ts'],
                ['./spaced', 'spaced.d.ts'],
                ['./tight', 'tight.d.ts'],
              ],
            )
          }))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            emitted: itemOf(s_model, '.', 'M', 'typeAlias'),
            spaced: itemOf(s_model, './spaced', 'M', 'typeAlias'),
            tight: itemOf(s_model, './tight', 'M', 'typeAlias'),
          }).toMatchObject({
            emitted: { type: { kind: 'text', text: '{ readonly [K in "a" | "b"]?: string }' } },
            spaced: { type: { kind: 'text', text: '{ readonly [K in "a" | "b"]?: string }' } },
            tight: { type: { kind: 'text', text: '{ readonly [K in "a" | "b"]?: string }' } },
          }))
  })

  it('Should_VerifyANumberSpelledTwoWaysByTwoEmittersIsOneValue_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.sync(() => {
            const emitted = isolatedDeclarationSync(
              'numbers.ts',
              'export enum E { B = 1_000 }\nexport const u = 1_000\nexport type T = 0x10\nexport type K = { 0x10: string }\n',
            )
            return declarations(
              [
                ['emitted.d.ts', emitted.code],
                ['printed.d.ts', 'export declare enum E { B = 1000 }\nexport declare const u = 1000;\nexport type T = 16;\nexport type K = { 16: string };\n'],
              ],
              [
                ['.', 'emitted.d.ts'],
                ['./printed', 'printed.d.ts'],
              ],
            )
          }))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            printed: entryAt(s_model, './printed').items,
            E: itemOf(s_model, '.', 'E', 'enum'),
            u: itemOf(s_model, '.', 'u', 'variable'),
            T: itemOf(s_model, '.', 'T', 'typeAlias'),
          }).toMatchObject({
            printed: entryAt(s_model, '.').items,
            E: { members: [{ name: 'B', value: '1000' }] },
            u: { type: { kind: 'literal', text: '1000' } },
            T: { type: { kind: 'literal', text: '16' } },
          }))
  })

  it('Should_VerifyANegativeNumberABigintABooleanNullAndASingleQuotedStringEachModelAsTheTypeItsValueSpells_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare const negative: -1\n' +
                  'export declare const big: 10n\n' +
                  'export declare const yes: true\n' +
                  'export declare const nothing: null\n' +
                  "export declare const single: 'a'\n",
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            negative: itemOf(s_model, '.', 'negative', 'variable'),
            big: itemOf(s_model, '.', 'big', 'variable'),
            yes: itemOf(s_model, '.', 'yes', 'variable'),
            nothing: itemOf(s_model, '.', 'nothing', 'variable'),
            single: itemOf(s_model, '.', 'single', 'variable'),
          }).toMatchObject({
            negative: { type: { kind: 'literal', text: '-1' } },
            big: { type: { kind: 'literal', text: '10n' } },
            yes: { type: { kind: 'literal', text: 'true' } },
            nothing: { type: { kind: 'keyword', name: 'null' } },
            single: { type: { kind: 'literal', text: '"a"' } },
          }))
  })

  it('Should_VerifyOverloadsCollapseIntoOneFunctionCarryingEverySignature_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              ['index.d.ts', 'export declare function pick(a: string): string\nexport declare function pick(a: number): number\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            count: itemsNamed(s_model, '.', 'pick').length,
            pick: itemOf(s_model, '.', 'pick', 'function'),
          }).toMatchObject({
            count: 1,
            pick: {
              kind: 'function',
              name: 'pick',
              signatures: [
                { parameters: [{ name: 'a', type: { kind: 'keyword', name: 'string' } }], returns: { kind: 'keyword', name: 'string' } },
                { parameters: [{ name: 'a', type: { kind: 'keyword', name: 'number' } }], returns: { kind: 'keyword', name: 'number' } },
              ],
            },
          }))
  })

  it('Should_VerifyAnAliasAnExportReachesButTheEntryDoesNotExportLandsInLocals_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              ['index.d.ts', "import type { Hidden } from './hidden.js'\nexport declare const value: Hidden\n"],
              ['hidden.d.ts', 'export type Hidden = { readonly a: string }\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(entryAt(s_model, '.')).toMatchObject({
            items: [{ kind: 'variable', name: 'value', type: { kind: 'reference', name: 'Hidden', args: [] } }],
            locals: [
              {
                kind: 'typeAlias',
                name: 'Hidden',
                typeParameters: [],
                type: {
                  kind: 'object',
                  members: [{ kind: 'property', name: 'a', optional: false, readonly: true, type: { kind: 'keyword', name: 'string' } }],
                },
              },
            ],
          }))
  })

  it('Should_VerifyTwoReachableAliasesOfOneNameAreRenamedAndTheirReferencesFollow_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { Shared as SharedA } from './a.js'\n" +
                  "import type { Shared as SharedB } from './b.js'\n" +
                  'export declare const pair: readonly [SharedA, SharedB]\n',
              ],
              ['a.d.ts', 'export type Shared = { readonly a: string }\n'],
              ['b.d.ts', 'export type Shared = { readonly b: number }\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            locals: entryAt(s_model, '.').locals.map((local) => local.name),
            pair: itemOf(s_model, '.', 'pair', 'variable'),
          }).toMatchObject({
            locals: ['Shared', 'Shared_2'],
            pair: {
              type: {
                kind: 'tuple',
                readonly: true,
                elements: [
                  { kind: 'reference', name: 'Shared', args: [] },
                  { kind: 'reference', name: 'Shared_2', args: [] },
                ],
              },
            },
          }))
  })

  it('Should_VerifyABuiltModelDecodesAsSchemaVersionFive_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare const answer: 42\n' +
                  'export declare const version = "1.0.0"\n' +
                  'export declare const enum Mode { On = "on", Off = "off" }\n' +
                  "export * as ns from './ns.js'\n",
              ],
              ['ns.d.ts', 'export declare function inner(): void\n'],
            ]),
          ))
    const s_roundTrip = yield* (Effect.map(builtOf(s_declarations), (model) => ({ model, decoded: ApiModel.decode(ApiModel.encode(model)) })))
    yield* (expect({
            built: s_roundTrip.model.schemaVersion,
            decoded: s_roundTrip.decoded.schemaVersion,
            namespaces: entryAt(s_roundTrip.decoded, '.').items
              .filter((item) => item.kind === 'namespace')
              .map((item) => item.name),
            version: itemOf(s_roundTrip.decoded, '.', 'version', 'variable'),
            mode: itemOf(s_roundTrip.decoded, '.', 'Mode', 'enum'),
          }).toMatchObject({
            built: 5,
            decoded: 5,
            namespaces: ['ns'],
            version: { constant: true, type: { kind: 'literal', text: '"1.0.0"' } },
            mode: { kind: 'enum', const: true, members: [{ name: 'Off', value: '"off"' }, { name: 'On', value: '"on"' }] },
          }))
  })

  it('Should_VerifyLocalsWhoseNamesShareAPrefixKeepTheirOwnNamesInATextType_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { B as ShortB, BC, Id as ShortId, Ids, K as ShortK, Key, Opt as ShortOpt, Options } from './a.js'\n" +
                  'export type B = { readonly ownB: string }\n' +
                  'export type Id = { readonly ownId: string }\n' +
                  'export type K = { readonly ownK: string }\n' +
                  'export type Opt = { readonly ownOpt: string }\n' +
                  'export type S1 = { readonly [P in keyof ShortB]: BC }\n' +
                  'export type S2 = { readonly [P in keyof ShortId]: Ids }\n' +
                  'export type S3 = { readonly [P in keyof ShortK]: Key }\n' +
                  'export type S4 = { readonly [P in keyof ShortOpt]: Options }\n',
              ],
              [
                'a.d.ts',
                'export type B = { readonly b: string }\n' +
                  'export type BC = { readonly bc: string }\n' +
                  'export type Id = { readonly id: string }\n' +
                  'export type Ids = { readonly ids: string }\n' +
                  'export type K = { readonly k: string }\n' +
                  'export type Key = { readonly key: string }\n' +
                  'export type Opt = { readonly opt: string }\n' +
                  'export type Options = { readonly options: string }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            S1: itemOf(s_model, '.', 'S1', 'typeAlias'),
            S2: itemOf(s_model, '.', 'S2', 'typeAlias'),
            S3: itemOf(s_model, '.', 'S3', 'typeAlias'),
            S4: itemOf(s_model, '.', 'S4', 'typeAlias'),
          }).toMatchObject({
            S1: { kind: 'typeAlias', type: { kind: 'text', text: '{ readonly [P in keyof B_2]: BC }' } },
            S2: { kind: 'typeAlias', type: { kind: 'text', text: '{ readonly [P in keyof Id_2]: Ids }' } },
            S3: { kind: 'typeAlias', type: { kind: 'text', text: '{ readonly [P in keyof K_2]: Key }' } },
            S4: { kind: 'typeAlias', type: { kind: 'text', text: '{ readonly [P in keyof Opt_2]: Options }' } },
          }))
  })

  it('Should_VerifyANamedOptionalTupleMemberKeepsItsQuestionMark_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'export declare type Pair = [first: string, second?: number]\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'Pair', 'typeAlias')).toMatchObject({
            kind: 'typeAlias',
            type: { kind: 'text', text: '[first: string, second?: number]' },
          }))
  })

  it('Should_VerifyANamedRestTupleMemberKeepsItsLabelAndEllipsis_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'export declare type Args = [head: string, ...rest: number[]]\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'Args', 'typeAlias')).toMatchObject({
            kind: 'typeAlias',
            type: { kind: 'text', text: '[head: string, ...rest: number[]]' },
          }))
  })

  it('Should_VerifyAQuotedMemberKeyIsTheSameMemberAsItsIdentifierSpelling_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'export declare type Config = { \'mode\': string; "foo-bar": number }\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'Config', 'typeAlias')).toMatchObject({
            kind: 'typeAlias',
            type: {
              kind: 'object',
              members: [
                { kind: 'property', name: 'mode' },
                { kind: 'property', name: 'foo-bar' },
              ],
            },
          }))
  })

  it('Should_VerifyAComputedIdentifierMemberKeyIsKeptBracketedAndIsDistinctFromTheStringKeyOfTheSameName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'declare const sym: unique symbol\nexport interface I { [sym]: string; sym: string }\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'I', 'interface')).toMatchObject({
            kind: 'interface',
            members: [
              { kind: 'property', name: '[sym]' },
              { kind: 'property', name: 'sym' },
            ],
          }))
  })

  it('Should_VerifyAnInterfaceItemKeepsItsTypeParametersHeritageAndEveryMemberKind_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export interface Collection<A extends string = "a"> extends Base<A>, Marker {\n' +
                  '  readonly size: number\n' +
                  '  count(): number\n' +
                  '  create(value: A): A\n' +
                  '}\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'Collection', 'interface')).toMatchObject({
            kind: 'interface',
            name: 'Collection',
            typeParameters: [{ name: 'A', constraint: { kind: 'keyword', name: 'string' }, default: { kind: 'literal', text: '"a"' } }],
            extends: [
              { kind: 'reference', name: 'Base', args: [{ kind: 'reference', name: 'A', args: [] }] },
              { kind: 'reference', name: 'Marker', args: [] },
            ],
            members: [
              { kind: 'method', name: 'count', optional: false, signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'number' } }] },
              {
                kind: 'method',
                name: 'create',
                optional: false,
                signatures: [
                  {
                    typeParameters: [],
                    parameters: [{ name: 'value', type: { kind: 'reference', name: 'A', args: [] }, optional: false, rest: false }],
                    returns: { kind: 'reference', name: 'A', args: [] },
                  },
                ],
              },
              { kind: 'property', name: 'size', optional: false, readonly: true, type: { kind: 'keyword', name: 'number' } },
            ],
          }))
  })

  it('Should_VerifyAClassItemKeepsItsAbstractnessTypeParametersHeritageAndEveryMemberKind_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
              declarations([
                [
                  'index.d.ts',
                  'export declare abstract class Bag<A> extends Base<A> implements Marker {\n' +
                    '  readonly size: number\n' +
                    '  constructor(initial: A)\n' +
                    '  get first(): A\n' +
                    '  create(value: A): A\n' +
                    '}\n',
                ],
              ]),
            ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'Bag', 'class')).toMatchObject({
            kind: 'class',
            name: 'Bag',
            abstract: true,
            typeParameters: [{ name: 'A' }],
            extends: [{ kind: 'reference', name: 'Base', args: [{ kind: 'reference', name: 'A', args: [] }] }],
            implements: [{ kind: 'reference', name: 'Marker', args: [] }],
            members: [
              {
                kind: 'method',
                name: 'constructor',
                optional: false,
                signatures: [
                  {
                    typeParameters: [],
                    parameters: [{ name: 'initial', type: { kind: 'reference', name: 'A', args: [] }, optional: false, rest: false }],
                    returns: { kind: 'keyword', name: 'any' },
                  },
                ],
              },
              {
                kind: 'method',
                name: 'create',
                optional: false,
                signatures: [
                  {
                    typeParameters: [],
                    parameters: [{ name: 'value', type: { kind: 'reference', name: 'A', args: [] }, optional: false, rest: false }],
                    returns: { kind: 'reference', name: 'A', args: [] },
                  },
                ],
              },
              { kind: 'property', name: 'first', optional: false, readonly: true, type: { kind: 'reference', name: 'A', args: [] } },
              { kind: 'property', name: 'size', optional: false, readonly: true, type: { kind: 'keyword', name: 'number' } },
            ],
          }))
  })

  it('Should_VerifyAClassKeepsItsStaticFieldItsAutoAccessorAndItsAccessorPairExactlyAndHoldsNothingForAPrivateFieldOrAStaticBlock_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare class C {\n' +
                  '  static s: number\n' +
                  '  private q: string\n' +
                  '  accessor a: number\n' +
                  '  get g(): number\n' +
                  '  set g(v: number)\n' +
                  '  static {}\n' +
                  '}\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'C', 'class')).toEqual({
            kind: 'class',
            name: 'C',
            abstract: false,
            releaseTag: 'none',
            canonicalReference: 'fixture!C:class',
            typeParameters: [],
            extends: [],
            implements: [],
            members: [
              { kind: 'property', name: 'a', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' }, releaseTag: 'none', canonicalReference: 'fixture!C#a:member' },
              { kind: 'property', name: 'g', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' }, releaseTag: 'none', canonicalReference: 'fixture!C#g:member' },
              { kind: 'property', name: 'static s', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' }, releaseTag: 'none', canonicalReference: 'fixture!C#static s:member' },
            ],
          }))
  })

  it('Should_VerifyAReleaseTagATSDocCommentAndACanonicalReferenceAreCarriedIntoTheModel_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                '/**\n' +
                  ' * A documented widget.\n' +
                  ' * @remarks Built for testing.\n' +
                  ' * @beta\n' +
                  ' */\n' +
                  'export declare class Widget {\n' +
                  '  /**\n' +
                  '   * Adds a value.\n' +
                  '   * @param amount - how much to add\n' +
                  '   * @returns the new total\n' +
                  '   */\n' +
                  '  add(amount: number): number\n' +
                  '}\n' +
                  'export declare const plain: string\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            widget: itemOf(s_model, '.', 'Widget', 'class'),
            plain: itemOf(s_model, '.', 'plain', 'variable'),
          }).toMatchObject({
            widget: {
              releaseTag: 'beta',
              canonicalReference: 'fixture!Widget:class',
              docs: { summary: ['A documented widget.'], remarks: ['Built for testing.'] },
              members: [
                {
                  kind: 'method',
                  name: 'add',
                  canonicalReference: 'fixture!Widget#add:member',
                  signatures: [
                    {
                      parameters: [{ name: 'amount', description: 'how much to add' }],
                      returns: { kind: 'keyword', name: 'number' },
                    },
                  ],
                },
              ],
            },
            plain: { releaseTag: 'none', canonicalReference: 'fixture!plain:var' },
          }))
  })

  it('Should_VerifyASetAccessorModelsAsAWritablePropertyAndPrintsWithoutAReturnType_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export interface Readout {\n  set value(input: string)\n}\n' +
                  'export declare class Meter {\n  set value(input: string)\n}\n' +
                  'export declare type Boxed = { [K in "a"]: { set value(input: string) } }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            interface: itemOf(s_model, '.', 'Readout', 'interface'),
            class: itemOf(s_model, '.', 'Meter', 'class'),
            boxed: itemOf(s_model, '.', 'Boxed', 'typeAlias'),
          }).toMatchObject({
            interface: {
              kind: 'interface',
              members: [{ kind: 'property', name: 'value', optional: false, readonly: false, type: { kind: 'keyword', name: 'string' } }],
            },
            class: {
              kind: 'class',
              members: [{ kind: 'property', name: 'value', optional: false, readonly: false, type: { kind: 'keyword', name: 'string' } }],
            },
            boxed: { kind: 'typeAlias', type: { kind: 'text', text: '{ [K in "a"]: { set value(input: string) } }' } },
          }))
  })

  it('Should_VerifyAnUnnamedDefaultFunctionModelsTheSameDefaultItemAsANamedOne_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['named.d.ts', 'export default function format(x: number): string;\n'],
                ['unnamed.d.ts', 'export default function(x: number): string;\n'],
              ],
              [
                ['.', 'named.d.ts'],
                ['./unnamed', 'unnamed.d.ts'],
              ],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ unnamed: itemOf(s_model, './unnamed', 'default', 'function') }).toEqual({
            unnamed: itemOf(s_model, '.', 'default', 'function'),
          }))
  })

  it('Should_VerifyAnUnnamedDefaultClassModelsTheSameDefaultItemAsANamedOne_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['named.d.ts', 'export default class Widget {\n\tm(): void;\n}\n'],
                ['unnamed.d.ts', 'export default class {\n\tm(): void;\n}\n'],
              ],
              [
                ['.', 'named.d.ts'],
                ['./unnamed', 'unnamed.d.ts'],
              ],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ unnamed: itemOf(s_model, './unnamed', 'default', 'class') }).toEqual({
            unnamed: itemOf(s_model, '.', 'default', 'class'),
          }))
  })

  it('Should_VerifyAModuleThatListsItsExportsOffersOnlyTheNamesItLists_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['renamed.d.ts', 'declare const x: number\nexport { x as y }\n'],
                ['nothing.d.ts', 'declare const x: number\nexport {}\n'],
              ],
              [
                ['.', 'renamed.d.ts'],
                ['./nothing', 'nothing.d.ts'],
              ],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ renamed: itemNames(s_model, '.'), nothing: itemNames(s_model, './nothing') }).toEqual({
            renamed: ['y'],
            nothing: [],
          }))
  })

  it('Should_VerifyAModuleThatAssignsItsDefaultExportOffersNoOtherName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'declare const x: number\ndeclare const z: number\nexport default x\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            names: itemNames(s_model, '.'),
            default: itemOf(s_model, '.', 'default', 'variable'),
          }).toEqual({
            names: ['default'],
            default: {
              kind: 'variable',
              name: 'default',
              constant: true,
              type: { kind: 'keyword', name: 'number' },
              releaseTag: 'none',
              canonicalReference: 'fixture!default:var',
            },
          }))
  })

  it('Should_VerifyAModuleThatReExportsFromAnotherFileOffersOnlyThoseNames_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['star.d.ts', "export * from './b.js'\ndeclare const x: number\n"],
                ['named.d.ts', "export { q } from './b.js'\ndeclare const x: number\n"],
                ['namespace.d.ts', "export * as ns from './b.js'\ndeclare const x: number\n"],
                ['b.d.ts', 'export declare const q: number\n'],
              ],
              [
                ['.', 'star.d.ts'],
                ['./named', 'named.d.ts'],
                ['./namespace', 'namespace.d.ts'],
              ],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            star: itemNames(s_model, '.'),
            named: itemNames(s_model, './named'),
            namespace: itemNames(s_model, './namespace'),
          }).toEqual({ star: ['q'], named: ['q'], namespace: ['ns'] }))
  })

  it('Should_VerifyAModuleThatExportsDeclarationsOffersOnlyTheDeclarationsItExports_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['default.d.ts', 'export default class Widget {\n\tm(): void;\n}\ndeclare class Hidden {}\n'],
                ['declared.d.ts', 'export declare const y: number\ndeclare const z: number\n'],
              ],
              [
                ['.', 'default.d.ts'],
                ['./declared', 'declared.d.ts'],
              ],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            declared: itemNames(s_model, '.'),
            exported: itemNames(s_model, './declared'),
          }).toEqual({ declared: ['default'], exported: ['y'] }))
  })

  it('Should_VerifyAnInterfaceWithAnIndexACallAndAConstructSignatureKeepsAllThreeMembers_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
              declarations([
                ['index.d.ts', 'export interface Callable {\n  [key: string]: number\n  <A>(self: A): A\n  new (x: string): Callable\n}\n'],
              ]),
            ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'Callable', 'interface')).toMatchObject({
            kind: 'interface',
            name: 'Callable',
            members: [
              {
                kind: 'call',
                signature: {
                  typeParameters: [{ name: 'A' }],
                  parameters: [{ name: 'self', type: { kind: 'reference', name: 'A', args: [] }, optional: false, rest: false }],
                  returns: { kind: 'reference', name: 'A', args: [] },
                },
              },
              { kind: 'property', name: '[key: string]', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' } },
              {
                kind: 'method',
                name: 'new',
                optional: false,
                signatures: [
                  {
                    typeParameters: [],
                    parameters: [{ name: 'x', type: { kind: 'keyword', name: 'string' }, optional: false, rest: false }],
                    returns: { kind: 'reference', name: 'Callable', args: [] },
                  },
                ],
              },
            ],
          }))
  })

  it('Should_VerifyACallbackOrConstructableTypeNestedInAnotherTypeReadsAsTheCompilerWritesIt_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare const handlers: [cb: (x: number) => string, done?: () => void]\n' +
                  'export declare type Build = new (x: number) => object\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            handlers: itemOf(s_model, '.', 'handlers', 'variable'),
            build: itemOf(s_model, '.', 'Build', 'typeAlias'),
          }).toMatchObject({
            handlers: { type: { kind: 'text', text: '[cb: (x: number) => string, done?: () => void]' } },
            build: { type: { kind: 'text', text: 'new (x: number) => object' } },
          }))
  })

  it('Should_VerifyATypeTheStructureDoesNotDecomposeKeepsCanonicalTextAPredicateKeepingTheMeaningOfItsOwnSyntax_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export type Template = `a${string}`\n' +
                  'export type Predicate = (x: unknown) => x is string\n' +
                  'export type Assertion = (x: unknown) => asserts x is string\n' +
                  "export type Indexed = A['b']\n" +
                  'export type AbstractConstruct = abstract new () => object\n' +
                  'export type ConstructBesideProperty = { new (): object; p: number }\n' +
                  'export type IndexBesideProperty = { [k: string]: number; p: number }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            template: itemOf(s_model, '.', 'Template', 'typeAlias'),
            predicate: itemOf(s_model, '.', 'Predicate', 'typeAlias'),
            assertion: itemOf(s_model, '.', 'Assertion', 'typeAlias'),
            indexed: itemOf(s_model, '.', 'Indexed', 'typeAlias'),
            abstractConstruct: itemOf(s_model, '.', 'AbstractConstruct', 'typeAlias'),
            constructBesideProperty: itemOf(s_model, '.', 'ConstructBesideProperty', 'typeAlias'),
            indexBesideProperty: itemOf(s_model, '.', 'IndexBesideProperty', 'typeAlias'),
          }).toMatchObject({
            template: { kind: 'typeAlias', type: { kind: 'text', text: '`a${string}`' } },
            predicate: { type: { kind: 'function', signature: { typeParameters: [], parameters: [{ name: 'x', type: { kind: 'keyword', name: 'unknown' }, optional: false, rest: false }], returns: { kind: 'text', text: 'x is string' } } } },
            assertion: { type: { kind: 'function', signature: { typeParameters: [], parameters: [{ name: 'x', type: { kind: 'keyword', name: 'unknown' }, optional: false, rest: false }], returns: { kind: 'text', text: 'asserts x is string' } } } },
            indexed: { type: { kind: 'text', text: 'A["b"]' } },
            abstractConstruct: { type: { kind: 'text', text: 'abstract new () => object' } },
            constructBesideProperty: { type: { kind: 'text', text: '{ new (): object; p: number }' } },
            indexBesideProperty: { type: { kind: 'text', text: '{ [key: string]: number; p: number }' } },
          }))
  })

  it('Should_VerifyALocalAliasWhoseNameContainsDollarSignsKeepsItsNameWhereATextTypeNamesIt_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { T$$ as First, $$T as Second } from './a.js'\n" +
                  'export declare type M = { readonly [P in keyof First]: Second }\n',
              ],
              ['a.d.ts', 'export type T$$ = { readonly a: string }\nexport type $$T = { readonly b: number }\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            m: itemOf(s_model, '.', 'M', 'typeAlias'),
            locals: entryAt(s_model, '.').locals.map((local) => local.name),
          }).toMatchObject({
            m: { kind: 'typeAlias', type: { kind: 'text', text: '{ readonly [P in keyof T$$]: $$T }' } },
            locals: ['$$T', 'T$$'],
          }))
  })

  it('Should_VerifyADeclarationAFileKeepsHiddenIsAReferenceOfItsOwnNotTheExportedName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
              declarations([
                [
                  'index.d.ts',
                  "export { Item } from './item.js'\n" +
                    "export { make } from './make.js'\n" +
                    "export { a } from './a.js'\n" +
                    "export { b } from './b.js'\n",
                ],
                ['item.d.ts', 'export interface Item { readonly id: string }\n'],
                ['make.d.ts', 'interface Item { readonly other: number }\nexport declare function make(): Item\nexport {}\n'],
                ['a.d.ts', 'interface Opts { readonly a: string }\nexport declare function a(): Opts\nexport {}\n'],
                ['b.d.ts', 'interface Opts { readonly b: number }\nexport declare function b(): Opts\nexport {}\n'],
              ]),
            ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            exported: itemOf(s_model, '.', 'Item', 'interface'),
            make: itemOf(s_model, '.', 'make', 'function'),
            a: itemOf(s_model, '.', 'a', 'function'),
            b: itemOf(s_model, '.', 'b', 'function'),
          }).toMatchObject({
            exported: { kind: 'interface', name: 'Item' },
            make: { signatures: [{ returns: { kind: 'reference', name: 'Item_2', args: [] } }] },
            a: { signatures: [{ returns: { kind: 'reference', name: 'Opts', args: [] } }] },
            b: { signatures: [{ returns: { kind: 'reference', name: 'Opts_2', args: [] } }] },
          }))
  })

  it('Should_VerifyTwoFilesThatReExportEachOtherOfferEachOtherSExportsOnce_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['a.d.ts', "export * from './b.js'\nexport declare const a: string\n"],
                ['b.d.ts', "export * from './a.js'\nexport declare const b: number\n"],
              ],
              [['.', 'a.d.ts']],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            names: itemNames(s_model, '.'),
            a: itemOf(s_model, '.', 'a', 'variable'),
            b: itemOf(s_model, '.', 'b', 'variable'),
          }).toEqual({
            names: ['a', 'b'],
            a: { kind: 'variable', name: 'a', constant: true, type: { kind: 'keyword', name: 'string' }, releaseTag: 'none', canonicalReference: 'fixture!a:var' },
            b: { kind: 'variable', name: 'b', constant: true, type: { kind: 'keyword', name: 'number' }, releaseTag: 'none', canonicalReference: 'fixture!b:var' },
          }))
  })

  it('Should_VerifyAPackageWithTwoEntryPointsModelsEachEntryFromItsOwnFile_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations(
              [
                ['index.d.ts', 'export declare const main: string\n'],
                ['util.d.ts', 'export declare const helper: number\n'],
              ],
              [
                ['./util', 'util.d.ts'],
                ['.', 'index.d.ts'],
              ],
            ),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(s_model.entryPoints.map((entry) => ({ path: entry.path, names: entry.items.map((item) => item.name) }))).toEqual([
            { path: '.', names: ['main'] },
            { path: './util', names: ['helper'] },
          ]))
  })

  it('Should_VerifyATypeParameterDoesNotHideASameNamedTypeReachedInAnotherFile_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              ['index.d.ts', "import type * as ns from './x.js'\nexport declare function f<T>(): ns.T\n"],
              ['x.d.ts', 'export type T = { readonly a: string }\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(entryAt(s_model, '.').locals).toEqual([
            {
              kind: 'typeAlias',
              name: 'T',
              releaseTag: 'none',
              typeParameters: [],
              type: { kind: 'object', members: [{ kind: 'property', name: 'a', optional: false, readonly: true, type: { kind: 'keyword', name: 'string' } }] },
            },
          ]))
  })

  it('Should_VerifyAPrivateConstructorIsAMemberOfItsClassApartFromAPublicOne_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'export declare class Closed {\n  private constructor()\n}\nexport declare class Open {\n  constructor()\n}\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ closed: itemOf(s_model, '.', 'Closed', 'class'), open: itemOf(s_model, '.', 'Open', 'class') }).toMatchObject({
            closed: { members: [{ kind: 'method', name: 'private constructor', optional: false, signatures: [{ typeParameters: [], parameters: [] }] }] },
            open: { members: [{ kind: 'method', name: 'constructor', optional: false, signatures: [{ typeParameters: [], parameters: [] }] }] },
          }))
  })

  it('Should_VerifyAnIndexSignatureIsNamedByItsKeyTypeWhateverItsParameterSName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'export interface A {\n  [k: string]: number\n}\nexport type B = { [index: string]: number } & { readonly b: true }\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ a: itemOf(s_model, '.', 'A', 'interface'), b: itemOf(s_model, '.', 'B', 'typeAlias') }).toMatchObject({
            a: { members: [{ kind: 'property', name: '[key: string]', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' } }] },
            b: { type: { kind: 'intersection', members: expect.arrayContaining([{ kind: 'text', text: '{ [key: string]: number }' }]) } },
          }))
  })

  it('Should_VerifyAnInferredNameInsideAConditionalTypeReadsAsTheNameItBindsNotTheImportOrDeclarationItShadows_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { U } from 'pkg'\n" +
                  'interface V { readonly hidden: string }\n' +
                  'export type Elem<T> = T extends Array<infer U> ? U : never\n' +
                  'export type Pick2<T> = T extends Map<infer V, infer W> ? [V, W] : never\n' +
                  "export { V } from './v.js'\n",
              ],
              ['v.d.ts', 'export interface V { readonly exported: string }\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({
            elem: itemOf(s_model, '.', 'Elem', 'typeAlias'),
            pick2: itemOf(s_model, '.', 'Pick2', 'typeAlias'),
          }).toMatchObject({
            elem: { kind: 'typeAlias', type: { kind: 'text', text: 'T extends Array<infer U> ? U : never' } },
            pick2: { kind: 'typeAlias', type: { kind: 'text', text: 'T extends Map<infer V, infer W> ? [V, W] : never' } },
          }))
  })

  it('Should_VerifyAClassMemberCarriesItsRestrictedAccessStaticnessAndAbstractnessInItsName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([['index.d.ts', 'export declare abstract class C {\n  protected p: string\n  protected static q: number\n  abstract m(): void\n  protected abstract get n(): number\n  abstract x: string\n  abstract accessor a: number\n  get w(): number\n  protected set w(v: number)\n  private static z: number\n  public r: string\n  protected constructor()\n}\n']])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'C', 'class')).toMatchObject({
            kind: 'class', name: 'C', abstract: true, typeParameters: [], extends: [], implements: [],
            members: [
              { kind: 'property', name: 'abstract a', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' } },
              { kind: 'method', name: 'abstract m', optional: false, signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'void' } }] },
              { kind: 'property', name: 'abstract x', optional: false, readonly: false, type: { kind: 'keyword', name: 'string' } },
              { kind: 'property', name: 'protected abstract n', optional: false, readonly: true, type: { kind: 'keyword', name: 'number' } },
              { kind: 'method', name: 'protected constructor', optional: false, signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'any' } }] },
              { kind: 'property', name: 'protected p', optional: false, readonly: false, type: { kind: 'keyword', name: 'string' } },
              { kind: 'property', name: 'protected static q', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' } },
              { kind: 'property', name: 'protected w', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' } },
              { kind: 'property', name: 'r', optional: false, readonly: false, type: { kind: 'keyword', name: 'string' } },
              { kind: 'property', name: 'w', optional: false, readonly: true, type: { kind: 'keyword', name: 'number' } },
            ],
          }))
  })

  it('Should_VerifyAnExternalReExportAndANamespaceReExportRenderAsUpstreamImportsAndAliasLists_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              ['index.d.ts', "export { it } from '@pkg/vitest'\nexport * as Ns from './ns.js'\n"],
              ['ns.d.ts', 'export declare const A: number\n'],
            ]),
          ))
    const s_report = yield* (Effect.map(builtOf(s_declarations), (model) => FrontEnd.formatApiReport({ model, variant: 'complete' })))
    yield* (expect({
            reexportImport: s_report.includes("import { it } from '@pkg/vitest';"),
            reexportLine: s_report.includes('export { it };'),
            namespaceAlias: s_report.includes('export namespace Ns {\n    export { A };\n}'),
          }).toEqual({ reexportImport: true, reexportLine: true, namespaceAlias: true }))
  })
})
