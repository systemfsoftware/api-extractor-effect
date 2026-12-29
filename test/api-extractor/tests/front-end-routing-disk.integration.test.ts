import { NodeServices } from '@effect/platform-node'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Match, Path } from 'effect'

const Feature = makeFeature({ it })

const emitters = Layer.mergeAll(FrontEnd.isolatedEmitterLayer, FrontEnd.compilerEmitterLayer).pipe(
  Layer.provideMerge(FrontEnd.operatingSystemFiles),
  Layer.provideMerge(Layer.mergeAll(FrontEnd.declarationParserLayer, NodeServices.layer)),
)

const fixtureRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('./__fixtures__/isolated-package', import.meta.url)), (root) => path.resolve(root)))

const effectHelpersRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('./__fixtures__/effect-helpers', import.meta.url)), (root) => path.resolve(root)))

const packageRoot = Effect.flatMap(Path.Path, (path) => Effect.map(path.fromFileUrl(new URL('../../../packages/api-extractor', import.meta.url)), (root) => path.resolve(root)))

const typeIncorrectFallbackRoot = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'front-end-type-incorrect-' })
  yield* fileSystem.makeDirectory(path.join(root, 'src'))
  yield* fileSystem.writeFileString(
    path.join(root, 'package.json'),
    `{"name":"type-incorrect-fallback","version":"1.0.0","exports":{".":{"${FrontEnd.FAMILY_SOURCE_CONDITION}":"./src/mod.ts"}}}`,
  )
  yield* fileSystem.writeFileString(path.join(root, 'tsconfig.json'), '{"compilerOptions":{"declaration":true,"outDir":"dist"}}')
  yield* fileSystem.writeFileString(path.join(root, 'src', 'mod.ts'), "export const count: number = 'one'\n")
  return root
})

const reportFrom = <E, Id>(emitter: Effect.Effect<FrontEnd.DeclarationEmitter<E>, never, Id>, source: FrontEnd.PackageSource) =>
  Effect.gen(function* () {
    const instance = yield* emitter
    const declarations = yield* instance.emit(source)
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
            decoded: ApiModel.decode(ApiModel.encode(scope.analysis.model)),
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
      'the compiler emitter records a type error as a diagnostic instead of refusing the package',
      Gherkin.Do.pipe(
        Given("a package whose `count` violates its annotated type")('packageRoot', () => typeIncorrectFallbackRoot),
        When('the compiler emitter emits it')('declarations', (scope) =>
          Effect.flatMap(FrontEnd.readPackage({ packageRoot: scope.packageRoot }), (source) =>
            Effect.flatMap(FrontEnd.CompilerEmitter, (emitter) => emitter.emit(source)))),
        Then('the declarations carry the TS2322 diagnostic with its source file')((scope, expect) =>
          expect(
            (scope.declarations.diagnostics ?? []).map((diagnostic) =>
              Match.value(diagnostic).pipe(
                Match.tag('Reported', (reported) => ({ tag: 'Reported' as const, code: reported.code, file: reported.file })),
                Match.tag('Note', (note) => ({ tag: 'Note' as const, file: note.file })),
                Match.exhaustive,
              ),
            ),
          ).toEqual([{ tag: 'Reported', code: 2322, file: 'src/mod.ts' }])
        ),
      ),
    )

    scenario(
      'both declaration routes agree on the checker-backed forgotten-export decisions for constructor and literal helpers',
      Gherkin.Do.pipe(
        Given('a package with constructable helpers, a literal key and a non-literal key')('source', () =>
          Effect.flatMap(effectHelpersRoot, (root) => FrontEnd.readPackage({ packageRoot: root }))),
        When('both emitters emit and the surfaces are resolved')('decisions', (scope) =>
          Effect.gen(function* () {
            const fast = yield* Effect.flatMap(FrontEnd.IsolatedEmitter, (emitter) => emitter.emit(scope.source))
            const compiled = yield* Effect.flatMap(FrontEnd.CompilerEmitter, (emitter) => emitter.emit(scope.source))
            const forgottenOf = (declarations: FrontEnd.Declarations) =>
              Effect.map(FrontEnd.resolveMessages(declarations), (messages) =>
                messages.filter((message) => message.messageId === 'ae-forgotten-export').map((message) => message.symbol).sort(),
              )
            return {
              fast: yield* forgottenOf(fast),
              compiled: yield* forgottenOf(compiled),
            }
          })),
        Then('both routes report the non-exempt helpers and no checker-exempt helper')((scope, expect) =>
          expect(scope.decisions).toEqual({
            fast: ['Foo_base', 'NonKey'],
            compiled: ['Foo_base', 'NonKey'],
          })),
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
