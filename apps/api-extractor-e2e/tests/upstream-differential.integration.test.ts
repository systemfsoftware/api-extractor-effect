import { ApiModel, type ApiPackage } from '@microsoft/api-extractor-model'
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'
import { NodeServices } from '@effect/platform-node'
import { Extractor as OurExtractor, FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Path, Stream } from 'effect'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { compiledDeclarations } from './__fixtures__/tsc.js'
import { jsonText } from './__fixtures__/json-text.js'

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
  Alpha: boolean;
}

export declare class Ordered {
  zeta(): void;
  _private: number;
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
  tsdocMetadata: { enabled: true },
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
    yield* Effect.provide(prepared(root, path, source), services)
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
    yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    const ours = facts(
      yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.public.api.md')),
      new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')),
    )
    Extractor.invoke(ExtractorConfig.loadFileAndPrepare(configPath), {
      localBuild: true,
      showVerboseMessages: false,
      messageCallback: () => undefined,
    })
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
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const read = (file: string) => Effect.map(fileSystem.readFileString(path.join(root, 'out', file)), (text) => text.replaceAll('\r\n', '\n'))
    yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    const ours = yield* read('fixture-public.d.ts')
    Extractor.invoke(ExtractorConfig.loadFileAndPrepare(path.join(root, 'api-extractor.json')), {
      localBuild: true,
      showVerboseMessages: false,
      messageCallback: () => undefined,
    })
    const upstream = yield* read('fixture-public.d.ts')
    const facts = (rollup: string) => ({
      keptA: rollup.includes('keptA'),
      dropsB: rollup.includes('dropsB'),
      deep: rollup.includes('deep'),
      hidden: rollup.includes('hidden'),
    })
    return { ours: facts(ours), upstream: facts(upstream) }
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

const trimmedRollupFactsOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const parser = yield* FrontEnd.DeclarationParser
    const files = ['fixture-alpha.d.ts', 'fixture-beta.d.ts', 'fixture-public.d.ts'] as const
    const read = (file: string) => Effect.map(fileSystem.readFileString(path.join(root, 'out', file)), (text) => text.replaceAll('\r\n', '\n'))
    const readAll = Effect.all(Object.fromEntries(files.map((file) => [file, read(file)])))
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
    yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    const oursTexts = yield* readAll
    yield* Effect.forEach(Object.values(oursTexts), (text) => parser.parse('rollup.d.ts', text), { discard: true })
    const ours = facts(oursTexts)
    Extractor.invoke(ExtractorConfig.loadFileAndPrepare(path.join(root, 'api-extractor.json')), {
      localBuild: true,
      showVerboseMessages: false,
      messageCallback: () => undefined,
    })
    const upstreamTexts = yield* readAll
    yield* Effect.forEach(Object.values(upstreamTexts), (text) => parser.parse('rollup.d.ts', text), { discard: true })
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

const idsOf = (ids: ReadonlyArray<string>): Readonly<Record<string, boolean>> => ({
  forgotten: ids.includes('ae-forgotten-export'),
  unresolvedInheritDoc: ids.includes('ae-unresolved-inheritdoc-reference'),
  cyclicInheritDoc: ids.includes('ae-cyclic-inherit-doc'),
  unresolvedLink: ids.includes('ae-unresolved-link'),
})

const reportWarningIdsOf = (report: string): ReadonlyArray<string> =>
  [...report.matchAll(/\/\/ Warning: \((ae-[\w-]+)\)/g)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]))

const messageIdsOf = (root: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const fileSystem = yield* FileSystem.FileSystem
    const outcome = yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    const oursReport = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.api.md'))
    const upstreamIds: string[] = []
    Extractor.invoke(ExtractorConfig.loadFileAndPrepare(path.join(root, 'api-extractor.json')), {
      localBuild: true,
      showVerboseMessages: false,
      messageCallback: (message) => void upstreamIds.push(message.messageId),
    })
    const upstreamReport = yield* fileSystem.readFileString(path.join(root, 'out', 'fixture.api.md'))
    return {
      ours: idsOf([...outcome.messages.map((message) => message.messageId), ...reportWarningIdsOf(oursReport)]),
      upstream: idsOf([...upstreamIds, ...reportWarningIdsOf(upstreamReport)]),
    }
  })

const cliPath = new URL('../../../packages/api-extractor/dist/cli.mjs', import.meta.url).pathname

const cliExitOf = (root: string) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const handle = yield* spawner.spawn(ChildProcess.make(process.execPath, [cliPath, 'run', root], { cwd: root }))
    yield* Stream.decodeText(handle.stdout).pipe(Stream.mkString)
    yield* Stream.decodeText(handle.stderr).pipe(Stream.mkString)
    return yield* handle.exitCode
  })

const reportWorkflowFactsOf = (root: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const report = path.join(root, 'out', 'fixture.api.md')
    const temp = path.join(root, 'temp', 'fixture.api.md')
    yield* fileSystem.makeDirectory(path.dirname(report), { recursive: true })
    yield* fileSystem.writeFileString(report, 'stale report\n')
    const outcome = yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: false })
    const oursLeftReport = yield* fileSystem.readFileString(report)
    const tempWritten = yield* fileSystem.exists(temp)
    const oursExit = yield* cliExitOf(root)
    const upstream = Extractor.invoke(ExtractorConfig.loadFileAndPrepare(path.join(root, 'api-extractor.json')), {
      localBuild: false,
      showVerboseMessages: false,
      messageCallback: () => undefined,
    })
    const upstreamLeftReport = yield* fileSystem.readFileString(report)
    return {
      oursChanged: outcome.reportChanged,
      oursFailed: oursExit !== 0,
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
    yield* FrontEnd.extractPackage({ folder: root, configFile: undefined, local: true })
    const ours = factsOf(new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')))
    Extractor.invoke(ExtractorConfig.loadFileAndPrepare(path.join(root, 'api-extractor.json')), {
      localBuild: true,
      showVerboseMessages: false,
      messageCallback: () => undefined,
    })
    const upstream = factsOf(new ApiModel().loadPackage(path.join(root, 'out', 'fixture.api.json')))
    return { ours, upstream }
  })

