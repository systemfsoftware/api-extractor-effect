import { ApiModel, type ApiPackage } from '@microsoft/api-extractor-model'
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'
import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Path, Schema } from 'effect'
import { symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { cliMustSucceed, runCli } from '../__fixtures__/cli.js'
import { compiledDeclarations, tscDiagnostics } from '../__fixtures__/tsc.js'
import { jsonText } from '../__fixtures__/json-text.js'
import { NAMESPACED_ENUM_SOURCE } from '../__fixtures__/namespaced-enum.js'

const Feature = makeFeature({ it })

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

export declare function overloaded(value: string): string;
export declare function overloaded(value: number): number;

export declare enum Mode {
  /** Zebra member. */
  Zebra,
  /** @deprecated use Zebra */
  Alpha,
}

export declare class Box {
  value: string;
  /** @internal */
  hidden(): void;
}

export declare interface Members {
  zeta: string;
  _private: number;
  $dollar: boolean;
  Alpha: boolean;
}

export declare class Ordered {
  zeta(): void;
  _private: number;
  $dollar(): boolean;
  Alpha: string;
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
    alphaTrimmedFilePath: '<projectFolder>/out/fixture-alpha.d.ts',
    betaTrimmedFilePath: '<projectFolder>/out/fixture-beta.d.ts',
    publicTrimmedFilePath: '<projectFolder>/out/fixture-public.d.ts',
  },
  tsdocMetadata: { enabled: true, tsdocMetadataFilePath: '<projectFolder>/out/tsdoc-metadata.json' },
  messages: {
    compilerMessageReporting: { default: { logLevel: 'warning' } },
    extractorMessageReporting: { default: { logLevel: 'warning' } },
    tsdocMessageReporting: { default: { logLevel: 'warning' } },
  },
  projectFolder,
})

const prepared = (root: string, path: Path.Path, source: string = SOURCE) =>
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
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, declaration: true, emitDeclarationOnly: true, outDir: 'lib', rootDir: 'src', skipLibCheck: true },
        include: ['src'],
      }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'src', 'mod.ts'), source)
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
    yield* compiledDeclarations(path.join(root, 'tsconfig.json'))
  })

const fixture = (prefix: string, source: string = SOURCE) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix })
    yield* Effect.provide(prepared(root, path, source), NodeServices.layer)
    return root
  })

const preparedDeclarations = (
  root: string,
  path: Path.Path,
  declaration: string,
  extraDeclarations: ReadonlyArray<readonly [string, string]> = [],
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    yield* fileSystem.makeDirectory(path.join(root, 'lib'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/fixture', version: '1.2.3', exports: { '.': { types: './lib/mod.d.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, declaration: true, skipLibCheck: false },
        include: ['lib'],
      }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'lib', 'mod.d.ts'), declaration)
    yield* Effect.forEach(extraDeclarations, ([file, text]) =>
      fileSystem.writeFileString(path.join(root, 'lib', file), text),
    )
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
  })

const declarationsFixture = (
  prefix: string,
  declaration: string,
  extraDeclarations: ReadonlyArray<readonly [string, string]> = [],
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix })
    yield* preparedDeclarations(root, path, declaration, extraDeclarations)
    return root
  })

const EFFECT_MODULES = new URL('../../node_modules', import.meta.url).pathname

const EFFECT_SOURCE = `import { Schema } from 'effect'

/** @public */
export class Foo extends Schema.Class<Foo>('Foo')({
  x: Schema.String,
}) {}
`

const effectFixture = (prefix: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix })
    yield* fileSystem.makeDirectory(path.join(root, 'src'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/effect-fixture', version: '1.0.0', exports: { '.': { types: './lib/mod.d.ts', '@systemfsoftware/source': './src/mod.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, declaration: true, emitDeclarationOnly: true, outDir: 'lib', rootDir: 'src', skipLibCheck: true },
        include: ['src'],
      }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'src', 'mod.ts'), EFFECT_SOURCE)
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
    yield* Effect.sync(() => symlinkSync(EFFECT_MODULES, path.join(root, 'node_modules'), 'dir'))
    yield* compiledDeclarations(path.join(root, 'tsconfig.json'))
    return root
  })

