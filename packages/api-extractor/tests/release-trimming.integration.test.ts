import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect, FileSystem, Layer, Path } from 'effect'
import { jsonText } from './__fixtures__/json-text.js'

const Feature = makeFeature({ it })

const emitters = Layer.mergeAll(FrontEnd.isolatedEmitterLayer, FrontEnd.compilerEmitterLayer).pipe(
  Layer.provideMerge(FrontEnd.operatingSystemFiles),
  Layer.provideMerge(Layer.mergeAll(FrontEnd.declarationParserLayer, NodeServices.layer)),
)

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

const readBundleOf = (bundle: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'trimming-bundle-' })
    const target = path.join(root, 'bundle.d.ts')
    yield* fileSystem.writeFileString(target, bundle)
    return yield* fileSystem.readFileString(target)
  })

const trimmedOf = (variant: FrontEnd.RollupVariantName) =>
  Effect.gen(function* () {
    const parser = yield* FrontEnd.DeclarationParser
    const text = yield* readBundleOf(BUNDLE)
    const parsed = yield* parser.parse('bundle.d.ts', text)
    return FrontEnd.trimBundle({ text, statements: parsed.program.body, comments: parsed.comments, tags: TAGS, variant })
  })

const trimmedTextOf = (bundle: string, tags: FrontEnd.TagTree) => (variant: FrontEnd.RollupVariantName) =>
  Effect.gen(function* () {
    const parser = yield* FrontEnd.DeclarationParser
    const text = yield* readBundleOf(bundle)
    const parsed = yield* parser.parse('bundle.d.ts', text)
    return FrontEnd.trimBundle({ text, statements: parsed.program.body, comments: parsed.comments, tags, variant })
  })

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

const taggedPackageOf = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'trimming-tagged-' })
  yield* fileSystem.makeDirectory(path.join(root, 'src'))
  yield* fileSystem.writeFileString(
    path.join(root, 'package.json'),
    jsonText({ name: 'tagged', version: '1.0.0', exports: { '.': { [FrontEnd.FAMILY_SOURCE_CONDITION]: './src/mod.ts' } } }),
  )
  yield* fileSystem.writeFileString(
    path.join(root, 'src', 'mod.ts'),
    "/** @public */\nexport const a: string = 'x'\nexport namespace N {\n  export const inner: string = 'y'\n}\n",
  )
  return root
})


