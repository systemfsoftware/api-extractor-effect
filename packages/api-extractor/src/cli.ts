import { Effect, FileSystem, Layer, Match, Option, Path, Schema } from 'effect'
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
import { PackageNameManifest } from './front-end/package-source.schema.js'
import { layer as extractionInputLayer } from './input/node-extraction-input.js'
import { ExtractionInput, type ExtractionSpec } from './input/extraction-input.service.js'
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
  | { readonly kind: 'usage'; readonly scope: Command | 'global'; readonly detail: string }

const ESC = '\u001b'
const bold = (text: string): string => `${ESC}[1m${text}${ESC}[22m`
const cyan = (text: string): string => `${ESC}[36m${text}${ESC}[39m`
const yellow = (text: string): string => `${ESC}[33m${text}${ESC}[39m`
const red = (text: string): string => `${ESC}[31m${text}${ESC}[39m`
const green = (text: string): string => `${ESC}[32m${text}${ESC}[39m`
const textLines = (...rows: ReadonlyArray<string>): string => `${rows.join('\n')}\n`
const TSC_FOLDER_OPTION = '--typescript-compiler' + '-folder'

const packageNameOfText = (text: string): Effect.Effect<string | undefined, never> =>
  Schema.decodeEffect(Schema.fromJsonString(PackageNameManifest))(text).pipe(
    Effect.map((manifest) => manifest.name),
    Effect.orElseSucceed(() => undefined),
  )

const packageNameAt = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (folder: string): Effect.Effect<string | undefined, never> => {
  const readAt = (current: string): Effect.Effect<string | undefined, never> =>
    Effect.gen(function* () {
      const manifest = path.join(current, 'package.json')
      const exists = yield* fileSystem.exists(manifest).pipe(Effect.orElseSucceed(() => false))
      return exists
        ? yield* fileSystem.readFileString(manifest).pipe(Effect.flatMap(packageNameOfText), Effect.orElseSucceed(() => undefined))
        : yield* Option.match(parentFolderOf(path)(current), {
            onNone: () => Effect.undefined,
            onSome: readAt,
          })
    })
  return readAt(path.resolve(folder))
}

const compilerFolderIssueOf = (name: string | undefined): string | undefined =>
  Match.value(name).pipe(
    Match.when(undefined, () => `The path specified in the ${TSC_FOLDER_OPTION} parameter is not a package.`),
    Match.when((value) => value !== 'typescript', () => `The path specified in the ${TSC_FOLDER_OPTION} parameter is not a TypeScript compiler package.`),
    Match.orElse(() => undefined),
  )

const ensureCompilerFolder = (issue: string | undefined): Effect.Effect<void, string, never> =>
  issue === undefined ? Effect.void : Effect.fail(issue)

const validateCompilerFolder = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (parsed: ParsedArguments): Effect.Effect<void, string, never> =>
  Option.match(Option.fromNullishOr(parsed.typescriptCompilerFolder), {
    onNone: () => Effect.void,
    onSome: (folder) =>
      Effect.gen(function* () {
        const exists = yield* fileSystem.exists(path.resolve(folder)).pipe(Effect.orElseSucceed(() => false))
        if (!exists) return yield* Effect.fail(`The path specified in the ${TSC_FOLDER_OPTION} parameter does not exist.`)
        const name = yield* packageNameAt(path, fileSystem)(folder)
        return yield* ensureCompilerFolder(compilerFolderIssueOf(name))
      }),
  })

const banner = (): string => bold(`api-extractor ${packageManifest.version} ${cyan(' - https://api-extractor.com/')}\n`)

const globalUsage = (): string => textLines('usage: api-extractor [-h] [-d] <command> ...')

const runUsage = (): string =>
  textLines(
    'usage: api-extractor run [-h] [-c FILE] [-l] [-v] [--diagnostics]',
    `                         [${TSC_FOLDER_OPTION} PATH]`,
    '                         [--print-api-report-diff]',
    ' '.repeat(25),
  )

const initUsage = (): string => textLines('usage: api-extractor init [-h]')

