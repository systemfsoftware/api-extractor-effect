import { NodeServices } from '@effect/platform-node'
import { ApiModel, FrontEnd, Json } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Match, Option, Path, Schema } from 'effect'
import { jsonText } from './__fixtures__/json-text.js'

const Feature = makeFeature({ it })

const emitters = Layer.mergeAll(FrontEnd.isolatedEmitterLayer, FrontEnd.compilerEmitterLayer).pipe(
  Layer.provideMerge(FrontEnd.operatingSystemFiles),
  Layer.provideMerge(Layer.mergeAll(FrontEnd.declarationParserLayer, NodeServices.layer)),
)

const STANDALONE_TSCONFIG = {
  compilerOptions: { strict: true, target: 'es2022', module: 'nodenext', moduleResolution: 'nodenext', types: [], skipLibCheck: true },
  include: ['src'],
}

const SOURCE_CONDITION = FrontEnd.FAMILY_SOURCE_CONDITION

const roundTripped = (model: ApiModel.ApiModel): ApiModel.ApiModel =>
  Effect.runSync(
    Effect.flatMap(Schema.encodeEffect(ApiModel.ApiModelFromJsonText)(model), (text) => Schema.decodeEffect(ApiModel.ApiModelFromJsonText)(text)),
  )

const manifestWith = (name: string, exports: Readonly<Record<string, string>>): string =>
  jsonText({
    name,
    version: '1.0.0',
    type: 'module',
    exports: Object.fromEntries(Object.entries(exports).map(([exportPath, source]) => [exportPath, { [SOURCE_CONDITION]: source }])),
  })

const fallingBackPackage = (name: string, exports: Readonly<Record<string, string>>, files: Readonly<Record<string, string>>, tsconfig?: Json.Json) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: `front-ends-${name}-` })
    yield* fileSystem.makeDirectory(path.join(root, 'src'))
    yield* fileSystem.writeFileString(path.join(root, 'package.json'), manifestWith(name, exports))
    yield* Effect.forEach(Object.entries(files), ([file, text]) =>
      Effect.andThen(fileSystem.makeDirectory(path.dirname(path.join(root, file)), { recursive: true }), fileSystem.writeFileString(path.join(root, file), text)))
    yield* Option.match(Option.fromNullishOr(tsconfig), {
      onNone: () => Effect.void,
      onSome: (config) => fileSystem.writeFileString(path.join(root, 'tsconfig.json'), jsonText(config)),
    })
    return yield* FrontEnd.readPackage({ packageRoot: root })
  })

const packageWith = (name: string, source: string, compilerOptions: Readonly<Record<string, Json.Json>> = {}) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: `front-ends-${name}-` })
    yield* fileSystem.makeDirectory(path.join(root, 'src'))
    yield* fileSystem.writeFileString(path.join(root, 'package.json'), jsonText({ name, version: '1.0.0', type: 'module', exports: { '.': { [SOURCE_CONDITION]: './src/mod.ts' } } }))
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({ ...STANDALONE_TSCONFIG, compilerOptions: { ...STANDALONE_TSCONFIG.compilerOptions, ...compilerOptions } }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'src', 'mod.ts'), source)
    return yield* FrontEnd.readPackage({ packageRoot: root })
  })

const internalExportPackage = packageWith(
  'internal-export',
  'export const shown: number = 1\n/** @internal */\nexport const hidden: number = 2\n',
  { stripInternal: true },
)

const multiFileFallbackPackage = fallingBackPackage(
  'multi-file-fallback',
  { '.': './src/mod.ts' },
  {
    'src/mod.ts': "export { inferred } from './inferred.js'\n",
    'src/inferred.ts': 'export const inferred = [1, 2].map(String)\n',
  },
  STANDALONE_TSCONFIG,
)

const declarationDirPackage = packageWith('declaration-dir', 'export const placed: number = 1\n', { declarationDir: 'types' })

const removeCommentsPackage = packageWith('remove-comments', '/** @public */\nexport const tagged: number = 1\n', { removeComments: true })

