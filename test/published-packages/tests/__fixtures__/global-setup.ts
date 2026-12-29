import { NodeServices } from '@effect/platform-node'
import { Effect, Result, Stream } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, posix, resolve } from 'node:path'
import { jsonText } from './json-text.js'
import { messagesFromStderr, messagesText } from './messages.js'
import { PUBLISHED_PACKAGES, type PublishedPackage } from './packages.js'
import {
  OUTPUT_FILES,
  TOOL_NAMES,
  outputDirectory,
  outputPath,
  PREPARED_ROOT,
  preparedPackageDirectory,
  TOOL_OUTPUT_FILES,
  type ToolName,
} from './prepared.js'

const requireFromHere = createRequire(import.meta.url)

const PREPARE_CONCURRENCY = 4
const DECLARATION_FILE = /\.d\.(ts|mts|cts)$/

const WARNING_RULE = { logLevel: 'warning', addToApiReportFile: false }

const MESSAGE_RULES = {
  compilerMessageReporting: { default: { logLevel: 'warning' } },
  extractorMessageReporting: {
    default: WARNING_RULE,
    'ae-forgotten-export': WARNING_RULE,
    'ae-incompatible-release-tags': WARNING_RULE,
    'ae-internal-missing-underscore': WARNING_RULE,
    'ae-internal-mixed-release-tag': WARNING_RULE,
    'ae-undocumented': WARNING_RULE,
    'ae-unresolved-inheritdoc-reference': WARNING_RULE,
    'ae-unresolved-inheritdoc-base': WARNING_RULE,
    'ae-wrong-input-file-type': WARNING_RULE,
  },
  tsdocMessageReporting: { default: { logLevel: 'warning' } },
}

const errorMessageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const packageRootOf = (packageName: string): string => dirname(requireFromHere.resolve(`${packageName}/package.json`))

const cliPathOf = (tool: ToolName): string =>
  tool === 'ours'
    ? join(packageRootOf('@systemfsoftware/api-extractor'), 'dist', 'cli.mjs')
    : join(packageRootOf('@microsoft/api-extractor'), 'bin', 'api-extractor')

const configFileNameOf = (tool: ToolName): string => (tool === 'ours' ? 'api-extractor.json' : 'api-extractor.microsoft.json')

const outputFolderToken = (tool: ToolName): string => `<projectFolder>/${tool}/`

const outputFileToken = (tool: ToolName, file: string): string => `${outputFolderToken(tool)}${file}`

const tsconfigOf = (entry: string) => ({
  compilerOptions: {
    target: 'esnext',
    module: 'nodenext',
    moduleResolution: 'nodenext',
    strict: true,
    declaration: true,
    skipLibCheck: false,
  },
  include: [posix.dirname(entry)],
})

const configOf = (pkg: PublishedPackage, folder: string, tool: ToolName) => ({
  projectFolder: folder,
  mainEntryPointFilePath: `<projectFolder>/${pkg.entry}`,
  compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
  apiReport: {
    enabled: true,
    reportFileName: OUTPUT_FILES.report,
    reportFolder: outputFolderToken(tool),
    reportTempFolder: `${outputFolderToken(tool)}temp/`,
  },
  docModel: {
    enabled: true,
    apiJsonFilePath: outputFileToken(tool, OUTPUT_FILES['doc-model']),
  },
  dtsRollup: {
    enabled: true,
    untrimmedFilePath: outputFileToken(tool, OUTPUT_FILES.untrimmed),
    alphaTrimmedFilePath: outputFileToken(tool, OUTPUT_FILES.alpha),
    betaTrimmedFilePath: outputFileToken(tool, OUTPUT_FILES.beta),
    publicTrimmedFilePath: outputFileToken(tool, OUTPUT_FILES.public),
  },
  tsdocMetadata: {
    enabled: true,
    tsdocMetadataFilePath: outputFileToken(tool, OUTPUT_FILES.metadata),
  },
  newlineKind: 'lf',
  messages: MESSAGE_RULES,
})

const copyDeclarations = (source: string, destination: string): void => {
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.name !== 'node_modules' && entry.name !== '.git') {
      const sourcePath = join(source, entry.name)
      const destinationPath = join(destination, entry.name)
      if (entry.isDirectory()) {
        copyDeclarations(sourcePath, destinationPath)
      } else if (entry.isFile() && DECLARATION_FILE.test(entry.name)) {
        mkdirSync(dirname(destinationPath), { recursive: true })
        copyFileSync(sourcePath, destinationPath)
      }
    }
  }
}