const globalHelp = (): string =>
  textLines(
    'usage: api-extractor [-h] [-d] <command> ...',
    '',
    'API Extractor helps you build better TypeScript libraries. It analyzes the ',
    'main entry point for your package, collects the inventory of exported ',
    'declarations, and then generates three kinds of output: an API report file (.',
    'api.md) to facilitate reviews, a declaration rollup (.d.ts) to be published ',
    'with your NPM package, and a doc model file (.api.json) to be used with a ',
    'documentation tool such as api-documenter. For details, please visit the web ',
    'site.',
    '',
    'Positional arguments:',
    '  <command>',
    '    init       Create an api-extractor.json config file',
    '    run        Invoke API Extractor on a project',
    '',
    'Optional arguments:',
    '  -h, --help   Show this help message and exit.',
    '  -d, --debug  Show the full call stack if an error occurs while executing ',
    '               the tool',
    '',
    bold('For detailed help about a specific command, use: api-extractor <command> \n-h'),
  )

const runHelp = (): string =>
  textLines(
    'usage: api-extractor run [-h] [-c FILE] [-l] [-v] [--diagnostics]',
    `                         [${TSC_FOLDER_OPTION} PATH]`,
    '                         [--print-api-report-diff]',
    ' '.repeat(25),
    '',
    'Invoke API Extractor on a project',
    '',
    'Optional arguments:',
    '  -h, --help            Show this help message and exit.',
    '  -c FILE, --config FILE',
    '                        Use the specified api-extractor.json file path, ',
    '                        rather than guessing its location',
    '  -l, --local           Indicates that API Extractor is running as part of a ',
    '                        local build, e.g. on a developer\'s machine. This ',
    '                        disables certain validation that would normally be ',
    '                        performed for a ship/production build. For example, ',
    '                        the *.api.md report file is automatically copied in a ',
    '                        local build.',
    '  -v, --verbose         Show additional informational messages in the output.',
    '  --diagnostics         Show diagnostic messages used for troubleshooting ',
    '                        problems with API Extractor. This flag also enables ',
    '                        the "--verbose" flag.',
    `  ${TSC_FOLDER_OPTION} PATH`,
    '                        API Extractor uses its own TypeScript compiler engine ',
    '                        to analyze your project. If your project is built ',
    '                        with a significantly different TypeScript version, ',
    '                        sometimes API Extractor may report compilation errors ',
    '                        due to differences in the system typings (e.g. lib.',
    '                        dom.d.ts). You can use the ',
    '                        "--typescriptCompilerFolder" option to specify the ',
    '                        folder path where you installed the TypeScript ',
    '                        package, and API Extractor\'s compiler will use those ',
    '                        system typings instead.',
    '  --print-api-report-diff',
    '                        If provided, then any differences between the actual ',
    '                        and expected API reports will be printed on the ',
    '                        console. Note that the diff is not printed if the ',
    '                        expected API report file has not been created yet.',
  )

const initHelp = (): string =>
  textLines(
    'usage: api-extractor init [-h]',
    '',
    'Use this command when setting up API Extractor for a new project. It writes ',
    'an api-extractor.json config file template with code comments that describe ',
    'all the settings. The file will be written in the current directory.',
    '',
    'Optional arguments:',
    '  -h, --help  Show this help message and exit.',
  )

const usageOf = (scope: Command | 'global'): string =>
  Match.value(scope).pipe(
    Match.when('run', runUsage),
    Match.when('init', initUsage),
    Match.orElse(globalUsage),
  )

const helpOf = (scope: Command | 'global'): string =>
  Match.value(scope).pipe(
    Match.when('run', runHelp),
    Match.when('init', initHelp),
    Match.orElse(globalHelp),
  )

const missingValue = (scope: Command, option: string): ParsedOutcome => ({
  kind: 'usage',
  scope,
  detail: `argument "${option}": Expected one argument. null`,
})

const parentFolderOf = (path: Path.Path) => (folder: string): Option.Option<string> =>
  Option.filter(Option.some(path.dirname(folder)), (parent) => parent !== folder)