const declaredTypeRootsPackage = fallingBackPackage(
  'declared-type-roots',
  { '.': './src/mod.ts' },
  {
    'src/mod.ts': 'export const greeting: Greeting = { text: "hi" }\n',
    'types/greeting/index.d.ts': 'declare interface Greeting { readonly text: string }\n',
    'types/greeting/package.json': jsonText({ name: 'greeting', types: 'index.d.ts' }),
  },
  { ...STANDALONE_TSCONFIG, compilerOptions: { ...STANDALONE_TSCONFIG.compilerOptions, types: ['greeting'], typeRoots: ['./types'] } },
)

const nodeModulesTypesPackage = fallingBackPackage(
  'node-modules-types',
  { '.': './src/mod.ts' },
  {
    'src/mod.ts': 'export const greeting: Greeting = { text: "hi" }\n',
    'node_modules/greeting/package.json': jsonText({ name: 'greeting', version: '1.0.0', exports: { './globals': { types: './globals.d.ts' } } }),
    'node_modules/greeting/globals.d.ts': 'declare interface Greeting { readonly text: string }\n',
  },
  { ...STANDALONE_TSCONFIG, compilerOptions: { ...STANDALONE_TSCONFIG.compilerOptions, types: ['greeting/globals'] } },
)

const underNodeModulesPackage = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const parent = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'front-ends-under-node-modules-' })
  const packageRoot = path.join(parent, 'node_modules', 'installed')
  const files: Readonly<Record<string, string>> = {
    'node_modules/greeting/package.json': jsonText({ name: 'greeting', version: '1.0.0', exports: { './globals': { types: './globals.d.ts' } } }),
    'node_modules/greeting/globals.d.ts': 'declare interface Greeting { readonly text: string }\n',
    'node_modules/installed/package.json': manifestWith('installed', { '.': './src/mod.ts' }),
    'node_modules/installed/tsconfig.json': jsonText({ ...STANDALONE_TSCONFIG, compilerOptions: { ...STANDALONE_TSCONFIG.compilerOptions, types: ['greeting/globals'] } }),
    'node_modules/installed/src/mod.ts': 'export const greeting: Greeting = { text: "hi" }\n',
  }
  yield* Effect.forEach(Object.entries(files), ([file, text]) =>
    Effect.andThen(fileSystem.makeDirectory(path.dirname(path.join(parent, file)), { recursive: true }), fileSystem.writeFileString(path.join(parent, file), text)))
  return yield* FrontEnd.readPackage({ packageRoot })
})

const defaultIncludePackage = fallingBackPackage(
  'default-include',
  { '.': './src/mod.ts' },
  { 'src/mod.ts': 'export const counted: number = 1\n' },
  { compilerOptions: STANDALONE_TSCONFIG.compilerOptions },
)

const handWrittenDeclarationPackage = fallingBackPackage(
  'hand-written-declaration',
  { '.': './src/mod.ts' },
  {
    'src/mod.ts': "import type { Shape } from './shape.js'\nexport const unit: Shape = { side: 1 }\n",
    'src/shape.d.ts': 'export interface Shape {\n\treadonly side: number;\n}\n',
  },
  STANDALONE_TSCONFIG,
)

const handWrittenEntryPackage = fallingBackPackage(
  'hand-written-entry',
  { '.': './src/index.d.ts' },
  { 'src/index.d.ts': 'export declare const a: string;\n', 'src/index.ts': 'export const a: number = 1\n' },
  STANDALONE_TSCONFIG,
)

const forgedCodesPackage = packageWith(
  'forged-codes',
  [
    'export const ids = [1, 2].map(String)',
    "import 'x\\nerror TS007: spelled by a module specifier'",
    "import 'y\\nerror TS1000000000: spelled by a module specifier'",
    "import 'z\\nerror TS1234: spelled by a module specifier'",
    "import 'w\\nsrc/mod.ts(1,1): error TS4321: spelled by a module specifier\\n'",
    '',
  ].join('\n'),
)

const withoutConfigPackage = fallingBackPackage('without-config', { '.': './src/mod.ts' }, { 'src/mod.ts': 'export const ids = [1, 2].map(String)\n' })