Feature('Trimming a declaration bundle by release tag')
  .withLayer(emitters)
  .live('bundles and tagged packages are written to and read from a real temporary directory')
  .body(({ scenario }) => {
    scenario(
      'the public variant retains public declarations and drops internal and beta ones',
      Gherkin.Do.pipe(
        Given('a bundle with public, beta and internal declarations')('nothing', () => Effect.void),
        When('the public variant is trimmed')('trimmed', () => trimmedOf('public')),
        Then('the internal and beta names are absent and the public names remain')((scope, expect) =>
          expect({
            internalValue: scope.trimmed.exportedNames.includes('internalValue'),
            betaValue: scope.trimmed.exportedNames.includes('betaValue'),
            foo: scope.trimmed.exportedNames.includes('Foo'),
          }).toEqual({ internalValue: false, betaValue: false, foo: true })),
      ),
    )

    scenario(
      'the beta variant keeps beta declarations and drops internal ones',
      Gherkin.Do.pipe(
        Given('a bundle with public, beta and internal declarations')('nothing', () => Effect.void),
        When('the beta variant is trimmed')('trimmed', () => trimmedOf('beta')),
        Then('the beta name remains and the internal name is gone')((scope, expect) =>
          expect({
            betaValue: scope.trimmed.exportedNames.includes('betaValue'),
            internalValue: scope.trimmed.exportedNames.includes('internalValue'),
          }).toEqual({ betaValue: true, internalValue: false })),
      ),
    )

    scenario(
      'public trims to a subset of beta, which trims to a subset of alpha',
      Gherkin.Do.pipe(
        Given('a bundle with public, beta and internal declarations')('nothing', () => Effect.void),
        When('each variant is trimmed')('variants', () =>
          Effect.map(Effect.all([trimmedOf('public'), trimmedOf('beta'), trimmedOf('alpha')], { concurrency: 1 }), ([publicVariant, betaVariant, alphaVariant]) => ({
            publicVariant,
            betaVariant,
            alphaVariant,
          })),
        ),
        Then('each smaller variant exports a subset of the larger one')((scope, expect) =>
          expect({
            publicInBeta: scope.variants.publicVariant.exportedNames.every((name) => scope.variants.betaVariant.exportedNames.includes(name)),
            betaInAlpha: scope.variants.betaVariant.exportedNames.every((name) => scope.variants.alphaVariant.exportedNames.includes(name)),
          }).toEqual({ publicInBeta: true, betaInAlpha: true })),
      ),
    )

    scenario(
      'a public declaration naming an internal type reports an incompatible release tag',
      Gherkin.Do.pipe(
        Given('a bundle whose public class references an internal shape')('nothing', () => Effect.void),
        When('the public variant is trimmed')('trimmed', () => trimmedOf('public')),
        Then('the incompatible reference is reported')((scope, expect) =>
          expect(scope.trimmed.incompatible.map((entry) => entry.referenced)).toEqual(
            expect.arrayContaining(['InternalShape']),
          )),
      ),
    )

    scenario(
      'partial export lists, nested namespaces, dead helpers and unused imports are trimmed at declaration level',
      Gherkin.Do.pipe(
        Given('a bundle with a partial export list, nested namespace and dead declarations')('nothing', () => Effect.void),
        When('the public variant is trimmed')('trimmed', () => trimmedOf('public')),
        Then('only the visible specifier, nested member and reachable helper remain')((scope, expect) =>
          expect({
            keepsA: scope.trimmed.code.includes('keepsA'),
            dropsB: scope.trimmed.code.includes('declare function dropsB'),
            deepPublic: scope.trimmed.code.includes('deepPublic'),
            deepBeta: scope.trimmed.code.includes('deepBeta'),
            dead: scope.trimmed.code.includes('Dead'),
            unused: scope.trimmed.code.includes('Unused'),
            helper: scope.trimmed.code.includes('InternalShape'),
          }).toEqual({ keepsA: true, dropsB: false, deepPublic: true, deepBeta: false, dead: false, unused: false, helper: true })),
      ),
    )

    scenario(
      'overloads and an interface plus namespace merge sharing one declared name all survive trimming',
      Gherkin.Do.pipe(
        Given('a bundle with two parse overloads and an interface plus namespace Service')('nothing', () => Effect.void),
        When('the public variant is trimmed')('trimmed', () => trimmedOf('public')),
        Then('both overload signatures and both merged declarations remain')((scope, expect) =>
          expect({
            parseDeclarations: (scope.trimmed.code.match(/declare function parse/g) ?? []).length,
            serviceInterface: scope.trimmed.code.includes('interface Service'),
            serviceNamespace: scope.trimmed.code.includes('namespace Service'),
            serviceNamespaceMember: scope.trimmed.code.includes('b: string'),
          }).toEqual({ parseDeclarations: 2, serviceInterface: true, serviceNamespace: true, serviceNamespaceMember: true })),
      ),
    )

    scenario(
      'the tag map records the nested namespace member tags',
      Gherkin.Do.pipe(
        Given('a package whose public value and namespace are analysed from disk')('packageRoot', () => taggedPackageOf),
        When('the tag map is collected from its model')('tags', (scope) =>
          Effect.map(
            Effect.flatMap(FrontEnd.readPackage({ packageRoot: scope.packageRoot }), FrontEnd.analyse),
            (analysis) => FrontEnd.tagMapOf(analysis.model),
          )),
        Then('the value tag is mapped')((scope, expect) => expect(scope.tags.get('a')).toEqual('@public')),
      ),
    )

    scenario(
      'an export alias is kept by its exported name and keeps the declaration it points at',
      Gherkin.Do.pipe(
        Given('a bundle with a public alias of an internal function, a mixed specifier list and two module re-exports')('nothing', () => Effect.void),
        When('the public variant is trimmed')('trimmed', () => trimmedTextOf(ALIAS_BUNDLE, ALIAS_TAGS)('public')),
        Then('the public aliases and their targets remain, and internal names do not leak')((scope, expect) =>
          expect({
            keepsInternalTarget: scope.trimmed.code.includes('declare function impl'),
            rendersPublicAlias: scope.trimmed.code.includes('impl as publicFn'),
            rendersMixedAlias: scope.trimmed.code.includes('shown as Shown'),
            dropsInternalDeclaration: scope.trimmed.code.includes('declare function secret'),
            dropsInternalAlias: scope.trimmed.code.includes('Secret'),
            keepsModuleReExport: scope.trimmed.code.includes('foo as bar'),
            dropsInternalModuleReExport: scope.trimmed.code.includes('qux'),
          }).toEqual({
            keepsInternalTarget: true,
            rendersPublicAlias: true,
            rendersMixedAlias: true,
            dropsInternalDeclaration: false,
            dropsInternalAlias: false,
            keepsModuleReExport: true,
            dropsInternalModuleReExport: false,
          })),
      ),
    )

    scenario(
      'a nested namespace resolves the enclosing declarations and a same-name member shadows them',
      Gherkin.Do.pipe(
        Given('a namespace whose inner namespace re-exports an enclosing function and declares its own foo')('nothing', () => Effect.void),
        When('the public variant is trimmed')('trimmed', () => trimmedTextOf(NESTED_BUNDLE, NESTED_TAGS)('public')),
        Then('the enclosing re-export and the inner declaration survive')((scope, expect) =>
          expect({
            keepsEnclosingTarget: scope.trimmed.code.includes('function h'),
            rendersEnclosingReExport: scope.trimmed.code.includes('h as use'),
            rendersInnerDeclaration: scope.trimmed.code.includes('foo(): number'),
            rendersInnerAlias: scope.trimmed.code.includes('foo as fooAlias'),
          }).toEqual({ keepsEnclosingTarget: true, rendersEnclosingReExport: true, rendersInnerDeclaration: true, rendersInnerAlias: true })),
      ),
    )

  })
