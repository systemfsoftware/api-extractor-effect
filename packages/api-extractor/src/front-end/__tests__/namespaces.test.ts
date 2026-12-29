import { ApiModel } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
import { builtOf, declarations, itemOf } from '../../__tests__/declarations.js'
import { describe, it } from '@systemfsoftware/vitest'

const namespaceItemsOf = (item: ApiModel.ApiItem): ReadonlyArray<ApiModel.ApiItem> => (item.kind === 'namespace' ? [...item.items] : [])

describe('Building the namespaces of a package API model', () => {
  it('Should_VerifyAFileReExportedUnderANamespaceBecomesANamespaceItem_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              ['index.d.ts', "export * as ns from './ns.js'\n"],
              ['ns.d.ts', 'export declare const inner: string\n'],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'ns', 'namespace')).toMatchObject({
            kind: 'namespace',
            name: 'ns',
            items: [{ kind: 'variable', name: 'inner', constant: true, type: { kind: 'keyword', name: 'string' } }],
          }))
  })

  it('Should_VerifyANamespaceOrEnumDeclaredTwiceIsOneItemHoldingEveryMember_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare namespace N { const a: number }\nexport declare namespace N { const b: string }\nexport declare enum E { A = 1 }\nexport declare enum E { B = 2 }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ namespace: itemOf(s_model, '.', 'N', 'namespace'), enumeration: itemOf(s_model, '.', 'E', 'enum') }).toMatchObject({
            namespace: {
              kind: 'namespace',
              name: 'N',
              items: [
                { kind: 'variable', name: 'a', constant: true, type: { kind: 'keyword', name: 'number' } },
                { kind: 'variable', name: 'b', constant: true, type: { kind: 'keyword', name: 'string' } },
              ],
            },
            enumeration: { kind: 'enum', name: 'E', const: false, members: [{ name: 'A', value: '1' }, { name: 'B', value: '2' }] },
          }))
  })

  it('Should_VerifyANamespaceOrEnumDeclaredTwiceInsideANamespaceBodyIsOneItemHoldingEveryMember_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare namespace N { namespace M { const a: number } }\n' +
                  'export declare namespace N { namespace M { const b: string } }\n' +
                  'export declare namespace N { enum E { A = 1 } }\n' +
                  'export declare namespace N { enum E { B = 2 } }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'N', 'namespace')).toMatchObject({
            kind: 'namespace',
            name: 'N',
            items: [
              { kind: 'enum', name: 'E', const: false, members: [{ name: 'A', value: '1' }, { name: 'B', value: '2' }] },
              {
                kind: 'namespace',
                name: 'M',
                items: [
                  { kind: 'variable', name: 'a', constant: true, type: { kind: 'keyword', name: 'number' } },
                  { kind: 'variable', name: 'b', constant: true, type: { kind: 'keyword', name: 'string' } },
                ],
              },
            ],
          }))
  })

  it('Should_VerifyANamespaceExportedFromInsideANamespaceBodyIsAnItemOfItMergedWhenDeclaredTwice_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                'export declare namespace N { export namespace M { const a: number } }\n' +
                  'export declare namespace N { export namespace M { const b: string } }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'N', 'namespace')).toMatchObject({
            kind: 'namespace',
            name: 'N',
            items: [
              {
                kind: 'namespace',
                name: 'M',
                items: [
                  { kind: 'variable', name: 'a', constant: true, type: { kind: 'keyword', name: 'number' } },
                  { kind: 'variable', name: 'b', constant: true, type: { kind: 'keyword', name: 'string' } },
                ],
              },
            ],
          }))
  })

  it('Should_VerifyANameDeclaredInANamespaceBodyRefersToThatDeclarationInsideTheBodyNotToAnImportOfTheSameName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { A } from 'pkg'\n" +
                  'export declare namespace N { interface A { y: number } function f(): A }\n' +
                  'export declare const g: A\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect({ n: itemOf(s_model, '.', 'N', 'namespace'), g: itemOf(s_model, '.', 'g', 'variable') }).toMatchObject({
            n: {
              kind: 'namespace',
              name: 'N',
              items: [
                {
                  kind: 'interface',
                  name: 'A',
                  typeParameters: [],
                  extends: [],
                  members: [{ kind: 'property', name: 'y', optional: false, readonly: false, type: { kind: 'keyword', name: 'number' } }],
                },
                { kind: 'function', name: 'f', signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'reference', name: 'A', args: [] } }] },
              ],
            },
            g: { kind: 'variable', name: 'g', constant: true, type: { kind: 'reference', name: 'A', module: 'pkg', args: [] } },
          }))
  })

  it('Should_VerifyATypeofQueryAndAClassHeritageReadTheNamesANamespaceBodyDeclaresAsValues_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([[
              'index.d.ts',
              "import { A, B } from 'pkg'\nexport declare namespace N {\n  const A: new () => object\n  interface B { b: string }\n  type OfA = typeof A\n  type OfB = typeof B\n  class C extends A {}\n}\n",
            ]])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (() => {
          const items = namespaceItemsOf(itemOf(s_model, '.', 'N', 'namespace'))
          const named = (name: string) => items.filter((item) => item.name === name)
          return expect({
            ofA: named('OfA'),
            ofB: named('OfB'),
            classC: named('C'),
          }).toMatchObject({
            ofA: [{ kind: 'typeAlias', typeParameters: [], type: { kind: 'text', text: 'typeof A' } }],
            ofB: [{ kind: 'typeAlias', typeParameters: [], type: { kind: 'text', text: 'typeof import("pkg").B' } }],
            classC: [{ kind: 'class', extends: [{ kind: 'reference', name: 'A', args: [] }] }],
          })
        })()
  })

  it('Should_VerifyAClassOrEnumOneBlockOfAMergedNamespaceDeclaresIsReadInBothSpacesFromTheOtherBlock_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(declarations([[
              'index.d.ts',
              "import { C, E } from 'pkg'\nexport declare namespace N {\n  class C {}\n  enum E { A = 1 }\n}\nexport declare namespace N {\n  type OfC = C\n  type QueryC = typeof C\n  type OfE = E\n  type QueryE = typeof E\n}\n",
            ]])))
    const s_model = yield* (builtOf(s_declarations))
    yield* (() => {
          const items = namespaceItemsOf(itemOf(s_model, '.', 'N', 'namespace'))
          const named = (name: string) => items.filter((item) => item.name === name)
          return expect({
            ofC: named('OfC'),
            queryC: named('QueryC'),
            ofE: named('OfE'),
            queryE: named('QueryE'),
          }).toMatchObject({
            ofC: [{ kind: 'typeAlias', typeParameters: [], type: { kind: 'reference', name: 'C', args: [] } }],
            queryC: [{ kind: 'typeAlias', typeParameters: [], type: { kind: 'text', text: 'typeof C' } }],
            ofE: [{ kind: 'typeAlias', typeParameters: [], type: { kind: 'reference', name: 'E', args: [] } }],
            queryE: [{ kind: 'typeAlias', typeParameters: [], type: { kind: 'text', text: 'typeof E' } }],
          })
        })()
  })

  it('Should_VerifyANamespaceBodyValueDoesNotShadowAnImportedTypeOfTheSameName_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([
              [
                'index.d.ts',
                "import type { A } from 'pkg'\n" +
                  'export declare namespace N { const A: number; function f(): A }\n',
              ],
            ]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'N', 'namespace')).toMatchObject({
            kind: 'namespace',
            name: 'N',
            items: [
              { kind: 'variable', name: 'A', constant: true, type: { kind: 'keyword', name: 'number' } },
              {
                kind: 'function',
                name: 'f',
                signatures: [
                  { typeParameters: [], parameters: [], returns: { kind: 'reference', name: 'A', module: 'pkg', args: [] } },
                ],
              },
            ],
          }))
  })

  it('Should_VerifyATypeReachedThroughANamespaceTheFileKeepsHiddenReadsAsTheFileWritesIt_When_Built', function* ({ expect }) {
    const s_declarations = yield* (Effect.succeed(
            declarations([['index.d.ts', 'declare namespace C { interface Inner { readonly a: string } }\nexport type X = C.Inner\nexport {}\n']]),
          ))
    const s_model = yield* (builtOf(s_declarations))
    yield* (expect(itemOf(s_model, '.', 'X', 'typeAlias')).toMatchObject({
            kind: 'typeAlias',
            name: 'X',
            typeParameters: [],
            type: { kind: 'reference', name: 'C.Inner', args: [] },
          }))
  })
})