const excludedEntryPackage = fallingBackPackage(
  'excluded-entry',
  { '.': './src/mod.ts' },
  { 'src/mod.ts': 'export const ids = [1, 2].map(String)\n', 'src/other.ts': 'export const other: number = 1\n' },
  { ...STANDALONE_TSCONFIG, include: ['src/other.ts'] },
)

const LONG_SOURCE_STEM = 'a'.repeat(251)

const longNamePackage = fallingBackPackage(
  'long-name',
  { '.': './src/mod.ts' },
  { 'src/mod.ts': 'export const ids = [1, 2].map(String)\n', [`src/${LONG_SOURCE_STEM}.ts`]: 'export const long: number = 1\n' },
  STANDALONE_TSCONFIG,
)

const escapingEntryPackage = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'front-ends-escaping-' })
  const packageRoot = path.join(root, 'package')
  yield* fileSystem.makeDirectory(path.join(packageRoot, 'src'), { recursive: true })
  yield* fileSystem.makeDirectory(path.join(root, 'shared'), { recursive: true })
  yield* fileSystem.writeFileString(path.join(root, 'shared', 'mod.ts'), 'export const shared: number = 1\n')
  yield* fileSystem.writeFileString(path.join(root, 'package', 'src', 'mod.ts'), 'export const own: number = 1\n')
  yield* fileSystem.writeFileString(path.join(root, 'package', 'package.json'), manifestWith('escaping-entry', { '.': '../shared/mod.ts' }))
  yield* fileSystem.writeFileString(path.join(root, 'package', 'tsconfig.json'), jsonText(STANDALONE_TSCONFIG))
  return yield* FrontEnd.readPackage({ packageRoot })
})

const sharedDeclarationPackage = fallingBackPackage(
  'shared-declaration',
  { '.': './src/mod.ts', './mod': './src/mod.tsx' },
  { 'src/mod.ts': 'export const plain: number = 1\n', 'src/mod.tsx': 'export const element: number = 1\n' },
  STANDALONE_TSCONFIG,
)

const missingEntryPackage = fallingBackPackage('missing-entry', { '.': './src/mod.ts' }, {}, STANDALONE_TSCONFIG)

type Refused = { readonly message: string; readonly diagnostics?: ReadonlyArray<FrontEnd.Diagnostic> }

const codeOf = (diagnostic: FrontEnd.Diagnostic): number | undefined =>
  Match.value(diagnostic).pipe(
    Match.tag('Reported', (reported) => reported.code),
    Match.tag('Note', () => undefined),
    Match.exhaustive,
  )

const refusalOf = (error: Refused) => {
  const diagnostics = error.diagnostics ?? []
  return {
    error,
    codes: diagnostics.map(codeOf),
    files: diagnostics.map((diagnostic) => diagnostic.file),
    lines: diagnostics.flatMap((diagnostic) => diagnostic.message.split('\n').filter((line) => /error TS\d+/.test(line))),
  }
}

const routedAs = (analysis: FrontEnd.Analysis) => ({
  route: analysis.route,
  declarations: analysis.model.producer.declarations,
  items: analysis.model.entryPoints.flatMap((entry) => entry.items),
})

const STRING_ARRAY_FALLBACK = {
  route: { _tag: 'Fallback', diagnostics: [{ _tag: 'Reported', file: 'src/mod.ts', code: 9010 }] },
  declarations: FrontEnd.TYPESCRIPT_PRODUCER,
  items: [{ kind: 'variable', name: 'ids', constant: true, type: { kind: 'array', element: { kind: 'keyword', name: 'string' } } }],
}

const refusedThrough = (source: FrontEnd.PackageSource) =>
  Effect.gen(function* () {
    const emitter = yield* FrontEnd.CompilerEmitter
    return yield* Effect.flip(emitter.emit(source))
  })

const writtenInto = (source: FrontEnd.PackageSource, directory: string) =>
  Effect.flatMap(Path.Path, (path) => Effect.flatMap(FileSystem.FileSystem, (fileSystem) => fileSystem.exists(path.join(source.packageRoot, directory))))

const isolatedFixture = Effect.gen(function* () {
  const path = yield* Path.Path
  const root = yield* path.fromFileUrl(new URL('../../../packages/api-extractor/tests/__fixtures__/isolated-package', import.meta.url))
  return yield* FrontEnd.readPackage({ packageRoot: root })
})