const findConfigIn = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (start: string): Effect.Effect<string | undefined, PlatformError, never> => {
  const search = (current: string): Effect.Effect<string | undefined, PlatformError, never> =>
    Effect.gen(function* () {
      const candidate = path.join(current, CONFIG_FILE_NAME)
      const exists = yield* fileSystem.exists(candidate)
      return exists
        ? candidate
        : yield* Option.match(parentFolderOf(path)(current), {
            onNone: () => Effect.undefined,
            onSome: search,
          })
    })
  return search(path.resolve(start))
}

type ParseState = {
  readonly command: Command | undefined
  readonly configFile: string | undefined
  readonly local: boolean
  readonly verbose: boolean
  readonly diagnostics: boolean
  readonly debug: boolean
  readonly typescriptCompilerFolder: string | undefined
  readonly printApiReportDiff: boolean
  readonly index: number
  readonly outcome: ParsedOutcome | undefined
}

const initialState: ParseState = {
  command: undefined,
  configFile: undefined,
  local: false,
  verbose: false,
  diagnostics: false,
  debug: false,
  typescriptCompilerFolder: undefined,
  printApiReportDiff: false,
  index: 0,
  outcome: undefined,
}

const usageOutcome = (scope: Command | 'global', detail: string): ParsedOutcome => ({ kind: 'usage', scope, detail })
const unrecognized = (argument: string): string => `Unrecognized arguments: ${argument}.`
const withOutcome = (state: ParseState, outcome: ParsedOutcome): ParseState => ({ ...state, outcome })
const withCommand = (state: ParseState, command: Command): ParseState => ({ ...state, command, index: state.index + 1 })
const withConfigValue = (state: ParseState, configFile: string): ParseState => ({ ...state, configFile, index: state.index + 1 })
const nextArg = (argv: ReadonlyArray<string>, index: number): string | undefined => argv[index]
const nextArgOrEmpty = (argv: ReadonlyArray<string>, index: number): string => nextArg(argv, index) ?? ''
const isHelpFlag = (argument: string): boolean => argument === '-h' || argument === '--help'
const isDebugFlag = (argument: string): boolean => argument === '-d' || argument === '--debug'
const isFlag = (argument: string): boolean => argument.startsWith('-')
const isConfigFlag = (argument: string): boolean => argument === '--config' || argument === '-c'
const isLocalFlag = (argument: string): boolean => argument === '--local' || argument === '-l'
const isVerboseFlag = (argument: string): boolean => argument === '--verbose' || argument === '-v'

const withConfig = (state: ParseState, argv: ReadonlyArray<string>): ParseState =>
  state.index + 1 >= argv.length
    ? withOutcome(state, missingValue('run', '-c/--config'))
    : ({
        ...state,
        configFile: nextArgOrEmpty(argv, state.index + 1),
        index: state.index + 2,
      })

const withCompilerFolder = (state: ParseState, argv: ReadonlyArray<string>): ParseState =>
  state.index + 1 >= argv.length
    ? withOutcome(state, missingValue('run', TSC_FOLDER_OPTION))
    : ({
        ...state,
        typescriptCompilerFolder: nextArgOrEmpty(argv, state.index + 1),
        index: state.index + 2,
      })

const stepRun = (state: ParseState, argv: ReadonlyArray<string>, argument: string): ParseState =>
  Match.value(argument).pipe(
    Match.when(isConfigFlag, () => withConfig(state, argv)),
    Match.when((value) => value.startsWith('--config='), (value) => withConfigValue(state, value.slice('--config='.length))),
    Match.when((value) => value === TSC_FOLDER_OPTION, () => withCompilerFolder(state, argv)),
    Match.when((value) => value.startsWith(`${TSC_FOLDER_OPTION}=`), (value) => ({ ...state, typescriptCompilerFolder: value.slice(`${TSC_FOLDER_OPTION}=`.length), index: state.index + 1 })),
    Match.when(isLocalFlag, () => ({ ...state, local: true, index: state.index + 1 })),
    Match.when(isVerboseFlag, () => ({ ...state, verbose: true, index: state.index + 1 })),
    Match.when((value) => value === '--diagnostics', () => ({ ...state, diagnostics: true, index: state.index + 1 })),
    Match.when((value) => value === '--print-api-report-diff', () => ({ ...state, printApiReportDiff: true, index: state.index + 1 })),
    Match.when(isFlag, (value) => withOutcome(state, usageOutcome('run', unrecognized(value)))),
    Match.orElse(() => withOutcome(state, usageOutcome('run', unrecognized(argument)))),
  )

