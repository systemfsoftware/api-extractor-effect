import { NodeServices } from '@effect/platform-node'
import { Extractor as OurExtractor, FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Path } from 'effect'
import { compiledDeclarations, tscDiagnostics } from './__fixtures__/tsc.js'
import { jsonText } from './__fixtures__/json-text.js'

const Feature = makeFeature({ it })

const services = NodeServices.layer
const parserLive = FrontEnd.declarationParserLayer.pipe(Layer.provide(services))
const inputLive = OurExtractor.extractionInputLayer.pipe(Layer.provide(services))
const bundlerLive = FrontEnd.rollupBundlerLayer.pipe(Layer.provide(services))
const isolatedLive = FrontEnd.isolatedEmitterLayer.pipe(Layer.provide(Layer.merge(services, parserLive)))
const compilerLive = FrontEnd.compilerEmitterLayer.pipe(Layer.provide(Layer.mergeAll(services, parserLive, FrontEnd.operatingSystemFiles)))

const pipelineLayer = Layer.mergeAll(services, parserLive, inputLive, bundlerLive, isolatedLive, compilerLive)

const CORE = `export declare class Tagged_base {
  readonly _tag: string;
}

export declare class Tagged extends Tagged_base {
  readonly value: number;
}

export declare const TypeId: unique symbol;

export interface Counter {
  value: number;
}

export declare function increment(counter: Counter): Counter;
`

const HELPERS = `export declare const label: string;

export declare function compute(counter: Counter): number;

export interface Counter {
  value: number;
}
`

const MOD = `export * from './core.js';
export * as Helpers from './helpers.js';
`

const configFor = (root: string) => ({
  $schema: 'https://developer.microsoft.com/json-schemas/api-extractor/v7/api-extractor.schema.json',
  mainEntryPointFilePath: '<projectFolder>/lib/mod.d.ts',
  compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
  apiReport: { enabled: false },
  docModel: { enabled: false },
  dtsRollup: {
    enabled: true,
    untrimmedFilePath: '<projectFolder>/out/fixture.d.ts',
    publicTrimmedFilePath: '<projectFolder>/out/fixture-public.d.ts',
  },
  tsdocMetadata: { enabled: false },
  messages: { compilerMessageReporting: { default: { logLevel: 'warning' } } },
  projectFolder: root,
})

const CONSUMER = `import type { Counter } from './out/fixture-public';
import { Helpers, increment, Tagged, TypeId } from './out/fixture-public';

const counter: Counter = { value: 1 };
const next: Counter = increment(counter);
const label: string = Helpers.label;
const computed: number = Helpers.compute(counter);
const tagged: Tagged = new Tagged();
const tag: string = tagged._tag;
const value: number = tagged.value;
const identity: typeof TypeId = TypeId;

export const checked = { next, label, computed, tag, value, identity };
`

const CONSUMER_TSCONFIG = {
  compilerOptions: {
    target: 'esnext',
    module: 'esnext',
    moduleResolution: 'bundler',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: [],
  },
  include: ['consumer.ts'],
}

const consumerFixture = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'rollup-consumer-' })
    yield* fileSystem.makeDirectory(path.join(root, 'src'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/rollup', version: '1.0.0', exports: { '.': { types: './lib/mod.d.ts', '@systemfsoftware/source': './src/mod.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, declaration: true, emitDeclarationOnly: true, outDir: 'lib', rootDir: 'src', skipLibCheck: true },
        include: ['src'],
      }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'src', 'core.ts'), CORE)
    yield* fileSystem.writeFileString(path.join(root, 'src', 'helpers.ts'), HELPERS)
    yield* fileSystem.writeFileString(path.join(root, 'src', 'mod.ts'), MOD)
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
    yield* compiledDeclarations(path.join(root, 'tsconfig.json'))
    yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    yield* fileSystem.writeFileString(path.join(root, 'consumer.ts'), CONSUMER)
    yield* fileSystem.writeFileString(path.join(root, 'tsconfig.consumer.json'), jsonText(CONSUMER_TSCONFIG))
    return root
  })

Feature('A consumer type-checks against the rollup the extractor writes')
  .withLayer(pipelineLayer)
  .live('every scenario compiles the sources with tsc in a real child process, writes the declarations through a real temporary directory and type-checks a consumer against the public rollup')
  .body(({ scenario }) => {
    scenario(
      'merged members and a namespace export survive the public rollup',
      Gherkin.Do.pipe(
        Given('a package with a base class, a unique-symbol TypeId and an exported namespace')('root', () => consumerFixture()),
        When('a strict consumer imports the public rollup and tsc checks it')('diagnostics', (scope) => tscDiagnostics(`${scope.root}/tsconfig.consumer.json`)),
        Then('the consumer compiles with no diagnostics')((scope, expect) => expect(scope.diagnostics).toEqual('')),
      ),
    )
  })