const analysedThrough = <E, Id>(emitter: Effect.Effect<FrontEnd.DeclarationEmitter<E>, never, Id>, source: FrontEnd.PackageSource) =>
  Effect.gen(function* () {
    const declarations = yield* (yield* emitter).emit(source)
    const model = yield* FrontEnd.buildModel({ ...declarations, producer: 'one producer' })
    return {
      bytes: yield* ApiModel.serialise(model),
      exports: model.entryPoints.flatMap((entry) => entry.items.map((item) => item.name)),
      messages: yield* FrontEnd.resolveMessages(declarations),
      files: declarations.files.map((file) => file.path),
      entries: declarations.entryPoints.map((entry) => ({ exportPath: entry.exportPath, declarationFile: entry.declarationFile })),
    }
  })

const throughBothRoutes = (source: FrontEnd.PackageSource) =>
  Effect.all({
    isolated: analysedThrough(FrontEnd.IsolatedEmitter, source),
    compiled: analysedThrough(FrontEnd.CompilerEmitter, source),
  })

const repositoryPackage = Effect.flatMap(Path.Path, (path) =>
  Effect.map(path.fromFileUrl(new URL('../../../packages/api-extractor', import.meta.url)), (root) => path.resolve(root)),
)

const refusalFrom = (source: FrontEnd.PackageSource) => Effect.map(Effect.flip(FrontEnd.analyse(source)), refusalOf)