const upstreamExtract = (root: string, localBuild: boolean, messageCallback: (message: { readonly messageId: string; readonly logLevel: string }) => void = () => undefined) =>
  Effect.sync(() =>
    Extractor.invoke(ExtractorConfig.loadFileAndPrepare(join(root, 'api-extractor.json')), {
      localBuild,
      showVerboseMessages: false,
      messageCallback,
    }),
  )

const upstreamExtractOrDie = (
  root: string,
  messageCallback: (message: { readonly messageId: string; readonly logLevel: string }) => void = () => undefined,
) =>
  Effect.filterOrElse(
    upstreamExtract(root, true, messageCallback),
    (result) => result.succeeded,
    () => Effect.die(new Error('the reference extractor failed')),
  )

const oursFiles = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const read = (file: string) => Effect.map(fileSystem.readFileString(path.join(root, 'out', file)), (text) => text.replaceAll('\r\n', '\n'))
    return { read, path, fileSystem }
  })

const decodeJsonText = (text: string) =>
  Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(text)

const commentlessJsonText = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')

const normalizedMetadata = (metadata: Schema.JsonObject): Schema.JsonObject =>
  Object.assign({}, metadata, { toolPackage: '@tool/package', toolVersion: '0.0.0' })

const normalizedDocModelObject = (value: Schema.JsonObject): Schema.JsonObject => {
  const metadata = value['metadata']
  return Schema.is(Schema.JsonObject)(metadata)
    ? Object.assign({}, value, { metadata: normalizedMetadata(metadata) })
    : value
}

const normalizedDocModel = (value: Schema.Json): Schema.Json =>
  Schema.is(Schema.JsonObject)(value) ? normalizedDocModelObject(value) : value

const normalizedToolPackage = (entry: Schema.Json): Schema.Json =>
  Schema.is(Schema.JsonObject)(entry) ? { packageName: '@tool/package', packageVersion: '0.0.0' } : entry

const normalizedTsdocMetadataObject = (value: Schema.JsonObject): Schema.JsonObject => {
  const packages = value['toolPackages']
  return Array.isArray(packages)
    ? Object.assign({}, value, { toolPackages: packages.map(normalizedToolPackage) })
    : value
}

const normalizedTsdocMetadata = (value: Schema.Json): Schema.Json =>
  Schema.is(Schema.JsonObject)(value) ? normalizedTsdocMetadataObject(value) : value

const outputsOf = (root: string) =>
  Effect.gen(function* () {
    const { read } = yield* oursFiles(root)
    const readDocModel = (file: string) =>
      Effect.map(read(file), (text) => text)
        .pipe(Effect.flatMap(decodeJsonText), Effect.map(normalizedDocModel))
    const readTsdocMetadata = (file: string) =>
      Effect.map(read(file), commentlessJsonText)
        .pipe(Effect.flatMap(decodeJsonText), Effect.map(normalizedTsdocMetadata))
    yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const oursReport = yield* read('fixture.api.md')
    const oursPublic = yield* read('fixture-public.d.ts')
    const oursModel = yield* readDocModel('fixture.api.json')
    const oursMetadata = yield* readTsdocMetadata('tsdoc-metadata.json')
    const upstream = yield* upstreamExtract(root, true)
    const upstreamReport = yield* read('fixture.api.md')
    const upstreamPublic = yield* read('fixture-public.d.ts')
    const upstreamModel = yield* readDocModel('fixture.api.json')
    const upstreamMetadata = yield* readTsdocMetadata('tsdoc-metadata.json')
    return {
      upstreamSucceeded: upstream.succeeded,
      oursReport,
      upstreamReport,
      oursPublic,
      upstreamPublic,
      oursModel,
      upstreamModel,
      oursMetadata,
      upstreamMetadata,
    }
  })

const VARIANT_SOURCE = `/** @deprecated use next */
/** @public */
export declare function old(): void;

/** @alpha */
export declare function alphaApi(): void;

/** @beta */
export declare function betaApi(): void;

/** @public */
export declare class MemberTags {
  /** @public */
  shown: string;
  /** @internal */
  hidden: string;
}
`

const variantReportFactsOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const configPath = path.join(root, 'api-extractor.json')
    const base = configFor(root)
    yield* fileSystem.writeFileString(
      configPath,
      jsonText({
        ...base,
        newlineKind: 'lf',
        apiReport: { ...base.apiReport, reportVariants: ['public'] },
        docModel: { ...base.docModel, releaseTagsToTrim: ['@internal', '@alpha'] },
      }),
    )
    const facts = (report: string, model: ApiPackage) => ({
      deprecatedShown: report.includes('@deprecated'),
      alphaAbsent: !report.includes('alphaApi'),
      hiddenAbsent: !report.includes('hidden'),
      modelNames: model.members.map((member) => member.displayName).sort(),
    })
    yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const ours = facts(
      yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.public.api.md')),
      new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')),
    )
    yield* upstreamExtractOrDie(root)
    const upstream = facts(
      yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.public.api.md')),
      new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')),
    )
    return { ours, upstream }
  })

const ROLLUP_SOURCE = `declare function keptA(): string;
/** @internal */
declare function dropsB(): string;
export { keptA, dropsB };

export declare namespace Outer {
  export namespace Inner {
    export const deep: string;
    /** @internal */
    export const hidden: string;
  }
}
`

const rollupFactsOf = (root: string) =>
  Effect.gen(function* () {
    const { read } = yield* oursFiles(root)
    yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const ours = yield* read('fixture-public.d.ts')
    yield* upstreamExtractOrDie(root)
    const upstream = yield* read('fixture-public.d.ts')
    const facts = (rollup: string) => ({
      keptA: rollup.includes('keptA'),
      dropsB: rollup.includes('dropsB'),
      deep: rollup.includes('deep'),
      hidden: rollup.includes('hidden'),
    })
    return { ours: facts(ours), upstream: facts(upstream) }
  })

const EDGE_DECLARATION = `declare global {
  interface Window { extra: string }
}

export declare type T = string;

declare module './other.js' {
  interface Thing { extra: string }
}

export declare function f({ a }: { a: string }, [b]: [number], input2: string): void;

export declare namespace A.B {
  const x: number;
}

/** @public */
export declare namespace Outer {
  export namespace Inner {
    export const deepPublic: string;
    /** @beta */
    export const deepBeta: number;
  }
}
`

const EDGE_OTHER_DECLARATION = `export interface Thing {
  value: string;
}
`

const NAMESPACE_COLLISION_DECLARATION = `export * as First from './first.js'
export * as Second from './second.js'
export * as Third from './first.js'

export declare const width: number, height: string;
`

const NAMESPACE_COLLISION_FIRST = `/** @public */
export interface Shared {
  a: string;
}

/** @public */
export interface Use {
  foo: Shared;
}

/** @public */
export declare function work(x: number): string;
`

const NAMESPACE_COLLISION_SECOND = `/** @public */
export interface Shared {
  b: number;
}

/** @public */
export interface Use {
  foo: Shared;
}

/** @public */
export declare function work(y: string): number;
`

const RENAME_SHADOW_DECLARATION = `interface T { x: string }
interface value { v: string }
interface valueRest { v: string }
export { T as PublicT, value as PublicValue, valueRest as PublicValueRest };
export interface Box<T> { value: T }
export declare function g<T>(x: T): T;
export declare function f({ value }: { value?: number }, ...valueRest: number[]): void;
`

const PREAPPROVED_DECLARATION = `/** @internal @preapproved */
export declare class InternalBox {}

/** @internal @preapproved */
export declare namespace PreapprovedNs {
  /** @internal */
  let x: string;
}

/** @public @preapproved */
export declare class PublicNotPreapproved {}
`

const edgeRollupFactsOf = (rollup: string) => ({
  typeT: rollup.includes('type T = string'),
  functionF: rollup.includes('function f('),
  dottedNamespace: rollup.includes('namespace A.B'),
  deepPublic: rollup.includes('deepPublic'),
  deepBetaAbsent: !rollup.includes('const deepBeta'),
  augmentationAbsent: !rollup.includes('Window') && !rollup.includes('Thing'),
})

const TRIMMED_ROLLUP_SOURCE = `export declare function parse(x: string): number;
export declare function parse(x: number): string;

export declare interface Service {
  a: string;
}

export declare namespace Service {
  export const b: string;
}

export declare namespace First {
  export const first: string;
}

export declare namespace Second {
  export const second: string;
}

export declare interface Merged {
  c: string;
}

export declare namespace Merged {
  export const d: string;
}
`