const stepInit = (state: ParseState, argument: string): ParseState =>
  withOutcome(state, usageOutcome('init', unrecognized(argument)))

const stepWithoutCommand = (state: ParseState, argument: string): ParseState =>
  Match.value(argument).pipe(
    Match.when('init', () => withCommand(state, 'init')),
    Match.when('run', () => withCommand(state, 'run')),
    Match.when(isFlag, () => withOutcome(state, usageOutcome('global', 'too few arguments'))),
    Match.orElse((value) => withOutcome(state, usageOutcome('global', `argument "<command>": Invalid choice: ${value} (choose from [init, run])`))),
  )

const stepCommandPresent = (state: ParseState, argv: ReadonlyArray<string>, argument: string): ParseState =>
  Match.value(state.command).pipe(
    Match.when(undefined, () => stepWithoutCommand(state, argument)),
    Match.when('init', () => stepInit(state, argument)),
    Match.when('run', () => stepRun(state, argv, argument)),
    Match.orElse(() => state),
  )

const stepPresent = (state: ParseState, argv: ReadonlyArray<string>, argument: string): ParseState =>
  Match.value(argument).pipe(
    Match.when(isHelpFlag, () => withOutcome(state, { kind: 'help', scope: state.command ?? 'global' })),
    Match.when(isDebugFlag, () => ({ ...state, debug: true, index: state.index + 1 })),
    Match.orElse(() => stepCommandPresent(state, argv, argument)),
  )

const globalOutcomeOf = (state: ParseState): ParsedOutcome =>
  Match.value(state).pipe(
    Match.when((current) => current.debug, () => usageOutcome('global', 'too few arguments')),
    Match.when((current) => current.index > 0, () => usageOutcome('global', 'too few arguments')),
    Match.orElse((): ParsedOutcome => ({ kind: 'help', scope: 'global' })),
  )

const finalOutcomeOf = (state: ParseState): ParsedOutcome =>
  state.command === undefined
    ? globalOutcomeOf(state)
    : ({
        kind: 'run',
        parsed: {
          command: state.command,
          configFile: state.configFile,
          local: state.local,
          verbose: state.verbose,
          diagnostics: state.diagnostics,
          debug: state.debug,
          typescriptCompilerFolder: state.typescriptCompilerFolder,
          printApiReportDiff: state.printApiReportDiff,
        },
      })

const stepArgument = (state: ParseState, argv: ReadonlyArray<string>): ParseState => {
  const argument = nextArg(argv, state.index)
  return argument === undefined
    ? withOutcome(state, finalOutcomeOf(state))
    : stepPresent(state, argv, argument)
}

const parseLoop = (argv: ReadonlyArray<string>, state: ParseState): ParsedOutcome => {
  const next = stepArgument(state, argv)
  return next.outcome === undefined ? parseLoop(argv, next) : next.outcome
}

const parseArguments = (argv: ReadonlyArray<string>): ParsedOutcome => parseLoop(argv, initialState)

const initialize = (path: Path.Path) => (folder: string): Effect.Effect<void, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const file = path.resolve(folder, CONFIG_FILE_NAME)
    const exists = yield* fileSystem.exists(file)
    if (exists) {
      yield* Effect.sync(() => {
        process.stdout.write(`${red('The output file already exists:')}\n\n  ${file}\n\n`)
        process.stderr.write(`\n${red('ERROR: Unable to write output file')}\n`)
        process.exitCode = 1
      })
      return
    }
    yield* fileSystem.writeFileString(file, API_EXTRACTOR_TEMPLATE)
    yield* Effect.sync(() => {
      process.stdout.write(`${green('Writing file: ')}${file}\n`)
      process.stdout.write('\nThe recommended location for this file is in the project\'s "config" subfolder,\nor else in the top-level folder with package.json.\n')
    })
  })

const shortPathOf = (path: Path.Path) => (file: string): string => {
  const relative = path.relative(process.cwd(), file)
  return relative === '' ? file : relative
}

