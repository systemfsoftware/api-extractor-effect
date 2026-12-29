import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Path, Stream } from 'effect'
import type { BadArgument, PlatformError } from 'effect/PlatformError'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { type CliRequest, type CliResult, runCli } from './__fixtures__/cli.js'
import { jsonText } from './__fixtures__/json-text.js'

const Feature = makeFeature({ it })

const upstreamCliUrl = new URL('../node_modules/.bin/api-extractor', import.meta.url)

const SOURCE = `/** @public */
export declare function greet(name: string): string;
`

const configFor = (projectFolder: string) => ({
  $schema: 'https://developer.microsoft.com/json-schemas/api-extractor/v7/api-extractor.schema.json',
  mainEntryPointFilePath: '<projectFolder>/lib/mod.d.ts',
  compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
  apiReport: {
    enabled: true,
    reportFileName: 'fixture.api.md',
    reportFolder: '<projectFolder>/out/',
    reportTempFolder: '<projectFolder>/temp/',
  },
  docModel: { enabled: true, apiJsonFilePath: '<projectFolder>/out/fixture.api.json' },
  dtsRollup: { enabled: true, untrimmedFilePath: '<projectFolder>/out/fixture.d.ts' },
  tsdocMetadata: { enabled: false },
  messages: {
    compilerMessageReporting: { default: { logLevel: 'warning' } },
    extractorMessageReporting: { default: { logLevel: 'warning' } },
    tsdocMessageReporting: { default: { logLevel: 'warning' } },
  },
  projectFolder,
})

const normalized = (text: string, root: string): string =>
  text
    .replaceAll(root, '<root>')
    .replace(/api-extractor \d+\.\d+\.\d+/g, 'api-extractor <version>')
    .replace(/bundled TypeScript version \S+/g, 'bundled TypeScript version <version>')
    .replace(/\r\n/g, '\n')
    .trim()

const runUpstream = ({
  args,
  cwd,
}: CliRequest): Effect.Effect<CliResult, BadArgument | PlatformError, ChildProcessSpawner.ChildProcessSpawner | Path.Path> =>
  Effect.scoped(
    Effect.gen(function* () {
      const path = yield* Path.Path
      const upstreamCli = yield* path.fromFileUrl(upstreamCliUrl)
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(ChildProcess.make(upstreamCli, args, { cwd }))
      const stdout = yield* Stream.decodeText(handle.stdout).pipe(Stream.mkString)
      const stderr = yield* Stream.decodeText(handle.stderr).pipe(Stream.mkString)
      const exitCode = yield* handle.exitCode
      return { exitCode, stdout, stderr }
    }),
  )

const emptyDirectory = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    return yield* fileSystem.makeTempDirectoryScoped({ prefix: 'cli-init-' })
  })

const cliFixture = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'cli-run-' })
    yield* fileSystem.makeDirectory(path.join(root, 'lib'), { recursive: true })
    yield* fileSystem.makeDirectory(path.join(root, 'out'), { recursive: true })
    yield* fileSystem.makeDirectory(path.join(root, 'temp'), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(root, 'package.json'),
      jsonText({ name: '@demo/cli', version: '1.0.0', exports: { '.': { types: './lib/mod.d.ts' } } }),
    )
    yield* fileSystem.writeFileString(
      path.join(root, 'tsconfig.json'),
      jsonText({
        compilerOptions: {
          target: 'esnext',
          module: 'nodenext',
          moduleResolution: 'nodenext',
          strict: true,
          declaration: true,
          skipLibCheck: true,
        },
        include: ['lib'],
      }),
    )
    yield* fileSystem.writeFileString(path.join(root, 'lib', 'mod.d.ts'), SOURCE)
    yield* fileSystem.writeFileString(path.join(root, 'api-extractor.json'), jsonText(configFor(root)))
    return root
  })

const pairOfFixtures = () =>
  Effect.gen(function* () {
    const ours = yield* cliFixture()
    const upstream = yield* cliFixture()
    return { ours, upstream }
  })