const prepareDirectory = (pkg: PublishedPackage, folder: string): void => {
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const sourceRoot = packageRootOf(pkg.name)
  copyFileSync(join(sourceRoot, 'package.json'), join(folder, 'package.json'))
  copyDeclarations(sourceRoot, folder)
  symlinkSync(resolve(sourceRoot, '..', '..'), join(folder, 'node_modules'), 'dir')
  writeFileSync(join(folder, 'tsconfig.json'), jsonText(tsconfigOf(pkg.entry)))
  for (const tool of TOOL_NAMES) {
    mkdirSync(outputDirectory(pkg.name, tool), { recursive: true })
    writeFileSync(join(folder, configFileNameOf(tool)), jsonText(configOf(pkg, folder, tool)))
  }
}

type ToolRun = {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

const runTool = (
  tool: ToolName,
  folder: string,
): Effect.Effect<ToolRun, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          process.execPath,
          [cliPathOf(tool), 'run', '--local', '--config', join(folder, configFileNameOf(tool))],
          { cwd: folder, stdout: 'pipe', stderr: 'pipe' },
        ),
      )
      const [stdout, stderr] = yield* Effect.all(
        [
          Stream.decodeText(handle.stdout).pipe(Stream.mkString),
          Stream.decodeText(handle.stderr).pipe(Stream.mkString),
        ],
        { concurrency: 2 },
      )
      const exitCode = yield* handle.exitCode
      return { exitCode, stdout, stderr }
    }),
  )

const runAndCheck = (
  pkg: PublishedPackage,
  tool: ToolName,
  folder: string,
): Effect.Effect<void, Error, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const result = yield* runTool(tool, folder).pipe(
      Effect.mapError(
        (cause) =>
          new Error(`package ${pkg.name}@${pkg.version}: ${tool} failed to start: ${errorMessageOf(cause)}`, { cause }),
      ),
    )
    if (result.exitCode !== 0) {
      const detail = [result.stderr.trim(), result.stdout.trim()].filter((part) => part !== '').join('\n')
      return yield* Effect.fail(
        new Error(`package ${pkg.name}@${pkg.version}: ${tool} failed with exit code ${result.exitCode}: ${detail}`),
      )
    }
    const outputDir = outputDirectory(pkg.name, tool)
    const missing = TOOL_OUTPUT_FILES.filter((file) => !existsSync(join(outputDir, file)))
    if (missing.length > 0) {
      return yield* Effect.fail(new Error(`package ${pkg.name}@${pkg.version}: ${tool} wrote no ${missing.join(', ')}`))
    }
    const messages = messagesFromStderr(result.stderr)
    yield* Effect.try({
      try: () => writeFileSync(outputPath(pkg.name, tool, OUTPUT_FILES.messages), messagesText(messages)),
      catch: (cause) =>
        new Error(
          `package ${pkg.name}@${pkg.version}: ${tool} messages could not be written: ${errorMessageOf(cause)}`,
          { cause },
        ),
    })
  })

const preparePackage = (
  pkg: PublishedPackage,
): Effect.Effect<void, Error, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const folder = preparedPackageDirectory(pkg.name)
    yield* Effect.try({
      try: () => prepareDirectory(pkg, folder),
      catch: (cause) => new Error(`package ${pkg.name}@${pkg.version}: ${errorMessageOf(cause)}`, { cause }),
    })
    yield* runAndCheck(pkg, 'ours', folder)
    yield* runAndCheck(pkg, 'microsoft', folder)
  })

const prepareAll: Effect.Effect<void, Error, ChildProcessSpawner.ChildProcessSpawner> = Effect.gen(function* () {
  yield* Effect.try({
    try: () => {
      rmSync(PREPARED_ROOT, { recursive: true, force: true })
      mkdirSync(PREPARED_ROOT, { recursive: true })
    },
    catch: (cause) =>
      new Error(`Preparing published packages failed: clearing ${PREPARED_ROOT}: ${errorMessageOf(cause)}`, { cause }),
  })
  const outcomes = yield* Effect.forEach(
    PUBLISHED_PACKAGES,
    (pkg) => Effect.map(Effect.result(preparePackage(pkg)), (result) => ({ pkg, result })),
    { concurrency: PREPARE_CONCURRENCY },
  )
  const failures = outcomes.flatMap(({ result }) => {
    if (Result.isFailure(result)) return [result.failure.message]
    return []
  })
  if (failures.length > 0) {
    return yield* Effect.fail(new Error(`Preparing published packages failed:\n${failures.join('\n')}`))
  }
})

export const setup = (): Promise<void> =>
  Effect.runPromise(prepareAll.pipe(Effect.provide(NodeServices.layer)))
