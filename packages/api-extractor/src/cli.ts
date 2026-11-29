import { Effect, FileSystem, Layer, Option, Path, Predicate, type Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { NodeServices, NodeRuntime } from '@effect/platform-node'
import { canonicalJson } from './canonical-json.schema.js'
import { layer as declarationParserLayer } from './front-end/oxc-declaration-parser.js'
import { layer as isolatedEmitterLayer } from './front-end/oxc-isolated-emitter.js'
import { layer as compilerEmitterLayer } from './front-end/typescript-declaration-emitter.js'
import { operatingSystemFiles } from './front-end/typescript-program-files.layer.js'
import type { CompilerUnavailable } from './front-end/front-end-error.schema.js'
import { layer as extractionInputLayer } from './input/node-extraction-input.js'
import { extractPackage } from './pipeline/extract-package.blueprint.js'
import type { ExtractPackageError } from './pipeline/extract-package.blueprint.js'
import type { ExtractPackageOutcome } from './pipeline/extraction-pipeline.schema.js'
import { layer as rollupBundlerLayer } from './output/rolldown-rollup-bundler.js'

const CONFIG_FILE_NAME = 'api-extractor.json'

const DEFAULT_CONFIG = {
  $schema: 'https://developer.microsoft.com/json-schemas/api-extractor/v7/api-extractor.schema.json',
  mainEntryPointFilePath: '<projectFolder>/lib/index.d.ts',
  bundledPackages: [],
  compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
  apiReport: {
    enabled: true,
    reportFileName: '<unscopedPackageName>.api.md',
    reportFolder: '<projectFolder>/temp/',
    reportTempFolder: '<projectFolder>/temp/',
    includeForgottenExports: false,
  },
  docModel: { enabled: true, apiJsonFilePath: '<projectFolder>/temp/<unscopedPackageName>.api.json', includeForgottenExports: false, releaseTagsToTrim: ['@internal'] },
  dtsRollup: {
    enabled: true,
    untrimmedFilePath: '<projectFolder>/dist/<unscopedPackageName>.d.ts',
    betaTrimmedFilePath: '',
    publicTrimmedFilePath: '<projectFolder>/dist/<unscopedPackageName>-public.d.ts',
    omitTrimmingComments: false,
  },
  tsdocMetadata: { enabled: true },
  messages: { compilerMessageReporting: { default: { logLevel: 'warning' } } },
}

const services = NodeServices.layer
const parserLive = declarationParserLayer.pipe(Layer.provide(services))
const inputLive = extractionInputLayer.pipe(Layer.provide(services))
const bundlerLive = rollupBundlerLayer.pipe(Layer.provide(services))
const isolatedLive = isolatedEmitterLayer.pipe(Layer.provide(Layer.merge(services, parserLive)))
const compilerLive = compilerEmitterLayer.pipe(Layer.provide(Layer.mergeAll(services, parserLive, operatingSystemFiles)))
const platformLayer: Layer.Layer<import('./pipeline/extract-package.blueprint.js').ExtractPackageServices, CompilerUnavailable | { readonly issue: string }, never> = Layer.mergeAll(
  services,
  parserLive,
  inputLive,
  bundlerLive,
  isolatedLive,
  compilerLive,
)

type ParsedArguments = {
  readonly command: 'run' | 'init'
  readonly folder: string
  readonly configFile: string | undefined
  readonly local: boolean
}

const configFileOf = (argv: ReadonlyArray<string>): string | undefined =>
  argv.includes('--config') ? argv[argv.indexOf('--config') + 1] : undefined

const configValueIndex = (argv: ReadonlyArray<string>): number => argv.indexOf('--config') + 1

const isPositional = (argv: ReadonlyArray<string>) => (argument: string, index: number): boolean =>
  !argument.startsWith('-') && index !== configValueIndex(argv)

const positionalsOf = (argv: ReadonlyArray<string>): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(argv.includes('--config') ? argv : undefined), {
    onNone: () => argv.filter((argument) => !argument.startsWith('-')),
    onSome: (configurable) => configurable.filter(isPositional(configurable)),
  })