const rollupsCompile = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const project = path.join(root, 'tsconfig.rollups.json')
    yield* fileSystem.writeFileString(
      project,
      jsonText({
        compilerOptions: { target: 'esnext', module: 'nodenext', moduleResolution: 'nodenext', strict: true, noEmit: true, skipLibCheck: false, types: [] },
        include: ['out/fixture-alpha.d.ts', 'out/fixture-beta.d.ts', 'out/fixture-public.d.ts'],
      }),
    )
    const diagnostics = yield* tscDiagnostics(project)
    if (diagnostics !== '') return yield* Effect.die(new Error(`a declaration file does not compile: ${diagnostics}`))
  })

const trimmedRollupFactsOf = (root: string) =>
  Effect.gen(function* () {
    const { read } = yield* oursFiles(root)
    const files = ['fixture-alpha.d.ts', 'fixture-beta.d.ts', 'fixture-public.d.ts'] as const
    const readAll = () => Effect.all(Object.fromEntries(files.map((file) => [file, read(file)])))
    const facts = (rollups: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(rollups).map(([file, text]) => [
          file,
          {
            parseDeclarations: (text.match(/declare function parse/g) ?? []).length,
            serviceInterface: text.includes('interface Service'),
            serviceNamespace: text.includes('namespace Service'),
            serviceNamespaceMember: text.includes('b: string'),
            firstNamespace: text.includes('namespace First'),
            secondNamespace: text.includes('namespace Second'),
            mergedInterface: text.includes('interface Merged'),
            mergedNamespace: text.includes('namespace Merged'),
            mergedNamespaceMember: text.includes('d: string'),
          },
        ]),
      )
    yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const oursTexts = yield* readAll()
    yield* rollupsCompile(root)
    const ours = facts(oursTexts)
    yield* upstreamExtractOrDie(root)
    const upstreamTexts = yield* readAll()
    yield* rollupsCompile(root)
    const upstream = facts(upstreamTexts)
    return { ours, upstream }
  })

const MESSAGE_SOURCE = `declare class InternalBase {
  x: string;
}

export declare class PublicChild extends InternalBase {}

/** @public {@inheritDoc Missing} */
export declare const documented: number;

/** @public {@link https://example.com} */
export declare const linked: number;
`

const SELECTOR_SOURCE = `/** @public */
export declare class Target {
  value: string;
}

/** @public See {@link (Target:class)}. */
export declare const linkedSelector: number;
`

const ALL_MESSAGE_ID_PATTERN = /\((ae-[\w-]+|tsdoc-[\w-]+|TS\d+)\)/g
const REPORT_WARNING_ID_PATTERN = /\/\/ Warning: \(([\w-]+)\)/g

const allMessageIdsOf = (text: string): ReadonlyArray<string> =>
  [...text.matchAll(ALL_MESSAGE_ID_PATTERN)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]))

const reportWarningIdsOfAll = (report: string): ReadonlyArray<string> =>
  [...report.matchAll(REPORT_WARNING_ID_PATTERN)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]))

const sortedUnique = (values: ReadonlyArray<string>): ReadonlyArray<string> => [...new Set(values)].sort()

const categoryMessagesOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const ours = yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const oursReport = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.api.md'))
    const upstreamIds: string[] = []
    const upstream = yield* upstreamExtract(root, true, (message) => {
      if (message.logLevel !== 'none') upstreamIds.push(message.messageId)
    })
    const upstreamReport = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.api.md'))
    const analysisId = (id: string): boolean => /^(ae-|tsdoc-|TS)/.test(id)
    return {
      ours: sortedUnique([...allMessageIdsOf(ours.stderr), ...reportWarningIdsOfAll(oursReport)]),
      upstream: sortedUnique([...upstreamIds.filter(analysisId), ...reportWarningIdsOfAll(upstreamReport)]),
      oursExit: ours.exitCode,
      upstreamSucceeded: upstream.succeeded,
    }
  })

const TSDOC_MESSAGE_SOURCE = `/** @public @unknownTag */
export declare const documented: number;
`

