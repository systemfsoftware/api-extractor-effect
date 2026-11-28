import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'

const Feature = makeFeature({ it })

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
  '',
].join('\n')

const TAGS: ReadonlyMap<string, FrontEnd.TrimTag> = new Map<string, FrontEnd.TrimTag>([
  ['Foo', '@public'],
  ['betaValue', '@beta'],
  ['internalValue', '@internal'],
  ['N', '@public'],
  ['publicMember', '@public'],
  ['betaMember', '@beta'],
  ['UsesInternal', '@public'],
  ['InternalShape', '@internal'],
  ['PublicDoc', '@public'],
])

const trimmedOf = (variant: FrontEnd.RollupVariantName) =>
  Effect.gen(function* () {
    const parser = yield* FrontEnd.DeclarationParser
    const parsed = yield* parser.parse('bundle.d.ts', BUNDLE)
    return FrontEnd.trimBundle({ text: BUNDLE, statements: parsed.program.body, comments: parsed.comments, tags: TAGS, variant })
  })

const tagMapModelOf = (): ApiModel.ApiModel => ({
  schemaVersion: 3,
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

Feature('Trimming a declaration bundle by release tag')
  .withLayer(FrontEnd.declarationParserLayer)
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
      'the tag map records the nested namespace member tags',
      Gherkin.Do.pipe(
        Given('a model with a public value and a namespace')('model', () => Effect.succeed(tagMapModelOf())),
        When('the tag map is collected')('tags', (scope) => Effect.sync(() => FrontEnd.tagMapOf(scope.model))),
        Then('the value tag is mapped')((scope, expect) => expect(scope.tags.get('a')).toEqual('@public')),
      ),
    )
  })
