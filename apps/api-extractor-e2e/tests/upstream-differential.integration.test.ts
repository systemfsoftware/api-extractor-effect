import { ApiModel } from '@microsoft/api-extractor-model'
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'
import { NodeServices } from '@effect/platform-node'
import { Extractor as OurExtractor, FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Path } from 'effect'
import { compiledDeclarations } from './__fixtures__/tsc.ts'
import { jsonText } from './__fixtures__/json-text.ts'

const Feature = makeFeature({ it })

const services = NodeServices.layer
const parserLive = FrontEnd.declarationParserLayer.pipe(Layer.provide(services))
const inputLive = OurExtractor.extractionInputLayer.pipe(Layer.provide(services))
const bundlerLive = FrontEnd.rollupBundlerLayer.pipe(Layer.provide(services))
const isolatedLive = FrontEnd.isolatedEmitterLayer.pipe(Layer.provide(Layer.merge(services, parserLive)))
const compilerLive = FrontEnd.compilerEmitterLayer.pipe(Layer.provide(Layer.mergeAll(services, parserLive, FrontEnd.operatingSystemFiles)))

const pipelineLayer = Layer.mergeAll(services, parserLive, inputLive, bundlerLive, isolatedLive, compilerLive)

const SOURCE = `export interface Counter {
  value: number;
}

export declare function increment(counter: Counter): Counter;

/** @beta */
export declare function preview(counter: Counter): number;

/** @internal */
export declare function secret(): void;

export declare namespace Helpers {
  const label: string;
}
`

const configFor = (projectFolder: string) => ({
  $schema: 'https://developer.microsoft.com/json-schemas/api-extractor/v7/api-extractor.schema.json',
  mainEntryPointFilePath: '<projectFolder>/lib/mod.d.ts',
  compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
  apiReport: { enabled: true, reportFileName: 'fixture.api.md', reportFolder: '<projectFolder>/out/', reportTempFolder: '<projectFolder>/temp/' },
  docModel: { enabled: true, apiJsonFilePath: '<projectFolder>/out/fixture.api.json' },
  dtsRollup: {
    enabled: true,
    untrimmedFilePath: '<projectFolder>/out/fixture.d.ts',
    betaTrimmedFilePath: '<projectFolder>/out/fixture-beta.d.ts',
    publicTrimmedFilePath: '<projectFolder>/out/fixture-public.d.ts',
  },
  tsdocMetadata: { enabled: true },
  messages: {
    compilerMessageReporting: { default: { logLevel: 'warning' } },
    extractorMessageReporting: { default: { logLevel: 'warning' } },
    tsdocMessageReporting: { default: { logLevel: 'warning' } },
  },
  projectFolder,
})

const prepared = (root: string, path: Path.Path) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    yield* fileSystem.makeDirectory(path.join(root, 'src'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/fixture', version: '1.2.3', exports: { '.': { types: './lib/mod.d.ts', '@systemfsoftware/source': './src/mod.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, declaration: true, emitDeclarationOnly: true, outDir: 'lib', skipLibCheck: true },
        include: ['src'],
      }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'src', 'mod.ts'), SOURCE)
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
    yield* compiledDeclarations(path.join(root, 'tsconfig.json'))
  })

const fixture = (prefix: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix })
    yield* Effect.provide(prepared(root, path), services)
    return root
  })

const outputsOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const read = (file: string) => Effect.map(fileSystem.readFileString(path.join(root, 'out', file)), (text) => text.replaceAll('\r\n', '\n'))
    yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    const oursReport = yield* read('fixture.api.md')
    const oursPublic = yield* read('fixture-public.d.ts')
    const upstream = Extractor.invoke(ExtractorConfig.loadFileAndPrepare(path.join(root, 'api-extractor.json')), {
      localBuild: true,
      showVerboseMessages: false,
      messageCallback: () => undefined,
    })
    const upstreamReport = yield* read('fixture.api.md')
    const upstreamPublic = yield* read('fixture-public.d.ts')
    return { upstreamSucceeded: upstream.succeeded, oursReport, upstreamReport, oursPublic, upstreamPublic }
  })

const exportedNamesOf = (rollup: string): ReadonlyArray<string> =>
  [...rollup.matchAll(/export declare (?:class|function|interface|type|const|enum|namespace) (\w+)/g)]
    .flatMap((match) => (match[1] === undefined ? [] : [match[1]]))
    .sort()

Feature('The extractor matches upstream api-extractor for one declaration input')
  .withLayer(pipelineLayer)
  .body(({ scenario }) => {
    scenario(
      'both write a report and the same public exports',
      Gherkin.Do.pipe(
        Given('a package whose source compiles to declarations')('root', () => fixture('upstream-differential-')),
        When('our pipeline and upstream both extract it')('outputs', (scope) => outputsOf(scope.root)),
        Then('the report text and the public export names agree')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
            publicExports: exportedNamesOf(scope.outputs.oursPublic),
            upstreamPublicExports: exportedNamesOf(scope.outputs.upstreamPublic),
          }).toEqual({
            upstreamSucceeded: true,
            reportMatches: true,
            publicExports: ['Counter', 'Helpers', 'increment'],
            upstreamPublicExports: ['Counter', 'Helpers', 'increment'],
          })),
      ),
    )

    scenario(
      'upstream deserialises our doc model and sees the same top-level exports',
      Gherkin.Do.pipe(
        Given('a package whose source compiles to declarations')('root', () => fixture('upstream-doc-model-')),
        When('our pipeline writes the doc model')('model', (scope) =>
          Effect.gen(function* () {
            const path = yield* Path.Path
            yield* FrontEnd.extractPackage({ folder: scope.root, configFile: undefined, local: true })
            const apiModel = new ApiModel()
            const loaded = apiModel.loadPackage(path.join(scope.root, 'out', 'fixture.api.json'))
            return loaded.members.map((member) => member.displayName).sort()
          }),
        ),
        Then('the deserialised names are the public and beta exports')((scope, expect) =>
          expect(scope.model).toEqual(['Counter', 'Helpers', 'increment', 'preview'])),
      ),
    )
  })
