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
  it('Should_KeepPublicDeclarationsAndDropInternalAndBeta_When_TrimmedToPublic', function* ({ expect }) {
    const trimmed = yield* trimmedOf('public')
    yield* expect({
            internalValue: trimmed.exportedNames.includes('internalValue'),
            betaValue: trimmed.exportedNames.includes('betaValue'),
            foo: trimmed.exportedNames.includes('Foo'),
          }).toEqual({ internalValue: false, betaValue: false, foo: true })
  })

  it('Should_KeepBetaDeclarationsAndDropInternal_When_TrimmedToBeta', function* ({ expect }) {
    const trimmed = yield* trimmedOf('beta')
    yield* expect({
            betaValue: trimmed.exportedNames.includes('betaValue'),
            internalValue: trimmed.exportedNames.includes('internalValue'),
          }).toEqual({ betaValue: true, internalValue: false })
  })

  it('Should_NestTheTrimmedVariants_When_TrimmingPublicBetaAndAlpha', function* ({ expect }) {
    const variants = yield* Effect.map(
      Effect.all([trimmedOf('public'), trimmedOf('beta'), trimmedOf('alpha')], { concurrency: 1 }),
      ([publicVariant, betaVariant, alphaVariant]) => ({
            publicVariant,
            betaVariant,
            alphaVariant,
          }))
    yield* expect({
            publicInBeta: variants.publicVariant.exportedNames.every((name) => variants.betaVariant.exportedNames.includes(name)),
            betaInAlpha: variants.betaVariant.exportedNames.every((name) => variants.alphaVariant.exportedNames.includes(name)),
          }).toEqual({ publicInBeta: true, betaInAlpha: true })
  })

  it('Should_ReportAnIncompatibleReleaseTag_When_PublicDeclarationNamesAnInternalType', function* ({ expect }) {
    const trimmed = yield* trimmedOf('public')
    yield* expect(trimmed.incompatible.map((entry) => entry.referenced)).toEqual(
            expect.arrayContaining(['InternalShape']),
          )
  })

  it('Should_TrimPartialExportListsNestedNamespacesDeadHelpersAndUnusedImports_When_TrimmedToPublic', function* ({ expect }) {
    const trimmed = yield* trimmedOf('public')
    yield* expect({
            keepsA: trimmed.code.includes('keepsA'),
            dropsB: trimmed.code.includes('declare function dropsB'),
            deepPublic: trimmed.code.includes('deepPublic'),
            deepBeta: trimmed.code.includes('deepBeta'),
            dead: trimmed.code.includes('Dead'),
            unused: trimmed.code.includes('Unused'),
            helper: trimmed.code.includes('InternalShape'),
          }).toEqual({ keepsA: true, dropsB: false, deepPublic: true, deepBeta: false, dead: false, unused: false, helper: true })
  })

  it('Should_KeepOverloadsAndAMergedInterfaceAndNamespace_When_TrimmingPublic', function* ({ expect }) {
    const trimmed = yield* trimmedOf('public')
    yield* expect({
            parseDeclarations: [...trimmed.code.matchAll(/declare function parse/g)].length,
            serviceInterface: trimmed.code.includes('interface Service'),
            serviceNamespace: trimmed.code.includes('namespace Service'),
            serviceNamespaceMember: trimmed.code.includes('b: string'),
          }).toEqual({ parseDeclarations: 2, serviceInterface: true, serviceNamespace: true, serviceNamespaceMember: true })
  })

  it('Should_RecordNestedNamespaceMemberTags_When_BuildingTheTagMap', function* ({ expect }) {
    const model = tagMapModelOf()
    const tags = FrontEnd.tagMapOf(model)
    yield* expect(tags.get('a')).toEqual('@public')
  })

  it('Should_KeepAnExportAliasByItsExportedNameAndItsTarget_When_TrimmedToPublic', function* ({ expect }) {
    const trimmed = yield* trimmedTextOf(ALIAS_BUNDLE, ALIAS_TAGS)('public')
    yield* expect({
            keepsInternalTarget: trimmed.code.includes('declare function impl'),
            rendersPublicAlias: trimmed.code.includes('impl as publicFn'),
            rendersMixedAlias: trimmed.code.includes('shown as Shown'),
            dropsInternalDeclaration: trimmed.code.includes('declare function secret'),
            dropsInternalAlias: trimmed.code.includes('Secret'),
            keepsModuleReExport: trimmed.code.includes('foo as bar'),
            dropsInternalModuleReExport: trimmed.code.includes('qux'),
          }).toEqual({
            keepsInternalTarget: true,
            rendersPublicAlias: true,
            rendersMixedAlias: true,
            dropsInternalDeclaration: false,
            dropsInternalAlias: false,
            keepsModuleReExport: true,
            dropsInternalModuleReExport: false,
          })
  })

  it('Should_ResolveEnclosingNamespaceDeclarationsAndShadowSameNameMembers_When_TrimmedToPublic', function* ({ expect }) {
    const trimmed = yield* trimmedTextOf(NESTED_BUNDLE, NESTED_TAGS)('public')
    yield* expect({
            keepsEnclosingTarget: trimmed.code.includes('function h'),
            rendersEnclosingReExport: trimmed.code.includes('h as use'),
            rendersInnerDeclaration: trimmed.code.includes('foo(): number'),
            rendersInnerAlias: trimmed.code.includes('foo as fooAlias'),
          }).toEqual({ keepsEnclosingTarget: true, rendersEnclosingReExport: true, rendersInnerDeclaration: true, rendersInnerAlias: true })
  })
})
