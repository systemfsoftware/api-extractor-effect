import { Effect, FileSystem, Layer, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { NodeServices, NodeRuntime } from '@effect/platform-node'
import packageManifest from '../package.json' with { type: 'json' }
import typescriptManifest from 'typescript/package.json' with { type: 'json' }
import { layer as declarationParserLayer } from './front-end/oxc-declaration-parser.js'
import { layer as isolatedEmitterLayer } from './front-end/oxc-isolated-emitter.js'
import { layer as compilerEmitterLayer } from './front-end/typescript-declaration-emitter.js'
import { operatingSystemFiles } from './front-end/typescript-program-files.layer.js'
import type { CompilerUnavailable } from './front-end/front-end-error.schema.js'
import { API_EXTRACTOR_TEMPLATE } from './input/api-extractor-template.js'
import { layer as extractionInputLayer } from './input/node-extraction-input.js'
import { extractPackage } from './pipeline/extract-package.blueprint.js'
import type { ExtractPackageError } from './pipeline/extract-package.blueprint.js'
import type { ExtractPackageOutcome } from './pipeline/extraction-pipeline.schema.js'
import { layer as rollupBundlerLayer } from './output/rolldown-rollup-bundler.js'

const CONFIG_FILE_NAME = 'api-extractor.json'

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

type Command = 'run' | 'init'

type ParsedArguments = {
  readonly command: Command
  readonly folder: string
  readonly configFile: string | undefined
  readonly local: boolean
  readonly verbose: boolean
  readonly diagnostics: boolean
  readonly debug: boolean
  readonly typescriptCompilerFolder: string | undefined
  readonly printApiReportDiff: boolean
}

type ParsedOutcome =
  | { readonly kind: 'run'; readonly parsed: ParsedArguments }
  | { readonly kind: 'help'; readonly scope: Command | 'global' }
  | { readonly kind: 'version' }
  | { readonly kind: 'usage'; readonly scope: Command | 'global'; readonly detail: string }

const banner = (): string => `api-extractor ${packageManifest.version}  - https://api-extractor.com/`

const globalUsage = (): string =>
  `usage: api-extractor [-h] [-d] <command> ...`

const runUsage = (): string =>
  `usage: api-extractor run [-h] [-c FILE] [-l] [-v] [--diagnostics]
                         [--typescript-compiler-folder PATH]
                         [--print-api-report-diff]`

const initUsage = (): string => `usage: api-extractor init [-h]`

const globalHelp = (): string =>
  `${banner()}

${globalUsage()}

API Extractor helps you build better TypeScript libraries.  It analyzes the main
entry point for your package, collects the inventory of exported declarations,
and then generates three kinds of output: an API report file (.api.md) to
facilitate reviews, a declaration rollup (.d.ts) to be published with your NPM
package, and a doc model file (.api.json) to be used with a documentation tool
such as api-documenter.  For details, please visit the web site.

Positional arguments:
  <command>
    init       Create an api-extractor.json config file
    run        Invoke API Extractor on a project

Optional arguments:
  -h, --help   Show this help message and exit.
  -d, --debug  Show the full call stack if an error occurs while executing the tool

For detailed help about a specific command, use: api-extractor <command> -h
`

const runHelp = (): string =>
  `${banner()}

${runUsage()}

Invoke API Extractor on a project

Optional arguments:
  -h, --help            Show this help message and exit.
  -c FILE, --config FILE
                        Use the specified api-extractor.json file path, rather than guessing its location
  -l, --local           Indicates that API Extractor is running as part of a local build.
  -v, --verbose         Show additional informational messages in the output.
  --diagnostics         Show diagnostic messages used for troubleshooting problems with API Extractor.
                        This flag also enables the "--verbose" flag.
  --typescript-compiler-folder PATH
                        The folder path where the TypeScript package is installed.
  --print-api-report-diff
                        Print differences between the actual and expected API reports on the console.
`

const initHelp = (): string =>
  `${banner()}

${initUsage()}

Use this command when setting up API Extractor for a new project.  It writes an
api-extractor.json config file template with code comments that describe all the
settings.  The file will be written in the current directory.

Optional arguments:
  -h, --help  Show this help message and exit.
`

const usageOf = (scope: Command | 'global'): string =>
  scope === 'run' ? runUsage() : scope === 'init' ? initUsage() : globalUsage()

const helpOf = (scope: Command | 'global'): string =>
  scope === 'run' ? runHelp() : scope === 'init' ? initHelp() : globalHelp()

const missingValue = (scope: Command, option: string): ParsedOutcome => ({
  kind: 'usage',
  scope,
  detail: `The parameter "${option}" requires an argument.`,
})

const findConfigIn = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (start: string): Effect.Effect<string | undefined, PlatformError, never> =>
  Effect.gen(function* () {
    let current = path.resolve(start)
    while (true) {
      const candidate = path.join(current, CONFIG_FILE_NAME)
      if (yield* fileSystem.exists(candidate)) return candidate
      const parent = path.dirname(current)
      if (parent === current) return undefined
      current = parent
    }
  })

const parseArguments = (argv: ReadonlyArray<string>): ParsedOutcome => {
  if (argv.length === 0) return { kind: 'help', scope: 'global' }
  let command: Command | undefined
  let folder: string | undefined
  let configFile: string | undefined
  let local = false
  let verbose = false
  let diagnostics = false
  let debug = false
  let typescriptCompilerFolder: string | undefined
  let printApiReportDiff = false
  let index = 0
  while (index < argv.length) {
    const argument = argv[index] ?? ''
    if (argument === '-h' || argument === '--help') return { kind: 'help', scope: command ?? 'global' }
    if (argument === '-d' || argument === '--debug') {
      debug = true
      index += 1
      continue
    }
    if (command === undefined) {
      if (argument === '--version') return { kind: 'version' }
      if (argument === 'init' || argument === 'run') {
        command = argument
        index += 1
        continue
      }
      if (argument.startsWith('-')) return { kind: 'usage', scope: 'global', detail: `Unrecognized arguments: ${argument}.` }
      return { kind: 'usage', scope: 'global', detail: `Command not found: ${argument}` }
    }
    if (command === 'init') {
      if (argument.startsWith('-')) return { kind: 'usage', scope: 'init', detail: `Unrecognized arguments: ${argument}.` }
      if (folder !== undefined) return { kind: 'usage', scope: 'init', detail: `Unrecognized arguments: ${argument}.` }
      folder = argument
      index += 1
      continue
    }
    if (argument === '--config' || argument === '-c') {
      if (index + 1 >= argv.length) return missingValue('run', argument)
      configFile = argv[index + 1]
      index += 2
      continue
    }
    if (argument.startsWith('--config=')) {
      configFile = argument.slice('--config='.length)
      index += 1
      continue
    }
    if (argument === '--typescript-compiler-folder') {
      if (index + 1 >= argv.length) return missingValue('run', argument)
      typescriptCompilerFolder = argv[index + 1]
      index += 2
      continue
    }
    if (argument === '--local' || argument === '-l') {
      local = true
      index += 1
      continue
    }
    if (argument === '--verbose' || argument === '-v') {
      verbose = true
      index += 1
      continue
    }
    if (argument === '--diagnostics') {
      diagnostics = true
      index += 1
      continue
    }
    if (argument === '--print-api-report-diff') {
      printApiReportDiff = true
      index += 1
      continue
    }
    if (argument.startsWith('-')) return { kind: 'usage', scope: 'run', detail: `Unrecognized arguments: ${argument}.` }
    if (folder !== undefined) return { kind: 'usage', scope: 'run', detail: `Unrecognized arguments: ${argument}.` }
    folder = argument
    index += 1
  }
  if (command === undefined) return { kind: 'help', scope: 'global' }
  return {
    kind: 'run',
    parsed: {
      command,
      folder: folder ?? process.cwd(),
      configFile,
      local,
      verbose,
      diagnostics,
      debug,
      typescriptCompilerFolder,
      printApiReportDiff,
    },
  }
}

const initialize = (path: Path.Path) => (folder: string): Effect.Effect<void, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const file = path.resolve(folder, CONFIG_FILE_NAME)
    const exists = yield* fileSystem.exists(file)
    if (exists) {
      yield* Effect.sync(() => {
        process.stdout.write('The output file already exists:\n\n  ' + file + '\n\n')
        process.stderr.write('\nERROR: Unable to write output file\n')
        process.exitCode = 1
      })
      return
    }
    yield* fileSystem.writeFileString(file, API_EXTRACTOR_TEMPLATE)
    yield* Effect.sync(() => {
      process.stdout.write(`Writing file: ${file}\n`)
      process.stdout.write('\nThe recommended location for this file is in the project\'s "config" subfolder,\nor else in the top-level folder with package.json.\n')
    })
  })

