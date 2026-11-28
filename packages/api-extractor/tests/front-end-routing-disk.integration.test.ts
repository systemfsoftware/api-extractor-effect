import { NodeServices } from '@effect/platform-node'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer, Path } from 'effect'

const Feature = makeFeature({ it })

const emitters = Layer.mergeAll(FrontEnd.isolatedEmitterLayer, FrontEnd.compilerEmitterLayer).pipe(
  Layer.provideMerge(FrontEnd.operatingSystemFiles),
  Layer.provideMerge(Layer.mergeAll(FrontEnd.declarationParserLayer, NodeServices.layer)),
)

const fixtureRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('./__fixtures__/isolated-package', import.meta.url)), (root) => path.resolve(root)))

const packageRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('..', import.meta.url)), (root) => path.resolve(root)))

Feature('A package is routed to the front-end its declarations allow')
  .withLayer(emitters)
  .live('the emitters read real package files from disk')
  .body(({ scenario }) => {
    scenario(
      'this repository package is declined by isolated declarations under oxc-transform 0.160 and the compiler fallback yields the same version 2 model',
      Gherkin.Do.pipe(
        Given('a committed isolatedDeclarations-clean fixture package')('source', () => Effect.flatMap(fixtureRoot, (root) => FrontEnd.readPackage({ packageRoot: root }))),
        When('the engine analyses it')('analysis', (scope) => FrontEnd.analyse(scope.source)),
        Then('it took the compiler fallback and the model round-trips through the version 2 schema')((scope, expect) =>
          expect({
            route: scope.analysis.route._tag,
            producer: scope.analysis.model.producer.declarations,
            entryPoints: scope.analysis.model.entryPoints.map((entry) => entry.path),
            exports: scope.analysis.model.entryPoints.flatMap((entry) => entry.items.map((item) => `${item.kind}:${item.name}`)),
            decoded: ApiModel.decode(ApiModel.encode(scope.analysis.model)),
          }).toEqual({
            route: 'Fallback',
            producer: FrontEnd.TYPESCRIPT_PRODUCER,
            entryPoints: ['.'],
            exports: ['namespace:archive', 'namespace:ledger', 'namespace:shapes', 'namespace:tokens'],
            decoded: scope.analysis.model,
          })
        ),
      ),
    )

    scenario(
      'this repository package needs the checker for its service classes, so the engine takes the fallback',
      Gherkin.Do.pipe(
        Given('this repository package, whose Context.Service classes extend a factory expression')('source', () =>
          Effect.flatMap(packageRoot, (root) => FrontEnd.readPackage({ packageRoot: root }))),
        When('the engine analyses it')('analysis', (scope) => FrontEnd.analyse(scope.source)),
        Then('the fast path declines it and the compiler fallback models it')((scope, expect) =>
          expect({
            route: scope.analysis.route._tag,
            producer: scope.analysis.model.producer.declarations,
          }).toEqual({
            route: 'Fallback',
            producer: FrontEnd.TYPESCRIPT_PRODUCER,
          })
        ),
      ),
    )
  })
