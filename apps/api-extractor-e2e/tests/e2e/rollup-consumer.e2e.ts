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


const CORPUS_FILES: Readonly<Record<string, string>> = {
  'generics.ts': `export interface Generic<T = string> {
  readonly value: T;
}

export declare function generic<T = string>(value?: T): Generic<T>;
export declare function overloaded(value: string): string;
export declare function overloaded(value: number): number;
`,
  'value.ts': `export type Pair = string;
export declare const pair: Pair;
`,
  'thing.ts': `export declare class Thing {
  readonly value: string;
}

export declare namespace Thing {
  export const extra: string;
}
`,
  'mode.ts': `export declare enum Mode {
  A,
  B,
}

export declare namespace Mode {
  export const label: string;
}
`,
  'configA.ts': `export interface Config {
  readonly a: string;
}
`,
  'configB.ts': `export interface Config {
  readonly b: number;
}
`,
  'merged.ts': `/** @public */
export interface Merged {
  readonly a: string;
}

/** @internal */
export declare namespace Merged {
  export const internal: string;
}
`,
  'empty.ts': `export declare namespace Empty {}
`,
  'workflow.ts': `export declare const TypeId: unique symbol;

export declare class Workflow_base {
  readonly [TypeId]: typeof TypeId;
}

export declare class Workflow extends Workflow_base {}
`,
  'mod.ts': `export * from './generics.js';
export * as Helpers from './generics.js';
export * from './value.js';
export * from './thing.js';
export * from './mode.js';
export * from './merged.js';
export * from './empty.js';
export * as First from './configA.js';
export * as Second from './configB.js';
export * as Workflow from './workflow.js';
import * as Alias from './value.js';
export { Alias };
`,
}

const CORPUS_CONSUMER = `export * from './out/fixture-public';
import type { Generic, Merged } from './out/fixture-public';
import { Alias, First, Helpers, Mode, Second, Thing, Workflow, generic, overloaded, pair } from './out/fixture-public';

const thing = new Thing();
const extra: string = Thing.extra;
const mode: Mode = Mode.A;
const label: string = Mode.label;
const workflow: Workflow.Workflow = new Workflow.Workflow();
const first: First.Config = { a: 'a' };
const second: Second.Config = { b: 1 };
const genericValue: Generic<string> = generic('x');
const helperValue: Helpers.Generic<string> = Helpers.generic('x');
const pairValue: Alias.Pair = pair;
const merged: Merged = { a: 'x' };

export const checked = { thing, extra, mode, label, workflow, first, second, genericValue, helperValue, pairValue, merged, overloaded };
`

const preparedCorpusPackage = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'rollup-corpus-' })
    yield* fileSystem.makeDirectory(path.join(root, 'src'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/corpus', version: '1.0.0', exports: { '.': { types: './lib/mod.d.ts', '@systemfsoftware/source': './src/mod.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, declaration: true, emitDeclarationOnly: true, outDir: 'lib', rootDir: 'src', skipLibCheck: true },
        include: ['src'],
      }),
    )
    yield* Effect.forEach(Object.entries(CORPUS_FILES), ([file, text]) => fileSystem.writeFileString(path.join(root, 'src', file), text), { discard: true })
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
    yield* compiledDeclarations(path.join(root, 'tsconfig.json'))
    yield* fileSystem.writeFileString(path.join(root, 'consumer.ts'), CORPUS_CONSUMER)
    yield* fileSystem.writeFileString(path.join(root, 'tsconfig.consumer.json'), jsonText(CONSUMER_TSCONFIG))
    return root
  })

const corpusOutcome = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const publicRollup = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture-public.d.ts'))
    const untrimmedRollup = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.d.ts'))
    const diagnostics = yield* tscDiagnostics(`${root}/tsconfig.consumer.json`)
    return { diagnostics, publicRollup, untrimmedRollup }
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
          Effect.map(cliMustSucceed({ args: ['run', '--local'], cwd: scope.root }), () => scope.root)),
        Then('a strict consumer compiles against them with no diagnostics')((scope, expect) =>
          Effect.map(tscDiagnostics(`${scope.root}/tsconfig.consumer.json`), (diagnostics) => expect(diagnostics).toEqual(''))),
      ),
    )

    scenario(
      'the full namespace, merge, collision and computed-key corpus compiles in every rollup variant',
      Gherkin.Do.pipe(
        Given('a package exercising both barrel forms, merged members, colliding names, empty namespaces and computed keys')('root', () => preparedCorpusPackage()),
        When('the extractor writes the untrimmed and public rollups and a strict consumer imports them')('outcome', (scope) => corpusOutcome(scope.root)),
        Then('the consumer compiles with no diagnostics and the public rollup drops the internal merged member')((scope, expect) =>
          expect({
            diagnostics: scope.outcome.diagnostics,
            publicDropsInternal: !scope.outcome.publicRollup.includes('namespace Merged'),
            untrimmedKeepsInternal: scope.outcome.untrimmedRollup.includes('namespace Merged'),
          }).toEqual({ diagnostics: '', publicDropsInternal: true, untrimmedKeepsInternal: true })),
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
            yield* cliMustSucceed({ args: ['run', '--local'], cwd: scope.root })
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