const exportedNamesOf = (rollup: string): ReadonlyArray<string> =>
  [...rollup.matchAll(/export declare (?:class|function|interface|type|const|enum|namespace) (\w+)/g)]
    .flatMap((match) => (match[1] === undefined ? [] : [match[1]]))
    .sort()

Feature('The extractor matches upstream api-extractor for one declaration input')
  .withLayer(pipelineLayer)
  .live('the fixture compiles on disk and both extractors write through the real filesystem')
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
            publicExports: ['Box', 'Counter', 'Helpers', 'Members', 'Mode', 'Ordered', 'increment', 'overloaded', 'overloaded'],
            upstreamPublicExports: ['Box', 'Counter', 'Helpers', 'Members', 'Mode', 'Ordered', 'increment', 'overloaded', 'overloaded'],
          })),
      ),
    )

    scenario(
      'public report variants and doc-model trimming agree with upstream',
      Gherkin.Do.pipe(
        Given('a package with deprecated, alpha, beta and internal members')('root', () => fixture('upstream-variant-report-', VARIANT_SOURCE)),
        When('our pipeline and upstream both write a public report and a trimmed doc model')('facts', (scope) => variantReportFactsOf(scope.root)),
        Then('the report tags, member filtering and model names agree')((scope, expect) => expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'partial export lists and nested namespace members trim to the same public rollup',
      Gherkin.Do.pipe(
        Given('a package with a partial export list and an internal nested member')('root', () => fixture('upstream-rollup-trim-', ROLLUP_SOURCE)),
        When('our pipeline and upstream both roll up the public surface')('facts', (scope) => rollupFactsOf(scope.root)),
        Then('the kept and dropped declarations agree')((scope, expect) => expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'overloads and an interface plus namespace merge survive every trimmed rollup as upstream does',
      Gherkin.Do.pipe(
        Given('a package with overloaded parse and an interface plus namespace Service')('root', () => fixture('upstream-trimmed-rollup-', TRIMMED_ROLLUP_SOURCE)),
        When('our pipeline and upstream both write the alpha, beta and public rollups')('facts', (scope) => trimmedRollupFactsOf(scope.root)),
        Then('every trimmed rollup keeps both overloads and both merged declarations')((scope, expect) =>
          expect(scope.facts.ours).toEqual(scope.facts.upstream)),
      ),
    )

    scenario(
      'forgotten bases, unresolved inheritDoc and URL links draw the same messages as upstream',
      Gherkin.Do.pipe(
        Given('a package with a forgotten base, a missing inheritDoc target and a URL link')('root', () => fixture('upstream-messages-', MESSAGE_SOURCE)),
        When('our pipeline and upstream both analyse it')('ids', (scope) => messageIdsOf(scope.root)),
        Then('each target message id is present exactly when upstream reports it')((scope, expect) =>
          expect(scope.ids.ours).toEqual(scope.ids.upstream)),
      ),
    )

    scenario(
      'a link with a TSDoc class selector resolves as upstream resolves it',
      Gherkin.Do.pipe(
        Given('a package whose documented value links a class with the :class selector')('root', () => fixture('upstream-selector-link-', SELECTOR_SOURCE)),
        When('our pipeline and upstream both analyse it')('ids', (scope) => messageIdsOf(scope.root)),
        Then('neither reports an unresolved link')((scope, expect) =>
          expect({ ours: scope.ids.ours['unresolvedLink'], upstream: scope.ids.upstream['unresolvedLink'] }).toEqual({ ours: false, upstream: false })),
      ),
    )

    scenario(
      'a non-local run compares through the temp folder and leaves the report untouched',
      Gherkin.Do.pipe(
        Given('a package whose report file is stale')('root', () => fixture('upstream-report-workflow-')),
        When('our pipeline and upstream both run without local')('facts', (scope) => reportWorkflowFactsOf(scope.root)),
        Then('both report a change and neither rewrites the stale report')((scope, expect) =>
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
      'overloads and enum member order in the doc model match upstream',
      Gherkin.Do.pipe(
        Given('a package with overloads and an out-of-order enum')('root', () => fixture('upstream-doc-model-facts-')),
        When('our pipeline and upstream both write the doc model')('facts', (scope) => modelFactsOf(scope.root)),
        Then('the overload count and enum member order agree')((scope, expect) =>
          expect(scope.facts.ours).toEqual(scope.facts.upstream)),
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
            return loaded.entryPoints.flatMap((entry) => entry.members).map((member) => member.displayName).sort()
          }),
        ),
        Then('the deserialised names are the public and beta exports')((scope, expect) =>
          expect(scope.model).toEqual(['Box', 'Counter', 'Helpers', 'Members', 'Mode', 'Ordered', 'increment', 'overloaded', 'overloaded', 'preview'])),
      ),
    )
  })