const shortPathOf = (path: Path.Path) => (file: string): string => {
  const relative = path.relative(process.cwd(), file)
  return relative === '' ? file : relative
}

const reportWarnings = (path: Path.Path) => (outcome: ExtractPackageOutcome): ReadonlyArray<string> =>
  outcome.reports.flatMap((report) => {
    const actual = shortPathOf(path)(report.tempFile)
    const expected = shortPathOf(path)(report.file)
    if (report.outcome._tag === 'Unchanged') return []
    if (!outcome.local) {
      const prefix = report.outcome._tag === 'New'
        ? 'The API report file is missing.'
        : 'You have changed the API signature for this project.'
      return [`Warning: ${prefix} Please copy the file "${actual}" to "${expected}", or perform a local build (which does this automatically). See the Git repo documentation for more info.`]
    }
    return report.outcome._tag === 'New'
      ? [`Warning: The API report file was missing, so a new file was created. Please add this file to Git:\n${report.file}`]
      : [`Warning: You have changed the API signature for this project. Updating ${expected}`]
  })

const reportBlocks = (outcome: ExtractPackageOutcome): boolean => outcome.reportChanged && !outcome.local

const messagesBlock = (outcome: ExtractPackageOutcome): boolean => (outcome.local ? outcome.errors > 0 : outcome.errors + outcome.warnings > 0)

