import { NodeServices } from '@effect/platform-node'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer, Path, Schema } from 'effect'

const Feature = makeFeature({ it })

const roundTripped = (model: ApiModel.ApiModel): ApiModel.ApiModel =>
  Effect.runSync(
    Effect.flatMap(Schema.encodeEffect(ApiModel.ApiModelFromJsonText)(model), (bytes) =>
      Schema.decodeEffect(ApiModel.ApiModelFromJsonText)(bytes),
    ),
  )

const emitters = Layer.mergeAll(FrontEnd.isolatedEmitterLayer, FrontEnd.compilerEmitterLayer).pipe(
  Layer.provideMerge(FrontEnd.operatingSystemFiles),
  Layer.provideMerge(Layer.mergeAll(FrontEnd.declarationParserLayer, NodeServices.layer)),
)

const fixtureRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('./__fixtures__/isolated-package', import.meta.url)), (root) => path.resolve(root)))

const packageRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('..', import.meta.url)), (root) => path.resolve(root)))

const reportFrom = <E, Id>(emitter: Effect.Effect<FrontEnd.DeclarationEmitter<E>, never, Id>, source: FrontEnd.PackageSource) =>
  Effect.gen(function* () {
    const declarations = yield* (yield* emitter).emit(source)
    const model = yield* FrontEnd.buildModel({ ...declarations, producer: 'one producer' })
    return FrontEnd.formatApiReport({ model, variant: 'complete' })
  })

Feature('A package is routed to the front-end its declarations allow')
  .withLayer(emitters)
  .live('the emitters read real package files from disk')
  .body(({ scenario }) => {
    scenario(
      'this repository package is accepted by isolated declarations under oxc-transform 0.160 and yields the version 2 model',
      Gherkin.Do.pipe(
        Given('a committed isolatedDeclarations-clean fixture package')('source', () => Effect.flatMap(fixtureRoot, (root) => FrontEnd.readPackage({ packageRoot: root }))),
        When('the engine analyses it')('analysis', (scope) => FrontEnd.analyse(scope.source)),
        Then('it took the fast path and the model round-trips through the version 2 schema')((scope, expect) =>
          expect({
            route: scope.analysis.route._tag,
            producer: scope.analysis.model.producer.declarations,
            entryPoints: scope.analysis.model.entryPoints.map((entry) => entry.path),
            exports: scope.analysis.model.entryPoints.flatMap((entry) => entry.items.map((item) => `${item.kind}:${item.name}`)),
            decoded: roundTripped(scope.analysis.model),
          }).toEqual({
            route: 'FastPath',
            producer: FrontEnd.OXC_TRANSFORM_PRODUCER,
            entryPoints: ['.'],
            exports: ['namespace:archive', 'namespace:ledger', 'namespace:shapes', 'namespace:tokens'],
            decoded: scope.analysis.model,
          })
        ),
      ),
    )

    scenario(
      'the isolated fixture api report is identical from the oxc and tsc emitters',
      Gherkin.Do.pipe(
        Given('a committed isolatedDeclarations-clean fixture package')('source', () => Effect.flatMap(fixtureRoot, (root) => FrontEnd.readPackage({ packageRoot: root }))),
        When('both emitters write their declarations')('reports', (scope) =>
          Effect.all({
            fast: reportFrom(FrontEnd.IsolatedEmitter, scope.source),
            compiled: reportFrom(FrontEnd.CompilerEmitter, scope.source),
          })),
        Then('the two complete reports are byte-identical')((scope, expect) =>
          expect({ same: scope.reports.fast === scope.reports.compiled }).toEqual({ same: true })),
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
