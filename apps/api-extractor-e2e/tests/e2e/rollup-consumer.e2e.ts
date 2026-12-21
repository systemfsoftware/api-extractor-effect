import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Path } from 'effect'
import { cliMustSucceed } from '../__fixtures__/cli.js'
import { compiledDeclarations, tscDiagnostics } from '../__fixtures__/tsc.js'
import { jsonText } from '../__fixtures__/json-text.js'

const Feature = makeFeature({ it })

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

const preparedPackage = () =>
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
    yield* fileSystem.writeFileString(path.join(root, 'consumer.ts'), CONSUMER)
    yield* fileSystem.writeFileString(path.join(root, 'tsconfig.consumer.json'), jsonText(CONSUMER_TSCONFIG))
    return root
  })


const preparedExternalPackage = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'rollup-external-' })
    yield* fileSystem.makeDirectory(path.join(root, 'lib'), { recursive: true })
    yield* fileSystem.makeDirectory(path.join(root, 'node_modules', 'external-dep'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/external', version: '1.0.0', exports: { '.': { types: './lib/mod.d.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'node_modules', 'external-dep', 'package.json'),
      jsonText({ name: 'external-dep', version: '1.0.0', types: './index.d.ts' }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'node_modules', 'external-dep', 'index.d.ts'), 'export interface External { readonly value: string }\n')
    yield* fileSystem.writeFileString(
      path.join(root, 'lib', 'mod.d.ts'),
      "import { External } from 'external-dep';\nexport declare function useExternal(value: External): External;\n",
    )
    yield* fileSystem.writeFileString(path.join(root, 'tsconfig.json'), jsonText({ compilerOptions: { skipLibCheck: true } }))
    yield* fileSystem.writeFileString(
      path.join(root, 'api-extractor.json'),
      jsonText({
        mainEntryPointFilePath: '<projectFolder>/lib/mod.d.ts',
        compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
        apiReport: { enabled: false },
        docModel: { enabled: false },
        dtsRollup: { enabled: true, untrimmedFilePath: '<projectFolder>/out/fixture.d.ts' },
        tsdocMetadata: { enabled: false },
        messages: { compilerMessageReporting: { default: { logLevel: 'warning' } } },
        projectFolder: root,
      }),
    )
    return root
  })

Feature('A consumer type-checks against the public declarations the extractor writes')
  .withLayer(NodeServices.layer)
  .live('every scenario compiles the sources with tsc in a real child process and runs the built extractor over a real temporary directory')
  .body(({ scenario }) => {
    scenario(
      'merged members and a namespace export survive in the public declarations',
      Gherkin.Do.pipe(
        Given('a package with a base class, a unique-symbol identity and an exported namespace')('root', () => preparedPackage()),
        When('the extractor writes the public declarations')('root', (scope) =>
          Effect.map(cliMustSucceed({ args: ['run', scope.root, '--local'], cwd: scope.root }), () => scope.root)),
        Then('a strict consumer compiles against them with no diagnostics')((scope, expect) =>
          Effect.map(tscDiagnostics(`${scope.root}/tsconfig.consumer.json`), (diagnostics) => expect(diagnostics).toEqual(''))),
      ),
    )

    scenario(
      'a dependency outside bundledPackages stays an import in the declaration rollup',
      Gherkin.Do.pipe(
        Given('a package whose entry imports a declaration from an external dependency')('root', () => preparedExternalPackage()),
        When('the extractor writes the rollup')( 'rollup', (scope) =>
          Effect.gen(function* () {
            const fileSystem = yield* FileSystem.FileSystem
            const path = yield* Path.Path
            yield* cliMustSucceed({ args: ['run', scope.root, '--local'], cwd: scope.root })
            return yield* fileSystem.readFileString(path.join(scope.root, 'out', 'fixture.d.ts'))
          })),
        Then('the external dependency is imported rather than inlined')((scope, expect) =>
          expect({
            importsExternal: /from\s+['"]external-dep['"]/.test(scope.rollup),
            inlinedExternal: scope.rollup.includes('interface External'),
          }).toEqual({ importsExternal: true, inlinedExternal: false })),
      ),
    )
  })