type ReportTag = 'New' | 'Changed'

const nonLocalPrefixOf = (tag: ReportTag): string =>
  Match.value(tag).pipe(
    Match.when('New', () => 'The API report file is missing.'),
    Match.orElse(() => 'You have changed the API signature for this project.'),
  )

const localWarningLine = (tag: ReportTag, expected: string, reportFile: string): string =>
  tag === 'New'
    ? `Warning: The API report file was missing, so a new file was created. Please add this file to Git:\n${reportFile}`
    : `Warning: You have changed the API signature for this project. Updating ${expected}`

const nonLocalWarningLine = (tag: ReportTag, actual: string, expected: string): string =>
  `Warning: ${nonLocalPrefixOf(tag)} Please copy the file "${actual}" to "${expected}", or perform a local build (which does this automatically). See the Git repo documentation for more info.`

const warningLineOf = (outcome: ExtractPackageOutcome, tag: ReportTag, actual: string, expected: string, reportFile: string): string =>
  outcome.local
    ? localWarningLine(tag, expected, reportFile)
    : nonLocalWarningLine(tag, actual, expected)

const reportWarnings = (path: Path.Path) => (outcome: ExtractPackageOutcome): ReadonlyArray<string> =>
  outcome.reports.flatMap((report) => {
    const actual = shortPathOf(path)(report.tempFile)
    const expected = shortPathOf(path)(report.file)
    const warningOf = (tag: ReportTag): ReadonlyArray<string> => [warningLineOf(outcome, tag, actual, expected, report.file)]
    return Match.value(report.outcome).pipe(
      Match.tag('Unchanged', (): ReadonlyArray<string> => []),
      Match.tag('New', () => warningOf('New')),
      Match.tag('Changed', () => warningOf('Changed')),
      Match.exhaustive,
    )
  })

const reportBlocks = (outcome: ExtractPackageOutcome): boolean => outcome.reportChanged && !outcome.local

const messagesBlock = (outcome: ExtractPackageOutcome): boolean => (outcome.local ? outcome.errors > 0 : outcome.errors + outcome.warnings > 0)

const failureOf = (outcome: ExtractPackageOutcome): boolean => reportBlocks(outcome) || messagesBlock(outcome)

const diagnosticsText = (configFile: string): string =>
  `\n============================================================\nDIAGNOSTIC: Configuration file\n============================================================\n${configFile}\n============================================================\n`

const writeStdout = (text: string): void => {
  process.stdout.write(text)
}

const writeStderr = (text: string): void => {
  process.stderr.write(text)
}

const coloredStderrLine = (line: string): string =>
  Match.value(line).pipe(
    Match.when((value) => value.startsWith('Error: '), (value) => red(value)),
    Match.when((value) => value.startsWith('Warning: '), (value) => yellow(value)),
    Match.orElse((value) => value),
  )

const writeVerboseLines = (lines: ReadonlyArray<string>): void => {
  lines.forEach((line) => writeStdout(`${cyan(line)}\n`))
}

const writeStderrLines = (lines: ReadonlyArray<string>): void => {
  lines.forEach((line) => writeStderr(`${coloredStderrLine(line)}\n`))
}

const writeDiagnostics = (configFile: string) => (parsed: ParsedArguments): void => {
  if (parsed.diagnostics) writeStdout(diagnosticsText(configFile))
}

const verboseEnabled = (parsed: ParsedArguments): boolean => parsed.verbose || parsed.diagnostics

const writeVerbose = (outcome: ExtractPackageOutcome) => (parsed: ParsedArguments): void => {
  if (verboseEnabled(parsed)) writeVerboseLines(outcome.verboseLines)
}

type CompletionKind = 'errors' | 'warnings' | 'success'

const otherCompletionKind = (outcome: ExtractPackageOutcome): CompletionKind =>
  failureOf(outcome) ? 'warnings' : 'success'

const completionKindOf = (outcome: ExtractPackageOutcome): CompletionKind =>
  outcome.errors > 0 ? 'errors' : otherCompletionKind(outcome)

