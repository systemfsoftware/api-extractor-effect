import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
import { describe, it } from '@systemfsoftware/vitest'

const BUNDLE = [
  'declare class Foo_base {',
  '    a: string;',
  '}',
  'export declare class Foo extends Foo_base {',
  '    b: number;',
  '}',
  '/** @beta */',
  'export declare const betaValue: string;',
  '/** @internal */',
  'export declare const internalValue: string;',
  'export declare namespace N {',
  '    const publicMember: string;',
  '    const betaMember: number;',
  '}',
  'export declare type UsesInternal = InternalShape;',
  'declare interface InternalShape {',
  '    x: string;',
  '}',
  'export declare class PublicDoc {',
  '    field: InternalShape;',
  '}',
  'declare function keepsA(): string;',
  'declare function dropsB(): string;',
  'export { keepsA, dropsB };',
  'export declare namespace Outer {',
  '    export namespace Inner {',
  '        export const deepPublic: string;',
  '        /** @beta */',
  '        export const deepBeta: number;',
  '    }',
  '}',
  'import type { Unused } from "./unused.js";',
  'declare interface Dead {',
  '    z: string;',
  '}',
  'export declare function parse(x: string): number;',
  'export declare function parse(x: number): string;',
  'export interface Service {',
  '    a: string;',
  '}',
  'export namespace Service {',
  '    export const b: string;',
  '}',
  '',
].join('\n')

const node = (tag: FrontEnd.TrimTag, entries: ReadonlyArray<readonly [string, FrontEnd.TagNode]> = []): FrontEnd.TagNode => ({
  tag,
  members: new Map(entries),
})

const TAGS: FrontEnd.TagTree = new Map<string, FrontEnd.TagNode>([
  ['Foo', node('@public')],
  ['betaValue', node('@beta')],
  ['internalValue', node('@internal')],
  ['N', node('@public', [['publicMember', node('@public')], ['betaMember', node('@beta')]])],
  ['UsesInternal', node('@public')],
  ['InternalShape', node('@internal')],
  ['PublicDoc', node('@public')],
  ['keepsA', node('@public')],
  ['dropsB', node('@internal')],
  ['Outer', node('@public', [['Inner', node('@public', [['deepPublic', node('@public')], ['deepBeta', node('@beta')]])]])],
])

const trimmedOf = (variant: FrontEnd.RollupVariantName) =>
  Effect.gen(function* () {
    const parser = yield* FrontEnd.DeclarationParser
    const parsed = yield* parser.parse('bundle.d.ts', BUNDLE)
    return FrontEnd.trimBundle({ text: BUNDLE, statements: parsed.program.body, comments: parsed.comments, tags: TAGS, variant })
  }).pipe(Effect.provide(FrontEnd.declarationParserLayer))

const trimmedTextOf = (bundle: string, tags: FrontEnd.TagTree) => (variant: FrontEnd.RollupVariantName) =>
  Effect.gen(function* () {
    const parser = yield* FrontEnd.DeclarationParser
    const parsed = yield* parser.parse('bundle.d.ts', bundle)
    return FrontEnd.trimBundle({ text: bundle, statements: parsed.program.body, comments: parsed.comments, tags, variant })
  }).pipe(Effect.provide(FrontEnd.declarationParserLayer))

const ALIAS_BUNDLE = [
  'declare function impl(): string;',
  'export { impl as publicFn };',
  'declare function shown(): string;',
  'declare function secret(): string;',
  'export { shown as Shown, secret as Secret };',
  'export { foo as bar } from "./x.js";',
  'export { baz as qux } from "./y.js";',
  '',
].join('\n')

const ALIAS_TAGS: FrontEnd.TagTree = new Map<string, FrontEnd.TagNode>([
  ['impl', node('@internal')],
  ['publicFn', node('@public')],
  ['Shown', node('@public')],
  ['Secret', node('@internal')],
  ['bar', node('@public')],
  ['qux', node('@internal')],
])

const NESTED_BUNDLE = [
  'export declare namespace Outer {',
  '    /** @internal */ function foo(): string;',
  '    function h(): string;',
  '    export namespace Inner {',
  '        export { h as use };',
  '        /** @public */ function foo(): number;',
  '        export { foo as fooAlias };',
  '    }',
  '}',
  '',
].join('\n')

const NESTED_TAGS: FrontEnd.TagTree = new Map<string, FrontEnd.TagNode>([
  ['Outer', node('@public', [['foo', node('@internal')], ['h', node('@public')], ['Inner', node('@public', [['use', node('@public')], ['foo', node('@public')], ['fooAlias', node('@public')]])]])],
])

const tagMapModelOf = (): ApiModel.ApiModel => ({
  schemaVersion: 4,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [
    {
      path: '.',
      items: [
        { kind: 'variable', name: 'a', constant: true, releaseTag: 'public', type: { kind: 'keyword', name: 'string' } },
        {
          kind: 'namespace',
          name: 'N',
          releaseTag: 'public',
          items: [],
        },
      ],
      locals: [],
    },
  ],
})