const failureOf = (outcome: ExtractPackageOutcome): boolean => reportBlocks(outcome) || messagesBlock(outcome)

const diagnosticsText = (configFile: string): string =>
  `\n============================================================\nDIAGNOSTIC: Configuration file\n============================================================\n${configFile}\n============================================================\n`

const reportOutcomeOf = (path: Path.Path) => (outcome: ExtractPackageOutcome, parsed: ParsedArguments, configFile: string): void => {
  if (parsed.diagnostics) process.stdout.write(diagnosticsText(configFile))
  if (parsed.verbose || parsed.diagnostics) {
    outcome.verboseLines.forEach((line) => process.stdout.write(`${line}\n`))
  }
  outcome.consoleLines.forEach((line) => process.stderr.write(`${line}\n`))
  reportWarnings(path)(outcome).forEach((line) => process.stderr.write(`${line}\n`))
  if (outcome.errors > 0) {
    process.stdout.write('\nAPI Extractor completed with errors\n')
  } else if (failureOf(outcome)) {
    process.stdout.write('\nAPI Extractor completed with warnings\n')
  } else {
    process.stdout.write('\nAPI Extractor completed successfully\n')
  }
  process.exitCode = failureOf(outcome) ? 1 : 0
}

const describeError = (error: ExtractPackageError | unknown): string => {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') return error.message
  return String(error)
}

const resolveConfiguration = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (parsed: ParsedArguments) =>
  Effect.gen(function* () {
    if (parsed.configFile !== undefined) {
      const file = path.resolve(parsed.configFile)
      const exists = yield* fileSystem.exists(file)
      if (!exists) return yield* Effect.fail(`Config file not found: ${parsed.configFile}`)
      return file
    }
    const found = yield* findConfigIn(path, fileSystem)(parsed.folder)
    return found === undefined ? yield* Effect.fail(`Unable to find an ${CONFIG_FILE_NAME} file`) : found
  })

const displayConfigOf = (path: Path.Path) => (file: string): string => {
  const relative = path.relative(process.cwd(), file)
  if (relative === '') return file
  return relative.startsWith('.') ? relative : `./${relative}`
}

const runExtraction = (parsed: ParsedArguments) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const fileSystem = yield* FileSystem.FileSystem
    const configFile = yield* resolveConfiguration(path, fileSystem)(parsed)
    yield* Effect.sync(() => {
      process.stdout.write(
        `${banner()}\n\nUsing configuration from ${displayConfigOf(path)(configFile)}\n` +
        `Analysis will use the bundled TypeScript version ${typescriptManifest.version}\n`,
      )
    })
    const outcome = yield* extractPackage({ folder: parsed.folder, configFile, local: parsed.local })
    yield* Effect.sync(() => reportOutcomeOf(path)(outcome, parsed, configFile))
  })

const program = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const parsed = parseArguments(argv)
    if (parsed.kind === 'help') {
      yield* Effect.sync(() => process.stdout.write(helpOf(parsed.scope)))
      return
    }
    if (parsed.kind === 'version') {
      yield* Effect.sync(() => process.stdout.write(`${banner()}\n`))
      return
    }
    if (parsed.kind === 'usage') {
      yield* Effect.sync(() => {
        process.stderr.write(`${banner()}\n\n${usageOf(parsed.scope)}\napi-extractor${parsed.scope === 'global' ? '' : ` ${parsed.scope}`}: error: ${parsed.detail}\n`)
        process.exitCode = 2
      })
      return
    }
    if (parsed.parsed.command === 'init') return yield* initialize(path)(parsed.parsed.folder)
    return yield* runExtraction(parsed.parsed)
  })

const debugMode = (argv: ReadonlyArray<string>): boolean => argv.includes('-d') || argv.includes('--debug')

const failure = (debug: boolean) => (error: ExtractPackageError | unknown): Effect.Effect<void> =>
  Effect.sync(() => {
    const detail = debug && error instanceof Error && error.stack !== undefined ? error.stack : describeError(error).trim()
    process.stderr.write(`\nERROR: ${detail}\n`)
    process.exitCode = 1
  })

const argv = process.argv.slice(2)
const main = program(argv).pipe(Effect.catch(failure(debugMode(argv))), Effect.provide(platformLayer))
NodeRuntime.runMain(main)