const pairedRun = (argsFor: (root: string) => ReadonlyArray<string>) => (roots: { readonly ours: string; readonly upstream: string }) =>
  Effect.gen(function* () {
    const ours = yield* runCli({ args: argsFor(roots.ours), cwd: roots.ours })
    const upstream = yield* runUpstream({ args: argsFor(roots.upstream), cwd: roots.upstream })
    return { ours, upstream }
  })

const initOutcome = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const ours = yield* emptyDirectory()
    const upstream = yield* emptyDirectory()
    const oursFirst = yield* runCli({ args: ['init'], cwd: ours })
    const upstreamFirst = yield* runUpstream({ args: ['init'], cwd: upstream })
    const oursFile = yield* fileSystem.readFileString(path.join(ours, 'api-extractor.json'))
    const upstreamFile = yield* fileSystem.readFileString(path.join(upstream, 'api-extractor.json'))
    const oursSecond = yield* runCli({ args: ['init'], cwd: ours })
    const upstreamSecond = yield* runUpstream({ args: ['init'], cwd: upstream })
    return { roots: { ours, upstream }, oursFirst, upstreamFirst, oursFile, upstreamFile, oursSecond, upstreamSecond }
  })

const reportChangeOutcome = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const roots = yield* pairOfFixtures()
    yield* fileSystem.writeFileString(path.join(roots.ours, 'out', 'fixture.api.md'), 'stale report\n')
    yield* fileSystem.writeFileString(path.join(roots.upstream, 'out', 'fixture.api.md'), 'stale report\n')
    const first = yield* pairedRun(() => ['run'])(roots)
    const second = yield* pairedRun(() => ['run', '--local'])(roots)
    const oursReport = yield* fileSystem.readFileString(path.join(roots.ours, 'out', 'fixture.api.md'))
    const upstreamReport = yield* fileSystem.readFileString(path.join(roots.upstream, 'out', 'fixture.api.md'))
    return { roots, first, second, oursReport, upstreamReport }
  })

const flagOutcome = () =>
  Effect.gen(function* () {
    const roots = yield* pairOfFixtures()
    const verbose = yield* pairedRun(() => ['run', '--local', '--verbose'])(roots)
    const diagnostics = yield* pairedRun(() => ['run', '--local', '--diagnostics'])(roots)
    const both = yield* pairedRun(() => ['run', '--local', '--verbose', '--diagnostics'])(roots)
    const invalid = yield* pairedRun(() => ['run', '--not-a-flag'])(roots)
    return { roots, verbose, diagnostics, both, invalid }
  })

const USAGE_CASES: ReadonlyArray<{ readonly args: ReadonlyArray<string>; readonly exitCode: number }> = [
  { args: ['--help'], exitCode: 0 },
  { args: ['run', '--help'], exitCode: 0 },
  { args: ['init', '--help'], exitCode: 0 },
  { args: ['--version'], exitCode: 2 },
  { args: ['foo'], exitCode: 2 },
  { args: ['run', '--not-a-flag'], exitCode: 2 },
  { args: ['run', '-c'], exitCode: 2 },
  { args: ['run', 'some-folder'], exitCode: 2 },
  { args: ['init', 'foo'], exitCode: 2 },
]

const usageOutcome = () =>
  Effect.gen(function* () {
    const ours = yield* emptyDirectory()
    const upstream = yield* emptyDirectory()
    const results = yield* Effect.forEach(
      USAGE_CASES,
      (item) =>
        Effect.gen(function* () {
          const oursResult = yield* runCli({ args: item.args, cwd: ours })
          const upstreamResult = yield* runUpstream({ args: item.args, cwd: upstream })
          return { item, oursResult, upstreamResult }
        }),
      { concurrency: 1 },
    )
    return { ours, upstream, results }
  })