const PUBLIC_DOC = '/** @public */'
const COMPILER_MESSAGE_DECLARATION = `${PUBLIC_DOC}
export declare const count: number;
${PUBLIC_DOC}
export declare const count: string;
`

const idsOf = (ids: ReadonlyArray<string>): Readonly<Record<string, boolean>> => ({
  forgotten: ids.includes('ae-forgotten-export'),
  unresolvedInheritDoc: ids.includes('ae-unresolved-inheritdoc-reference'),
  cyclicInheritDoc: ids.includes('ae-cyclic-inherit-doc'),
  unresolvedLink: ids.includes('ae-unresolved-link'),
})

const reportWarningIdsOf = (report: string): ReadonlyArray<string> =>
  [...report.matchAll(/\/\/ Warning: \((ae-[\w-]+)\)/g)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]))

const stderrMessageIdsOf = (stderr: string): ReadonlyArray<string> =>
  allMessageIdsOf(stderr).filter((id) => id.startsWith('ae-'))

const messageIdsOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const ours = yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const oursReport = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.api.md'))
    const upstreamIds: string[] = []
    yield* upstreamExtractOrDie(root, (message) => void upstreamIds.push(message.messageId))
    const upstreamReport = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.api.md'))
    return {
      ours: idsOf([...stderrMessageIdsOf(ours.stderr), ...reportWarningIdsOf(oursReport)]),
      upstream: idsOf([...upstreamIds, ...reportWarningIdsOf(upstreamReport)]),
    }
  })

const reportWorkflowFactsOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const report = path.join(root, 'out', 'fixture.api.md')
    const temp = path.join(root, 'temp', 'fixture.api.md')
    yield* fileSystem.makeDirectory(path.dirname(report), { recursive: true })
    yield* fileSystem.writeFileString(report, 'stale report\n')
    const ours = yield* runCli({ args: ['run'], cwd: root })
    const oursLeftReport = yield* fileSystem.readFileString(report)
    const tempWritten = yield* fileSystem.exists(temp)
    const upstream = yield* upstreamExtract(root, false)
    const upstreamLeftReport = yield* fileSystem.readFileString(report)
    return {
      oursChanged: ours.stderr.includes('You have changed the API signature for this project.'),
      oursFailed: ours.exitCode !== 0,
      oursLeftReport,
      tempWritten,
      upstreamSucceeded: upstream.succeeded,
      upstreamLeftReport,
    }
  })

type ModelFacts = {
  readonly overloads: number
  readonly enumMembers: ReadonlyArray<string>
  readonly orderedMembers: ReadonlyArray<string>
  readonly interfaceMembers: ReadonlyArray<string>
}

const factsOf = (model: ApiPackage): ModelFacts => {
  const members = model.members
  const overloads = members.filter((member) => member.displayName === 'overloaded').length
  const mode = members.find((member) => member.displayName === 'Mode')
  const enumMembers = mode === undefined ? [] : mode.members.map((member) => member.displayName)
  const ordered = members.find((member) => member.displayName === 'Ordered')
  const orderedMembers = ordered === undefined ? [] : ordered.members.map((member) => member.displayName)
  const iface = members.find((member) => member.displayName === 'Members')
  const interfaceMembers = iface === undefined ? [] : iface.members.map((member) => member.displayName)
  return { overloads, enumMembers, orderedMembers, interfaceMembers }
}