Feature('Analysing a package into one model')
  .withLayer(emitters)
  .live('the compiler route runs in process without a child process')
  .body(({ scenario }) => {
    scenario(
      'a committed package whose declarations are already isolated',
      Gherkin.Do.pipe(
        Given('a committed package whose declarations are already isolated')('source', () => isolatedFixture),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes produce the same model and notes')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled }).toEqual({ compiled: scope.analysis.isolated })),
      ),
    )

    scenario(
      'a tsconfig that strips internal declarations still exports the internal constant',
      Gherkin.Do.pipe(
        Given('a package whose tsconfig strips @internal and which exports an @internal constant')('source', () => internalExportPackage),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the internal constant is still exported and the two routes agree')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled, exports: scope.analysis.isolated.exports }).toEqual({
            compiled: scope.analysis.isolated,
            exports: ['hidden', 'shown'],
          })),
      ),
    )

    scenario(
      'a tsconfig that removes comments keeps a public tag free of notes',
      Gherkin.Do.pipe(
        Given('a package whose tsconfig removes comments and which exports a constant tagged @public')('source', () => removeCommentsPackage),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the public tag draws no note and the two routes agree')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled, taggedNotes: scope.analysis.isolated.messages }).toEqual({
            compiled: scope.analysis.isolated,
            taggedNotes: [],
          })),
      ),
    )

    scenario(
      'a tsconfig that sends declarations to a separate directory writes nothing into the package',
      Gherkin.Do.pipe(
        Given('a package whose tsconfig sends declarations to `declarationDir: "types"`')('source', () => declarationDirPackage),
        When('the package is analysed')('analysis', (scope) =>
          Effect.all({ routes: throughBothRoutes(scope.source), wroteIntoPackage: writtenInto(scope.source, 'types') })),
        Then('the two routes agree and the declaration directory is not written into')((scope, expect) =>
          expect({ compiled: scope.analysis.routes.compiled, wroteIntoPackage: scope.analysis.wroteIntoPackage }).toEqual({
            compiled: scope.analysis.routes.isolated,
            wroteIntoPackage: false,
          })),
      ),
    )

    scenario(
      'a tsconfig that names a global type from its own type roots',
      Gherkin.Do.pipe(
        Given('a package whose tsconfig names a global type from its own `typeRoots: ["./types"]`')('source', () => declaredTypeRootsPackage),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes produce the same model and notes')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled }).toEqual({ compiled: scope.analysis.isolated })),
      ),
    )

    scenario(
      'a tsconfig that names a global type from a dependency in the package',
      Gherkin.Do.pipe(
        Given('a package whose tsconfig names a global type from a dependency in its own node_modules, `types: ["greeting/globals"]`')(
          'source',
          () => nodeModulesTypesPackage,
        ),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes produce the same model and notes')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled }).toEqual({ compiled: scope.analysis.isolated })),
      ),
    )

    scenario(
      'a package installed under node_modules names a global type from a sibling dependency',
      Gherkin.Do.pipe(
        Given('a package installed under a `node_modules` directory whose tsconfig names a global type from a sibling dependency')(
          'source',
          () => underNodeModulesPackage,
        ),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes produce the same model and notes')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled }).toEqual({ compiled: scope.analysis.isolated })),
      ),
    )

    scenario(
      'a tsconfig that names no include compiles every file under the package',
      Gherkin.Do.pipe(
        Given('a package whose tsconfig names no `include`, so every file under it is compiled')('source', () => defaultIncludePackage),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes produce the same model and notes')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled }).toEqual({ compiled: scope.analysis.isolated })),
      ),
    )

    scenario(
      'a source that imports a hand-written declaration beside it',
      Gherkin.Do.pipe(
        Given('a package whose source imports a type from a hand-written `shape.d.ts` beside it')('source', () => handWrittenDeclarationPackage),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes agree and the hand-written declaration is kept')((scope, expect) =>
          expect({ compiled: scope.analysis.compiled, files: scope.analysis.compiled.files }).toEqual({
            compiled: scope.analysis.isolated,
            files: ['src/mod.d.ts', 'src/shape.d.ts'],
          })),
      ),
    )

    scenario(
      'an entry point that names a hand-written declaration beside a source',
      Gherkin.Do.pipe(
        Given('a package whose entry point names a hand-written `index.d.ts` beside an `index.ts` the compiler also compiles')(
          'source',
          () => handWrittenEntryPackage,
        ),
        When('the package is analysed')('analysis', (scope) => throughBothRoutes(scope.source)),
        Then('the two routes agree on the entry point and its export')((scope, expect) =>
          expect({
            compiled: scope.analysis.compiled,
            entries: scope.analysis.compiled.entries,
            exports: scope.analysis.compiled.exports,
          }).toEqual({
            compiled: scope.analysis.isolated,
            entries: [{ exportPath: '.', declarationFile: 'src/index.d.ts' }],
            exports: ['a'],
          })),
      ),
    )

    scenario(
      'an export with an inferred type is modelled from the compiled declarations',
      Gherkin.Do.pipe(
        Given('a package exporting `const ids = [1, 2].map(String)` with no annotation')('source', () =>
          packageWith('inferred-export', 'export const ids = [1, 2].map(String)\n')),
        Given('the same package whose tsconfig turns on isolatedDeclarations')('declaresIsolated', () =>
          packageWith('inferred-export-isolated', 'export const ids = [1, 2].map(String)\n', { isolatedDeclarations: true })),
        When('the engine analyses each')('analyses', (scope) =>
          Effect.all({ plain: FrontEnd.analyse(scope.source), declaresIsolated: FrontEnd.analyse(scope.declaresIsolated) })),
        Then('each took the fallback for TS9010 on `ids`, stamped by the TypeScript 7 compiler, and modelled `ids` as a string array')((scope, expect) =>
          expect({ plain: routedAs(scope.analyses.plain), declaresIsolated: routedAs(scope.analyses.declaresIsolated) }).toMatchObject({
            plain: STRING_ARRAY_FALLBACK,
            declaresIsolated: STRING_ARRAY_FALLBACK,
          })
        ),
      ),
    )

    scenario(
      'a multi-file package whose second file exports an unannotated value is modelled from the compiled declarations',
      Gherkin.Do.pipe(
        Given('a package whose entry re-exports `inferred` from a second file as `const inferred = [1, 2].map(String)`')('source', () => multiFileFallbackPackage),
        When('the engine analyses it')('analysis', (scope) => FrontEnd.analyse(scope.source)),
        Then('the fallback models the inferred array')((scope, expect) =>
          expect({
            route: scope.analysis.route._tag,
            producer: scope.analysis.model.producer.declarations,
            exports: scope.analysis.model.entryPoints.flatMap((entry) => entry.items.map((item) => `${item.kind}:${item.name}`)),
          }).toEqual({
            route: 'Fallback',
            producer: FrontEnd.TYPESCRIPT_PRODUCER,
            exports: ['variable:inferred'],
          })),
      ),
    )

    scenario(
      'a package the compiler rejects is refused with the type errors it reported',
      Gherkin.Do.pipe(
        Given('a package that needs the fallback, assigns a string to a number and a callback taking a string to one taking a number')('source', () =>
          packageWith(
            'type-error',
            "export const ids = [1, 2].map(String)\nexport const count: number = 'one'\nexport const callback: (x: number) => void = (x: string) => {}\n",
          )),
        When('the package is analysed')('refusal', (scope) => refusalFrom(scope.source)),
        Then('the package is refused with both type errors')((scope, expect) =>
          expect(scope.refusal).toMatchObject({
            error: {
              _tag: 'CompilerRejected',
              diagnostics: [
                { _tag: 'Reported', file: 'src/mod.ts', code: 2322 },
                { _tag: 'Reported', file: 'src/mod.ts', code: 2322, message: expect.stringContaining("\n  Types of parameters 'x' and 'x' are incompatible.") },
              ],
            },
          })),
      ),
    )

    scenario(
      'error lines spelled inside a module specifier stay inside their own message',
      Gherkin.Do.pipe(
        Given('a package that needs the fallback and whose unresolved imports make the compiler print a zero-padded, a ten-digit, a sourceless and a filed line')(
          'source',
          () => forgedCodesPackage,
        ),
        When('the package is analysed')('refusal', (scope) => refusalFrom(scope.source)),
        Then('each spelled line stays inside the message of its unresolved import')((scope, expect) =>
          expect({ error: scope.refusal.error, lines: scope.refusal.lines }).toMatchObject({
            error: {
              _tag: 'CompilerRejected',
              diagnostics: [
                expect.objectContaining({ file: 'src/mod.ts', code: 2882, message: expect.stringContaining("error TS007: spelled by a module specifier'.") }),
                expect.objectContaining({ file: 'src/mod.ts', code: 2882, message: expect.stringContaining("error TS1000000000: spelled by a module specifier'.") }),
                expect.objectContaining({ file: 'src/mod.ts', code: 2882, message: expect.stringContaining("error TS1234: spelled by a module specifier'.") }),
                expect.objectContaining({ file: 'src/mod.ts', code: 2882, message: expect.stringContaining('src/mod.ts(1,1): error TS4321: spelled by a module specifier') }),
              ],
            },
            lines: [
              "error TS007: spelled by a module specifier'.",
              "error TS1000000000: spelled by a module specifier'.",
              "error TS1234: spelled by a module specifier'.",
              'src/mod.ts(1,1): error TS4321: spelled by a module specifier',
            ],
          })),
      ),
    )

    scenario(
      'a package with no tsconfig at all is refused by the compiler',
      Gherkin.Do.pipe(
        Given('a package that needs the fallback and has no tsconfig at all')('source', () => withoutConfigPackage),
        When('the package is analysed')('refusal', (scope) => refusalFrom(scope.source)),
        Then('it is refused with the compiler warning about a missing config')((scope, expect) =>
          expect(scope.refusal.error).toMatchObject({
            _tag: 'CompilerRejected',
            diagnostics: expect.arrayContaining([expect.objectContaining({ code: 5083 })]),
          })),
      ),
    )

    scenario(
      'a tsconfig that leaves the entry source out is refused',
      Gherkin.Do.pipe(
        Given('a package that needs the fallback and whose tsconfig leaves the entry source out')('source', () => excludedEntryPackage),
        When('the package is analysed')('refusal', (scope) => refusalFrom(scope.source)),
        Then('the entry point is refused because no declaration was emitted for it')((scope, expect) =>
          expect({ error: scope.refusal.error, codes: scope.refusal.codes }).toMatchObject({
            error: {
              _tag: 'CompilerRejected',
              diagnostics: [{ _tag: 'Note', file: 'src/mod.d.ts', message: 'the compiler emitted no declaration for this entry point' }],
            },
            codes: [undefined],
          })),
      ),
    )

    scenario(
      'a source file whose name leaves no room for its declaration is refused',
      Gherkin.Do.pipe(
        Given('a package that needs the fallback and holds a source file whose name leaves no room for its declaration')('source', () => longNamePackage),
        When('the package is analysed')('refusal', (scope) => refusalFrom(scope.source)),
        Then('the compiler reports that it cannot write the declaration')((scope, expect) =>
          expect({ error: scope.refusal.error, files: scope.refusal.files, codes: scope.refusal.codes }).toMatchObject({
            error: { _tag: 'CompilerRejected', diagnostics: [{ message: expect.stringContaining('error TS5033') }] },
            files: [undefined],
            codes: [undefined],
          })),
      ),
    )

    scenario(
      'an entry point that names a source outside the package is refused',
      Gherkin.Do.pipe(
        Given('a package whose entry names a source beside it, outside the package')('source', () => escapingEntryPackage),
        When('the package is analysed')('refusal', (scope) => Effect.map(refusedThrough(scope.source), refusalOf)),
        Then('the entry is refused because the source resolves outside the package')((scope, expect) =>
          expect({ error: scope.refusal.error, codes: scope.refusal.codes }).toMatchObject({
            error: {
              _tag: 'CompilerRejected',
              diagnostics: [{ _tag: 'Note', file: '../shared/mod.ts', message: expect.stringContaining('resolves outside the package') }],
            },
            codes: [undefined],
          })),
      ),
    )

    scenario(
      'two entry points that share one declaration file are refused',
      Gherkin.Do.pipe(
        Given('a package whose two entry sources share one declaration path')('source', () => sharedDeclarationPackage),
        When('the package is analysed')('refusal', (scope) => Effect.map(refusedThrough(scope.source), refusalOf)),
        Then('the package is refused because both entry points would write one declaration file')((scope, expect) =>
          expect({ error: scope.refusal.error, codes: scope.refusal.codes }).toMatchObject({
            error: {
              _tag: 'CompilerRejected',
              diagnostics: [{ _tag: 'Note', file: 'src/mod.d.ts', message: expect.stringContaining('the entry points . and ./mod share the declaration file src/mod.d.ts') }],
            },
            codes: [undefined],
          })),
      ),
    )

    scenario(
      'an entry point that names a source that does not exist is refused',
      Gherkin.Do.pipe(
        Given('a package whose entry names a source that does not exist')('source', () => missingEntryPackage),
        When('the package is analysed')('refusal', (scope) => refusalFrom(scope.source)),
        Then('the entry is refused because its source does not exist')((scope, expect) =>
          expect({ error: scope.refusal.error, codes: scope.refusal.codes }).toMatchObject({
            error: {
              _tag: 'CompilerRejected',
              diagnostics: [{ _tag: 'Note', file: 'src/mod.ts', message: expect.stringContaining('does not exist') }],
            },
            codes: [undefined],
          })),
      ),
    )

    scenario(
      'this repository package is modelled from its real files',
      Gherkin.Do.pipe(
        Given('this repository package')('source', () => Effect.flatMap(repositoryPackage, (packageRoot) => FrontEnd.readPackage({ packageRoot }))),
        When('the engine analyses it')('analysis', (scope) => FrontEnd.analyse(scope.source)),
        Then('it took the compiler fallback and the model round-trips through the version 2 schema')((scope, expect) =>
          expect({
            route: scope.analysis.route._tag,
            producer: scope.analysis.model.producer.declarations,
            entryPoints: scope.analysis.model.entryPoints.map((entry) => entry.path),
            exports: scope.analysis.model.entryPoints.flatMap((entry) => entry.items.map((item) => `${item.kind}:${item.name}`)),
            decoded: roundTripped(scope.analysis.model),
          }).toEqual({
            route: 'Fallback',
            producer: FrontEnd.TYPESCRIPT_PRODUCER,
            entryPoints: ['.'],
            exports: ['namespace:ApiModel', 'namespace:Extractor', 'namespace:FrontEnd', 'namespace:Verdict'],
            decoded: scope.analysis.model,
          })
        ),
      ),
    )
  })