const usageMismatches = (scope: { readonly usage: { readonly ours: string; readonly upstream: string; readonly results: ReadonlyArray<{ readonly item: { readonly args: ReadonlyArray<string>; readonly exitCode: number }; readonly oursResult: CliResult; readonly upstreamResult: CliResult }> } }): ReadonlyArray<ReadonlyArray<string>> =>
  scope.usage.results.flatMap(({ item, oursResult, upstreamResult }) =>
    [
      oursResult.exitCode === item.exitCode,
      upstreamResult.exitCode === item.exitCode,
      normalized(oursResult.stdout, scope.usage.ours) === normalized(upstreamResult.stdout, scope.usage.upstream),
      normalized(oursResult.stderr, scope.usage.ours) === normalized(upstreamResult.stderr, scope.usage.upstream),
    ].every((matches) => matches)
      ? []
      : [item.args],
  )

Feature('The api-extractor command line behaves as the reference command line does')
  .withLayer(NodeServices.layer)
  .live('each scenario runs both command lines in real temporary directories')
  .body(({ scenario }) => {
    scenario(
      'init writes the reference template and refuses to overwrite it',
      Gherkin.Do.pipe(
        Given('two empty folders')('outcome', () => initOutcome()),
        When('init runs twice in both folders')('outcome', (scope) => Effect.succeed(scope.outcome)),
        Then('both first runs succeed with the same template and both second runs fail with the same message')((scope, expect) =>
          expect({
            firstExitCodes: [scope.outcome.oursFirst.exitCode, scope.outcome.upstreamFirst.exitCode],
            firstStdout: normalized(scope.outcome.oursFirst.stdout, scope.outcome.roots.ours) === normalized(scope.outcome.upstreamFirst.stdout, scope.outcome.roots.upstream),
            templateMatches: scope.outcome.oursFile === scope.outcome.upstreamFile,
            secondExitCodes: [scope.outcome.oursSecond.exitCode, scope.outcome.upstreamSecond.exitCode],
            secondStdout: normalized(scope.outcome.oursSecond.stdout, scope.outcome.roots.ours) === normalized(scope.outcome.upstreamSecond.stdout, scope.outcome.roots.upstream),
            secondStderr: normalized(scope.outcome.oursSecond.stderr, scope.outcome.roots.ours) === normalized(scope.outcome.upstreamSecond.stderr, scope.outcome.roots.upstream),
          }).toEqual({
            firstExitCodes: [0, 0],
            firstStdout: true,
            templateMatches: true,
            secondExitCodes: [1, 1],
            secondStdout: true,
            secondStderr: true,
          })),
      ),
    )

    scenario(
      'run discovers the config in the current folder',
      Gherkin.Do.pipe(
        Given('two copies of a package with an api-extractor.json')('roots', () => pairOfFixtures()),
        When('both extractors run with --local')('runs', (scope) => pairedRun(() => ['run', '--local'])(scope.roots)),
        Then('their stdout, stderr and exit codes match after normalizing the root path and versions')((scope, expect) =>
          expect({
            exitCodes: [scope.runs.ours.exitCode, scope.runs.upstream.exitCode],
            stdout: normalized(scope.runs.ours.stdout, scope.roots.ours) === normalized(scope.runs.upstream.stdout, scope.roots.upstream),
            stderr: normalized(scope.runs.ours.stderr, scope.roots.ours) === normalized(scope.runs.upstream.stderr, scope.roots.upstream),
          }).toEqual({ exitCodes: [0, 0], stdout: true, stderr: true })),
      ),
    )

    scenario(
      'run --config names the config file explicitly',
      Gherkin.Do.pipe(
        Given('two copies of a package with an api-extractor.json')('roots', () => pairOfFixtures()),
        When('both extractors run with --config and --local')('runs', (scope) =>
          pairedRun(() => ['run', '--local', '--config', 'api-extractor.json'])(scope.roots)),
        Then('both succeed without printing the discovered-configuration line')((scope, expect) =>
          expect({
            exitCodes: [scope.runs.ours.exitCode, scope.runs.upstream.exitCode],
            oursMentionsLookup: scope.runs.ours.stdout.includes('Using configuration from'),
            upstreamMentionsLookup: scope.runs.upstream.stdout.includes('Using configuration from'),
          }).toEqual({ exitCodes: [0, 0], oursMentionsLookup: false, upstreamMentionsLookup: false })),
      ),
    )

    scenario(
      'a changed report fails without --local and is updated with --local',
      Gherkin.Do.pipe(
        Given('two copies of a package whose committed report is stale')('outcome', () => reportChangeOutcome()),
        When('both extractors run without --local and then with --local')('outcome', (scope) => Effect.succeed(scope.outcome)),
        Then('both production runs fail with the same notice and both local runs update the reports')((scope, expect) =>
          expect({
            productionExitCodes: [scope.outcome.first.ours.exitCode === 0, scope.outcome.first.upstream.exitCode === 0],
            noticeMatches:
              normalized(scope.outcome.first.ours.stderr, scope.outcome.roots.ours) ===
              normalized(scope.outcome.first.upstream.stderr, scope.outcome.roots.upstream),
            localExitCodes: [scope.outcome.second.ours.exitCode, scope.outcome.second.upstream.exitCode],
            reportsMatch: scope.outcome.oursReport === scope.outcome.upstreamReport,
          }).toEqual({
            productionExitCodes: [false, false],
            noticeMatches: true,
            localExitCodes: [0, 0],
            reportsMatch: true,
          })),
      ),
    )

    scenario(
      'help, usage errors and invalid flags match the reference command line',
      Gherkin.Do.pipe(
        Given('two empty folders')('usage', () => usageOutcome()),
        When('both command lines receive each help and usage error case')('usage', (scope) => Effect.succeed(scope.usage)),
        Then('every case matches the reference exit code, stdout and stderr')((scope, expect) =>
          expect(usageMismatches(scope)).toEqual([])),
      ),
    )

    scenario(
      '--verbose, --diagnostics and an unknown flag follow the reference command line',
      Gherkin.Do.pipe(
        Given('two copies of a package with every output enabled')('outcome', () => flagOutcome()),
        When('both extractors run with each flag')('outcome', (scope) => Effect.succeed(scope.outcome)),
        Then('verbose output matches, diagnostics include the diagnostic header and the unknown flag fails the same way')((scope, expect) =>
          expect({
            verboseExitCodes: [scope.outcome.verbose.ours.exitCode, scope.outcome.verbose.upstream.exitCode],
            verboseStdout:
              normalized(scope.outcome.verbose.ours.stdout, scope.outcome.roots.ours) ===
              normalized(scope.outcome.verbose.upstream.stdout, scope.outcome.roots.upstream),
            diagnosticsExitCodes: [scope.outcome.diagnostics.ours.exitCode, scope.outcome.diagnostics.upstream.exitCode],
            oursDiagnostics: [scope.outcome.diagnostics.ours.stdout.includes('DIAGNOSTIC:'), scope.outcome.diagnostics.ours.stdout.includes('Writing:')],
            upstreamDiagnostics: [scope.outcome.diagnostics.upstream.stdout.includes('DIAGNOSTIC:'), scope.outcome.diagnostics.upstream.stdout.includes('Writing:')],
            bothExitCodes: [scope.outcome.both.ours.exitCode, scope.outcome.both.upstream.exitCode],
            bothDiagnostics: [scope.outcome.both.ours.stdout.includes('DIAGNOSTIC:'), scope.outcome.both.upstream.stdout.includes('DIAGNOSTIC:')],
            invalidExitCodes: [scope.outcome.invalid.ours.exitCode, scope.outcome.invalid.upstream.exitCode],
            invalidStderr: [
              scope.outcome.invalid.ours.stderr.toLowerCase().includes('unrecognized arguments'),
              scope.outcome.invalid.upstream.stderr.toLowerCase().includes('unrecognized arguments'),
            ],
          }).toEqual({
            verboseExitCodes: [0, 0],
            verboseStdout: true,
            diagnosticsExitCodes: [0, 0],
            oursDiagnostics: [true, true],
            upstreamDiagnostics: [true, true],
            bothExitCodes: [0, 0],
            bothDiagnostics: [true, true],
            invalidExitCodes: [2, 2],
            invalidStderr: [true, true],
          })),
      ),
    )
  })