const completionLineOf = (outcome: ExtractPackageOutcome): string =>
  Match.value(completionKindOf(outcome)).pipe(
    Match.when('errors', () => `\n${red('API Extractor completed with errors')}\n`),
    Match.when('warnings', () => `\n${yellow('API Extractor completed with warnings')}\n`),
    Match.when('success', () => '\nAPI Extractor completed successfully\n'),
    Match.exhaustive,
  )

const exitCodeOf = (failure: boolean): number => failure ? 1 : 0

const reportOutcomeOf = (path: Path.Path) => (outcome: ExtractPackageOutcome, parsed: ParsedArguments, configFile: string): void => {
  writeDiagnostics(configFile)(parsed)
  writeVerbose(outcome)(parsed)
  writeStderrLines(reportWarnings(path)(outcome))
  writeStderrLines(outcome.consoleLines)
  writeStdout(completionLineOf(outcome))
  process.exitCode = exitCodeOf(failureOf(outcome))
}

type CliError = ExtractPackageError | string

const isString = (value: unknown): value is string => typeof value === 'string'
const isError = (value: unknown): value is Error => value instanceof Error

const errorTextOf = (error: Exclude<CliError, string>): string =>
  'message' in error ? error.message : error.issue

const describeError = (error: CliError): string => isString(error) ? error : errorTextOf(error)

const foundConfigOf = (found: string | undefined): Effect.Effect<string, string, never> =>
  found === undefined
    ? Effect.fail(`Unable to find an ${CONFIG_FILE_NAME} file`)
    : Effect.succeed(found)

const ensureConfigExists = (configFile: string) => (file: string) => (exists: boolean): Effect.Effect<string, string, never> =>
  exists ? Effect.succeed(file) : Effect.fail(`Config file not found: ${configFile}`)

const explicitConfigOf = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (configFile: string): Effect.Effect<string, PlatformError | string, never> =>
  Effect.gen(function* () {
    const file = path.resolve(configFile)
    const exists = yield* fileSystem.exists(file)
    return yield* ensureConfigExists(configFile)(file)(exists)
  })

const resolveConfiguration = (path: Path.Path, fileSystem: FileSystem.FileSystem) => (parsed: ParsedArguments): Effect.Effect<string, PlatformError | string, never> =>
  Option.match(Option.fromNullishOr(parsed.configFile), {
    onSome: explicitConfigOf(path, fileSystem),
    onNone: () => Effect.flatMap(findConfigIn(path, fileSystem)(process.cwd()), foundConfigOf),
  })

const withDotPrefix = (relative: string): string => relative.startsWith('.') ? relative : `./${relative}`
const relativeToCwd = (path: Path.Path) => (file: string): string => path.relative(process.cwd(), file)

const displayConfigOf = (path: Path.Path) => (file: string): string => {
  const relative = relativeToCwd(path)(file)
  return relative === '' ? file : withDotPrefix(relative)
}

const SKIP_LIB_CHECK_WARNING = 'API Extractor was invoked with skipLibCheck. This is not recommended and may cause incorrect type analysis.'

const compilerOptionsOf = (spec: ExtractionSpec): Schema.Json | undefined =>
  Option.match(Option.fromNullishOr(spec.source.compilerOverride), {
    onNone: () => undefined,
    onSome: (override) => override.tsconfig['compilerOptions'],
  })

const skipLibCheckFlagOf = (options: Schema.Json | undefined): boolean =>
  Option.match(Option.fromNullishOr(options), {
    onNone: () => false,
    onSome: (present) => Schema.is(Schema.JsonObject)(present) && present['skipLibCheck'] === true,
  })

const skipLibCheckOption = (spec: ExtractionSpec): boolean => skipLibCheckFlagOf(compilerOptionsOf(spec))

const skipLibCheckText = (text: string): boolean => {
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  return /"skipLibCheck"\s*:\s*true\b/.test(stripped)
}

const skipLibCheckInTsconfigFile = (fileSystem: FileSystem.FileSystem, spec: ExtractionSpec): Effect.Effect<boolean, PlatformError, never> =>
  Effect.gen(function* () {
    const exists = yield* fileSystem.exists(spec.source.tsconfigPath)
    return exists
      ? skipLibCheckText(yield* fileSystem.readFileString(spec.source.tsconfigPath))
      : false
  })