const folderOf = (command: 'run' | 'init') => (positionals: ReadonlyArray<string>): string =>
  Option.getOrElse(Option.fromNullishOr(positionals[positionals[0] === command ? 1 : 0]), () => process.cwd())

const parsedArguments = (argv: ReadonlyArray<string>): ParsedArguments => {
  const positionals = positionalsOf(argv)
  const command = positionals[0] === 'init' ? 'init' : 'run'
  return { command, folder: folderOf(command)(positionals), configFile: configFileOf(argv), local: argv.includes('--local') }
}

const initialize = (path: Path.Path) => (folder: string): Effect.Effect<void, PlatformError | Schema.SchemaError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const file = path.join(folder, CONFIG_FILE_NAME)
    const exists = yield* fileSystem.exists(file)
    if (exists) {
      yield* Effect.sync(() => process.stderr.write(`${file} already exists\n`))
      return yield* Effect.sync(() => {
        process.exitCode = 1
      })
    }
    const text = yield* Effect.fromResult(canonicalJson(DEFAULT_CONFIG))
    yield* fileSystem.writeFileString(file, text)
    yield* Effect.sync(() => process.stdout.write(`Writing configuration file: ${file}\n`))
  })

const reportBlocks = (outcome: ExtractPackageOutcome): boolean => outcome.reportChanged && !outcome.local

const messagesBlock = (outcome: ExtractPackageOutcome): boolean => (outcome.local ? outcome.errors > 0 : outcome.errors + outcome.warnings > 0)

const failureOf = (outcome: ExtractPackageOutcome): boolean => reportBlocks(outcome) || messagesBlock(outcome)

const reportNoticeOf = (outcome: ExtractPackageOutcome): string =>
  reportBlocks(outcome) ? 'api-extractor: the API report changed; run with --local to update it\n' : ''

const currentExitCode = (): number => (typeof process.exitCode === 'number' ? process.exitCode : 0)

const exitCodeFor = (outcome: ExtractPackageOutcome): number => (failureOf(outcome) ? 1 : currentExitCode())

const reportOutcomeOf = (outcome: ExtractPackageOutcome): void => {
  outcome.messages.forEach((message) => process.stderr.write(`${message.messageId}: ${message.item}\n`))
  process.stderr.write(reportNoticeOf(outcome))
  process.exitCode = exitCodeFor(outcome)
  process.stdout.write(`${outcome.packageName} ${outcome.packageVersion}: wrote ${outcome.written.length} artifact(s)\n`)
}

const runExtraction = (request: { readonly folder: string; readonly configFile: string | undefined; readonly local: boolean }) =>
  Effect.gen(function* () {
    const outcome = yield* extractPackage(request)
    yield* Effect.sync(() => reportOutcomeOf(outcome))
  })

const issueTextOf = (error: ExtractPackageError): Option.Option<string> => Option.filter(Option.fromNullishOr('issue' in error ? error.issue : undefined), Predicate.isString)

const messageTextOf = (error: ExtractPackageError): string => (error instanceof Error ? error.message : 'the extraction failed')

const failureText = (error: ExtractPackageError): string => Option.getOrElse(issueTextOf(error), () => messageTextOf(error))

const program = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const parsed = parsedArguments(argv)
    if (parsed.command === 'init') return yield* initialize(path)(parsed.folder)
    return yield* runExtraction({ folder: parsed.folder, configFile: parsed.configFile, local: parsed.local }).pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          process.stderr.write(`api-extractor: ${failureText(error)}\n`)
          process.exitCode = 1
        }),
      ),
    )
  })

const main = program(process.argv.slice(2)).pipe(Effect.provide(platformLayer))
NodeRuntime.runMain(main)