const modelFactsOf = (root: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    yield* cliMustSucceed({ args: ['run', '--local'], cwd: root })
    const ours = factsOf(new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')))
    yield* upstreamExtractOrDie(root)
    const upstream = factsOf(new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')))
    return { ours, upstream }
  })

const exportedNamesOf = (rollup: string): ReadonlyArray<string> =>
  [...rollup.matchAll(/export declare (?:class|function|interface|type|const|enum|namespace) (\w+)/g)]
    .flatMap((match) => (match[1] === undefined ? [] : [match[1]]))
    .sort()

Feature('Extracting the API surface of a package')
  .withLayer(NodeServices.layer)
  .live('the fixture is compiled on disk and the built extractor and the reference extractor run against the same files')
  .body(({ scenario }) => {
    scenario(
      'a report and the public exports of a package',
      Gherkin.Do.pipe(
        Given('a package whose source compiles to declarations')('root', () => fixture('upstream-differential-')),
        When('the extractor writes the report and the public declarations')('outputs', (scope) => outputsOf(scope.root)),
        Then('the report matches the reference report and the public names are the nine public declarations')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
            publicExports: exportedNamesOf(scope.outputs.oursPublic),
            upstreamPublicExports: exportedNamesOf(scope.outputs.upstreamPublic),
            docModel: scope.outputs.oursModel,
            tsdocMetadata: scope.outputs.oursMetadata,
          }).toEqual({
            upstreamSucceeded: true,
            reportMatches: true,
            publicExports: ['Box', 'Counter', 'Helpers', 'Members', 'Mode', 'Ordered', 'increment', 'overloaded', 'overloaded'],
            upstreamPublicExports: ['Box', 'Counter', 'Helpers', 'Members', 'Mode', 'Ordered', 'increment', 'overloaded', 'overloaded'],
            docModel: scope.outputs.upstreamModel,
            tsdocMetadata: scope.outputs.upstreamMetadata,
          })),
      ),
    )

    scenario(
      'augmentations, destructuring, dotted namespaces and nested release tags match the reference outputs',
      Gherkin.Do.pipe(
        Given('a package declaring global and module augmentations, a destructuring parameter, a dotted namespace and nested beta members')('root', () =>
          declarationsFixture('upstream-edge-declarations-', EDGE_DECLARATION, [['other.d.ts', EDGE_OTHER_DECLARATION]])),
        When('the extractor writes the report, doc model, metadata and public rollup')('outputs', (scope) => outputsOf(scope.root)),
        Then('the report, normalized doc model, metadata and public rollup all match the reference')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
            docModel: scope.outputs.oursModel,
            tsdocMetadata: scope.outputs.oursMetadata,
            rollup: edgeRollupFactsOf(scope.outputs.oursPublic),
          }).toEqual({
            upstreamSucceeded: true,
            reportMatches: true,
            docModel: scope.outputs.upstreamModel,
            tsdocMetadata: scope.outputs.upstreamMetadata,
            rollup: {
              typeT: true,
              functionF: true,
              dottedNamespace: true,
              deepPublic: true,
              deepBetaAbsent: true,
              augmentationAbsent: true,
            },
          })),
      ),
    )

    scenario(
      'namespace re-exports with colliding member names match the reference outputs',
      Gherkin.Do.pipe(
        Given('colliding namespace re-exports, a repeated namespace and multi-declarator variables')('root', () =>
          declarationsFixture('upstream-namespace-collision-', NAMESPACE_COLLISION_DECLARATION, [
            ['first.d.ts', NAMESPACE_COLLISION_FIRST],
            ['second.d.ts', NAMESPACE_COLLISION_SECOND],
          ])),
        When('the extractor writes the report, doc model and metadata')('outputs', (scope) => outputsOf(scope.root)),
        Then('the renamed namespace members, cross-references, deduplicated symbols and variables match the reference report')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
          }).toEqual({
            upstreamSucceeded: true,
            reportMatches: true,
          })),
      ),
    )

    scenario(
      'preapproved declarations follow the reference release-tag and type rules',
      Gherkin.Do.pipe(
        Given('a package with supported and unsupported @preapproved declarations')('root', () =>
          fixture('upstream-preapproved-', PREAPPROVED_DECLARATION)),
        When('the extractor writes the report, doc model and metadata')('outputs', (scope) => outputsOf(scope.root)),
        Then('the preapproved declarations and their namespace members match the reference report')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
          }).toEqual({
            upstreamSucceeded: true,
            reportMatches: true,
          })),
      ),
    )

    scenario(
      'aliased exports respect generic type-parameter shadowing and binding parameter names',
      Gherkin.Do.pipe(
        Given('a package aliasing local symbols and using generic and destructured parameter names')('root', () =>
          fixture('upstream-rename-shadow-', RENAME_SHADOW_DECLARATION)),
        When('the extractor writes the report, doc model and metadata')('outputs', (scope) => outputsOf(scope.root)),
        Then('the aliased declarations, shadowed names and binding parameters match the reference report')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
          }).toEqual({
            upstreamSucceeded: true,
            reportMatches: true,
          })),
      ),
    )

    scenario(
      'a namespaced enum with a warned member',
      Gherkin.Do.pipe(
        Given('a package with an enum in a namespace whose member has an unresolved inheritDoc')('root', () =>
          fixture('upstream-namespaced-enum-', NAMESPACED_ENUM_SOURCE)),
        When('both extractors write the report')('outputs', (scope) => outputsOf(scope.root)),
        Then('the report matches the reference report byte for byte')((scope, expect) =>
          expect({
            upstreamSucceeded: scope.outputs.upstreamSucceeded,
            reportMatches: scope.outputs.oursReport === scope.outputs.upstreamReport,
          }).toEqual({ upstreamSucceeded: true, reportMatches: true })),
      ),
    )

    scenario(
      'a public report variant and a doc model trimmed to the public release tag',
      Gherkin.Do.pipe(
        Given('a package with deprecated, alpha, beta and internal members')('root', () => fixture('upstream-variant-report-', VARIANT_SOURCE)),
        When('the extractor writes a public report and a trimmed doc model')('facts', (scope) => variantReportFactsOf(scope.root)),
        Then('the deprecated tag, the dropped members and the model names match the reference')((scope, expect) => expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'partial export lists and nested namespace members in the public declarations',
      Gherkin.Do.pipe(
        Given('a package with a partial export list and an internal nested member')('root', () => fixture('upstream-rollup-trim-', ROLLUP_SOURCE)),
        When('the extractor writes the public declarations')('facts', (scope) => rollupFactsOf(scope.root)),
        Then('the kept and dropped declarations match the reference')((scope, expect) => expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'overloads and a merged declaration in every trimmed declarations file',
      Gherkin.Do.pipe(
        Given('a package with overloaded parse and an interface merged with a namespace')('root', () => fixture('upstream-trimmed-rollup-', TRIMMED_ROLLUP_SOURCE)),
        When('the extractor writes the alpha, beta and public declarations')('facts', (scope) => trimmedRollupFactsOf(scope.root)),
        Then('every trimmed file keeps both overloads and both merged declarations as the reference does')((scope, expect) =>
          expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'a forgotten base class, a missing inheritDoc target and a URL link',
      Gherkin.Do.pipe(
        Given('a package with a forgotten base class, a missing inheritDoc target and a URL link')('root', () => fixture('upstream-messages-', MESSAGE_SOURCE)),
        When('the extractor analyses it')('ids', (scope) => messageIdsOf(scope.root)),
        Then('each message is reported exactly when the reference reports it')((scope, expect) =>
          expect(scope.ids.ours).toEqual(scope.ids.upstream)),
      ),
    )

    scenario(
      'a link with a class selector',
      Gherkin.Do.pipe(
        Given('a package whose documented value links a class with the class selector')('root', () => fixture('upstream-selector-link-', SELECTOR_SOURCE)),
        When('the extractor analyses it')('ids', (scope) => messageIdsOf(scope.root)),
        Then('neither it nor the reference reports an unresolved link')((scope, expect) =>
          expect({ ours: scope.ids.ours['unresolvedLink'], upstream: scope.ids.upstream['unresolvedLink'] }).toEqual({ ours: false, upstream: false })),
      ),
    )

    scenario(
      'a TSDoc parser message is reported with the reference id and exit behavior',
      Gherkin.Do.pipe(
        Given('a package whose public declaration has an undefined TSDoc tag')('root', () => fixture('upstream-tsdoc-message-', TSDOC_MESSAGE_SOURCE)),
        When('both extractors analyse it in local mode')('facts', (scope) => categoryMessagesOf(scope.root)),
        Then('both report the same message ids and exit codes')((scope, expect) =>
          expect({
            ids: scope.facts.ours,
            upstreamIds: scope.facts.upstream,
            oursExit: scope.facts.oursExit,
            upstreamSucceeded: scope.facts.upstreamSucceeded,
          }).toEqual({
            ids: ['tsdoc-undefined-tag'],
            upstreamIds: ['tsdoc-undefined-tag'],
            oursExit: 0,
            upstreamSucceeded: true,
          })),
      ),
    )

    scenario(
      'a constructable Schema.Class base helper draws no ae-forgotten-export while the reference reports it',
      Gherkin.Do.pipe(
        Given('a package exporting a class derived from a private Schema.Class base')('root', () => effectFixture('upstream-effect-r6-')),
        When('both extractors analyse it in local mode')('facts', (scope) => categoryMessagesOf(scope.root)),
        Then('the R6 delta is the forgotten-export message and the other messages and exit behavior agree')((scope, expect) => {
          const oursOthers = scope.facts.ours.filter((id) => id !== 'ae-forgotten-export')
          const upstreamOthers = scope.facts.upstream.filter((id) => id !== 'ae-forgotten-export')
          return expect({
            oursForgotten: scope.facts.ours.includes('ae-forgotten-export'),
            upstreamForgotten: scope.facts.upstream.includes('ae-forgotten-export'),
            othersMatch: oursOthers.join('|') === upstreamOthers.join('|'),
            oursExit: scope.facts.oursExit,
            upstreamSucceeded: scope.facts.upstreamSucceeded,
          }).toEqual({
            oursForgotten: false,
            upstreamForgotten: true,
            othersMatch: true,
            oursExit: 0,
            upstreamSucceeded: true,
          })
        }),
      ),
    )

    scenario(
      'a compiler diagnostic is reported with the reference id and exit behavior',
      Gherkin.Do.pipe(
        Given('a package whose declaration references an unknown type')('root', () =>
          declarationsFixture('upstream-compiler-message-', COMPILER_MESSAGE_DECLARATION)),
        When('both extractors analyse it in local mode')('facts', (scope) => categoryMessagesOf(scope.root)),
        Then('both report the same compiler message ids and exit codes')((scope, expect) =>
          expect({
            ids: scope.facts.ours,
            upstreamIds: scope.facts.upstream,
            oursExit: scope.facts.oursExit,
            upstreamSucceeded: scope.facts.upstreamSucceeded,
          }).toEqual({
            ids: ['TS2451'],
            upstreamIds: ['TS2451'],
            oursExit: 0,
            upstreamSucceeded: true,
          })),
      ),
    )

    scenario(
      'a non-local run leaves a stale report untouched',
      Gherkin.Do.pipe(
        Given('a package whose report file is stale')('root', () => fixture('upstream-report-workflow-')),
        When('the extractor runs without a local build')('facts', (scope) => reportWorkflowFactsOf(scope.root)),
        Then('it reports a change, writes the temporary report and leaves the stale report untouched as the reference does')((scope, expect) =>
          expect({
            oursChanged: scope.facts.oursChanged,
            oursFailed: scope.facts.oursFailed,
            oursUntouched: scope.facts.oursLeftReport === 'stale report\n',
            tempWritten: scope.facts.tempWritten,
            upstreamFailed: scope.facts.upstreamSucceeded === false,
            upstreamUntouched: scope.facts.upstreamLeftReport === 'stale report\n',
          }).toEqual({ oursChanged: true, oursFailed: true, oursUntouched: true, tempWritten: true, upstreamFailed: true, upstreamUntouched: true })),
      ),
    )

    scenario(
      'overloads and enum member order in the doc model',
      Gherkin.Do.pipe(
        Given('a package with overloads and an out-of-order enum')('root', () => fixture('upstream-doc-model-facts-')),
        When('the extractor writes the doc model')('facts', (scope) => modelFactsOf(scope.root)),
        Then('the overload count and the enum member order match the reference')((scope, expect) =>
          expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'a doc model that the model reader can load',
      Gherkin.Do.pipe(
        Given('a package whose source compiles to declarations')('root', () => fixture('upstream-doc-model-')),
        When('the extractor writes the doc model')('model', (scope) =>
          Effect.gen(function* () {
            const path = yield* Path.Path
            yield* cliMustSucceed({ args: ['run', '--local'], cwd: scope.root })
            const apiModel = new ApiModel()
            const loaded = apiModel.loadPackage(path.join(scope.root, 'out', 'fixture.api.json'))
            return loaded.entryPoints.flatMap((entry) => entry.members).map((member) => member.displayName).sort()
          }),
        ),
        Then('the model reader finds the public and beta exports')((scope, expect) =>
          expect(scope.model).toEqual(['Box', 'Counter', 'Helpers', 'Members', 'Mode', 'Ordered', 'increment', 'overloaded', 'overloaded', 'preview'])),
      ),
    )
  })
