import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Path, Schema, Stream } from 'effect'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'

interface Environment {
  readonly LC_ALL: string
  readonly TZ: string
  readonly cwd: string
  readonly expectLocale: string | undefined
}

interface ProbeResult {
  readonly locale: string
  readonly timeZone: string
  readonly cwd: string
  readonly outputs: ReadonlyArray<string>
}

interface ProbeRun {
  readonly environment: Environment
  readonly expected: ReadonlyArray<string>
  readonly result: ProbeResult
}

const ProbeResult: Schema.Codec<ProbeResult> = Schema.Struct({
  locale: Schema.String,
  timeZone: Schema.String,
  cwd: Schema.String,
  outputs: Schema.Array(Schema.String),
})

const ProbeReport = Schema.fromJsonString(ProbeResult)

const LocaleFixture = Schema.Struct({
  samples: Schema.Array(
    Schema.Struct({
      input: Schema.Unknown,
      expected: Schema.Array(Schema.String),
    }),
  ),
})

const LocaleFixtureJson = Schema.fromJsonString(LocaleFixture)
const JsonText = Schema.fromJsonString(Schema.Unknown)

const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^(LC_|LANG|LANGUAGE$|TZ$)/.test(key)),
)

const environmentsFor = (elsewhere: string): ReadonlyArray<Environment> => [
  { LC_ALL: 'C', TZ: 'UTC', cwd: process.cwd(), expectLocale: undefined },
  { LC_ALL: 'tr_TR.UTF-8', TZ: 'Europe/Istanbul', cwd: process.cwd(), expectLocale: 'tr' },
  { LC_ALL: 'de_DE.UTF-8', TZ: 'America/Los_Angeles', cwd: elsewhere, expectLocale: 'de' },
]

const runProbe = (environment: Environment, input: string, probePath: string, resolverPath: string) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const command = ChildProcess.make(
      process.execPath,
      ['--import', resolverPath, '--conditions=@systemfsoftware/source', probePath],
      {
        cwd: environment.cwd,
        env: { ...inheritedEnv, LC_ALL: environment.LC_ALL, TZ: environment.TZ },
        stdin: Stream.encodeText(Stream.make(input)),
      },
    )
    const handle = yield* spawner.spawn(command)
    const stdout = yield* Stream.decodeText(handle.stdout).pipe(Stream.mkString)
    const exitCode = yield* handle.exitCode
    if (exitCode !== 0) {
      const stderr = yield* Stream.decodeText(handle.stderr).pipe(Stream.mkString)
      return yield* Effect.die(`the child process exited with ${exitCode} under ${environment.LC_ALL}: ${stderr}`)
    }
    return yield* Schema.decodeEffect(ProbeReport)(stdout)
  })

const violations = ({ environment, expected, result }: ProbeRun): ReadonlyArray<string> => {
  const problems: Array<string> = []
  const { expectLocale } = environment
  if (expectLocale !== undefined && !result.locale.startsWith(expectLocale)) {
    problems.push(`${environment.LC_ALL} resolved locale ${result.locale}, which lacks the ${expectLocale} prefix`)
  }
  if (result.timeZone !== environment.TZ) {
    problems.push(`${environment.LC_ALL} resolved time zone ${result.timeZone} instead of ${environment.TZ}`)
  }
  if (result.cwd !== environment.cwd) {
    problems.push(`${environment.LC_ALL} resolved directory ${result.cwd} instead of ${environment.cwd}`)
  }
  if (result.outputs.length !== expected.length || result.outputs.some((text, index) => text !== expected[index])) {
    problems.push(`${environment.LC_ALL} wrote different bytes than the expected model output`)
  }
  return problems
}

const fixtureOf = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = yield* path.fromFileUrl(new URL('../__fixtures__/locale-models.json', import.meta.url))
  return yield* Schema.decodeEffect(LocaleFixtureJson)(yield* fileSystem.readFileString(file))
})

const Feature = makeFeature({ it })

Feature('API model bytes are the same on every host')
  .withLayer(NodeServices.layer)
  .live('every scenario runs the serialiser in a child process under a real locale, time zone and directory')
  .body(({ scenario }) => {
    scenario(
      'the same bytes are written under a C, a Turkish and a German locale',
      Gherkin.Do.pipe(
        Given('a fixed sample of API models')('fixture', () => fixtureOf),
        When('the serialiser runs under a C, a Turkish and a German locale')('runs', (scope) =>
          Effect.gen(function* () {
            const fileSystem = yield* FileSystem.FileSystem
            const path = yield* Path.Path
            const elsewhere = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'api-extractor-locale-' })
            const probePath = yield* path.fromFileUrl(new URL('../../probe.ts', import.meta.url))
            const resolverPath = yield* path.fromFileUrl(new URL('../../register-ts-source-imports.ts', import.meta.url))
            const environments = environmentsFor(elsewhere)
            const runs = yield* Effect.forEach(scope.fixture.samples, (sample) =>
              Effect.flatMap(Schema.encodeEffect(JsonText)(sample.input), (input) =>
                Effect.forEach(
                  environments,
                  (environment) =>
                    Effect.map(runProbe(environment, input, probePath, resolverPath), (result) => ({
                      environment,
                      expected: sample.expected,
                      result,
                    })),
                  { concurrency: environments.length },
                ),
              ),
            )
            return runs.flat()
          }),
        ),
        Then('every run resolves its own locale, time zone and directory and writes the same bytes')(
          (scope, expect) => Effect.succeed(expect(scope.runs.flatMap(violations)).toEqual([])),
        ),
      ),
    )
  })