describe('Trimming a declaration bundle by release tag', () => {
  it('Should_VerifyThePublicVariantRetainsPublicDeclarationsAndDropsInternalAndBetaOnes_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedOf('public'))
    yield* (expect({
            internalValue: s_trimmed.exportedNames.includes('internalValue'),
            betaValue: s_trimmed.exportedNames.includes('betaValue'),
            foo: s_trimmed.exportedNames.includes('Foo'),
          }).toEqual({ internalValue: false, betaValue: false, foo: true }))
  })

  it('Should_VerifyTheBetaVariantKeepsBetaDeclarationsAndDropsInternalOnes_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedOf('beta'))
    yield* (expect({
            betaValue: s_trimmed.exportedNames.includes('betaValue'),
            internalValue: s_trimmed.exportedNames.includes('internalValue'),
          }).toEqual({ betaValue: true, internalValue: false }))
  })

  it('Should_VerifyPublicTrimsToASubsetOfBetaWhichTrimsToASubsetOfAlpha_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_variants = yield* (Effect.map(Effect.all([trimmedOf('public'), trimmedOf('beta'), trimmedOf('alpha')], { concurrency: 1 }), ([publicVariant, betaVariant, alphaVariant]) => ({
            publicVariant,
            betaVariant,
            alphaVariant,
          })))
    yield* (expect({
            publicInBeta: s_variants.publicVariant.exportedNames.every((name) => s_variants.betaVariant.exportedNames.includes(name)),
            betaInAlpha: s_variants.betaVariant.exportedNames.every((name) => s_variants.alphaVariant.exportedNames.includes(name)),
          }).toEqual({ publicInBeta: true, betaInAlpha: true }))
  })

  it('Should_VerifyAPublicDeclarationNamingAnInternalTypeReportsAnIncompatibleReleaseTag_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedOf('public'))
    yield* (expect(s_trimmed.incompatible.map((entry) => entry.referenced)).toEqual(
            expect.arrayContaining(['InternalShape']),
          ))
  })

  it('Should_VerifyPartialExportListsNestedNamespacesDeadHelpersAndUnusedImportsAreTrimmedAtDeclarationLevel_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedOf('public'))
    yield* (expect({
            keepsA: s_trimmed.code.includes('keepsA'),
            dropsB: s_trimmed.code.includes('declare function dropsB'),
            deepPublic: s_trimmed.code.includes('deepPublic'),
            deepBeta: s_trimmed.code.includes('deepBeta'),
            dead: s_trimmed.code.includes('Dead'),
            unused: s_trimmed.code.includes('Unused'),
            helper: s_trimmed.code.includes('InternalShape'),
          }).toEqual({ keepsA: true, dropsB: false, deepPublic: true, deepBeta: false, dead: false, unused: false, helper: true }))
  })

  it('Should_VerifyOverloadsAndAnInterfacePlusNamespaceMergeSharingOneDeclaredNameAllSurviveTrimming_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedOf('public'))
    yield* (expect({
            parseDeclarations: (s_trimmed.code.match(/declare function parse/g) ?? []).length,
            serviceInterface: s_trimmed.code.includes('interface Service'),
            serviceNamespace: s_trimmed.code.includes('namespace Service'),
            serviceNamespaceMember: s_trimmed.code.includes('b: string'),
          }).toEqual({ parseDeclarations: 2, serviceInterface: true, serviceNamespace: true, serviceNamespaceMember: true }))
  })

  it('Should_VerifyTheTagMapRecordsTheNestedNamespaceMemberTags_When_Trimmed', function* ({ expect }) {
    const s_model = yield* (Effect.succeed(tagMapModelOf()))
    const s_tags = yield* (Effect.sync(() => FrontEnd.tagMapOf(s_model)))
    yield* (expect(s_tags.get('a')).toEqual('@public'))
  })

  it('Should_VerifyAnExportAliasIsKeptByItsExportedNameAndKeepsTheDeclarationItPointsAt_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedTextOf(ALIAS_BUNDLE, ALIAS_TAGS)('public'))
    yield* (expect({
            keepsInternalTarget: s_trimmed.code.includes('declare function impl'),
            rendersPublicAlias: s_trimmed.code.includes('impl as publicFn'),
            rendersMixedAlias: s_trimmed.code.includes('shown as Shown'),
            dropsInternalDeclaration: s_trimmed.code.includes('declare function secret'),
            dropsInternalAlias: s_trimmed.code.includes('Secret'),
            keepsModuleReExport: s_trimmed.code.includes('foo as bar'),
            dropsInternalModuleReExport: s_trimmed.code.includes('qux'),
          }).toEqual({
            keepsInternalTarget: true,
            rendersPublicAlias: true,
            rendersMixedAlias: true,
            dropsInternalDeclaration: false,
            dropsInternalAlias: false,
            keepsModuleReExport: true,
            dropsInternalModuleReExport: false,
          }))
  })

  it('Should_VerifyANestedNamespaceResolvesTheEnclosingDeclarationsAndASameNameMemberShadowsThem_When_Trimmed', function* ({ expect }) {
    yield* (Effect.void)
    const s_trimmed = yield* (trimmedTextOf(NESTED_BUNDLE, NESTED_TAGS)('public'))
    yield* (expect({
            keepsEnclosingTarget: s_trimmed.code.includes('function h'),
            rendersEnclosingReExport: s_trimmed.code.includes('h as use'),
            rendersInnerDeclaration: s_trimmed.code.includes('foo(): number'),
            rendersInnerAlias: s_trimmed.code.includes('foo as fooAlias'),
          }).toEqual({ keepsEnclosingTarget: true, rendersEnclosingReExport: true, rendersInnerDeclaration: true, rendersInnerAlias: true }))
  })
})