const skipLibCheckInTsconfig = (fileSystem: FileSystem.FileSystem, spec: ExtractionSpec): Effect.Effect<boolean, PlatformError, never> =>
  spec.source.compilerOverride !== undefined
    ? Effect.succeed(skipLibCheckOption(spec))
    : skipLibCheckInTsconfigFile(fileSystem, spec)

const shouldWarnSkipLibCheck = (spec: ExtractionSpec) => (alreadyEnabled: boolean): boolean =>
  spec.source.skipLibCheck === true && !alreadyEnabled

const skipLibCheckWarning = (fileSystem: FileSystem.FileSystem, spec: ExtractionSpec): Effect.Effect<void, PlatformError, never> =>
  Effect.flatMap(skipLibCheckInTsconfig(fileSystem, spec), (alreadyEnabled) =>
    shouldWarnSkipLibCheck(spec)(alreadyEnabled)
      ? Effect.sync(() => writeStdout(`${cyan(SKIP_LIB_CHECK_WARNING)}\n`))
      : Effect.void,
  )

const runExtraction = (parsed: ParsedArguments) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const fileSystem = yield* FileSystem.FileSystem
    yield* validateCompilerFolder(path, fileSystem)(parsed)
    const configFile = yield* resolveConfiguration(path, fileSystem)(parsed)
    const spec = yield* Effect.flatMap(ExtractionInput, (input) => input.load({ folder: process.cwd(), configFile }))
    yield* Effect.sync(() => {
      if (parsed.configFile === undefined) writeStdout(`Using configuration from ${displayConfigOf(path)(configFile)}\n`)
    })
    yield* skipLibCheckWarning(fileSystem, spec)
    yield* Effect.sync(() => {
      writeStdout(`Analysis will use the bundled TypeScript version ${typescriptManifest.version}\n`)
    })
    const outcome = yield* extractPackage({ folder: process.cwd(), configFile, local: parsed.local })
    yield* Effect.sync(() => reportOutcomeOf(path)(outcome, parsed, configFile))
  })

const runCommandOf = (path: Path.Path) => (parsed: ParsedArguments) =>
  Match.value(parsed).pipe(
    Match.when({ command: 'init' }, () => initialize(path)(process.cwd())),
    Match.when({ command: 'run' }, (run) => runExtraction(run)),
    Match.exhaustive,
  )

const programOutcomeOf = (path: Path.Path) => (parsed: ParsedOutcome) =>
  Match.value(parsed).pipe(
    Match.when({ kind: 'help' }, (help) => Effect.sync(() => writeStdout(helpOf(help.scope)))),
    Match.when({ kind: 'usage' }, (usage) =>
      Effect.sync(() => {
        writeStdout(usageOf(usage.scope))
        writeStderr(`api-extractor${usage.scope === 'global' ? '' : ` ${usage.scope}`}: error: ${usage.detail}\n\n`)
        process.exitCode = 2
      }),
    ),
    Match.when({ kind: 'run' }, (run) => runCommandOf(path)(run.parsed)),
    Match.exhaustive,
  )

const program = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    yield* Effect.sync(() => writeStdout(`\n${banner()}\n`))
    const parsed = parseArguments(argv)
    return yield* programOutcomeOf(path)(parsed)
  })

const debugMode = (argv: ReadonlyArray<string>): boolean => argv.includes('-d') || argv.includes('--debug')

const stackOf = (error: CliError): string | undefined => isError(error) ? error.stack : undefined
const plainDetailOf = (error: CliError): string => describeError(error).trim()
const stackedDetailOf = (error: CliError): string => stackOf(error) ?? plainDetailOf(error)

const failure = (debug: boolean) => (error: CliError): Effect.Effect<void> =>
  Effect.sync(() => {
    if (debug) writeStderr(`\n${stackedDetailOf(error)}\n`)
    else writeStderr(`\n${red(`ERROR: ${plainDetailOf(error)}`)}\n`)
    process.exitCode = 1
  })

const argv = process.argv.slice(2)
const main = program(argv).pipe(Effect.catch(failure(debugMode(argv))), Effect.provide(platformLayer))
NodeRuntime.runMain(main)
