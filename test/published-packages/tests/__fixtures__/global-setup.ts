import { NodeServices } from '@effect/platform-node'
import { extractOutputs } from '@systemfsoftware/api-extractor-next'
import { Effect, Schema, Stream } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, posix, resolve } from 'node:path'
import { jsonText } from './json-text.js'
import { messagesFromStderr, messagesText } from './messages.js'
import { buildNamespaceEntry } from './namespace-reachability.js'
import { NEW_EXTRACTOR_ONLY_PACKAGES, PUBLISHED_PACKAGES, type PublishedPackage } from './packages.js'
import {
  NAMESPACE_CONFIG_FILE,
  NAMESPACE_OUTPUT_DIRECTORY,
  namespaceMetadataPathOf,
  namespaceOutputDirectoryOf,
  namespaceReportPathOf,
  OUTPUT_FILES,
  PREPARED_ROOT,
  preparedPackageDirectory,
  nextErrorPathOf,
  nextFilePathOf,
  ROLLUP_OUTPUTS,
  TOOL_NAMES,
  TOOL_OUTPUT_FILES,
  type RollupOutput,
  type ToolName,
} from './prepared.js'
import { PublishedPackagesError } from './published-packages-error.schema.js'

const requireFromHere = createRequire(import.meta.url)

const PREPARE_CONCURRENCY = 4
const NamespaceMetadataJson = Schema.fromJsonString(
  Schema.Struct({
    aliases: Schema.Array(Schema.Struct({ alias: Schema.String, name: Schema.String })),
  }),
  { space: 2 },
)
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

const packageRootOf = (packageName: string): string => dirname(requireFromHere.resolve(`${packageName}/package.json`))

const cliPathOf = (tool: ToolName): string =>
  tool === 'ours'
    ? join(packageRootOf('@systemfsoftware/api-extractor'), 'dist', 'cli.mjs')
    : join(packageRootOf('@microsoft/api-extractor'), 'bin', 'api-extractor')

const tscPathOf = (): string => join(packageRootOf('typescript'), 'bin', 'tsc')

const configFileNameOf = (tool: ToolName): string => (tool === 'ours' ? 'api-extractor.json' : 'api-extractor.microsoft.json')

const outputDirectoryOf = (packageName: string, tool: ToolName | 'next'): string =>
  join(preparedPackageDirectory(packageName), tool)

const outputPathOf = (packageName: string, tool: ToolName | 'next', file: string): string =>
  join(outputDirectoryOf(packageName, tool), file)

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

const namespaceConfigOf = (folder: string, entry: string) => ({
  projectFolder: folder,
  mainEntryPointFilePath: `<projectFolder>/${entry}`,
  compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
  apiReport: {
    enabled: true,
    reportFileName: OUTPUT_FILES.report,
    reportFolder: `<projectFolder>/${NAMESPACE_OUTPUT_DIRECTORY}/`,
    reportTempFolder: `<projectFolder>/${NAMESPACE_OUTPUT_DIRECTORY}/temp/`,
  },
  docModel: { enabled: false },
  dtsRollup: { enabled: false },
  tsdocMetadata: { enabled: false },
  newlineKind: 'lf',
  messages: MESSAGE_RULES,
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

const prepareDirectory = (pkg: PublishedPackage, folder: string): Effect.Effect<void, PublishedPackagesError> =>
  Effect.gen(function* () {
    const tsconfigText = yield* jsonText(tsconfigOf(pkg.entry)).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName: pkg.name, tool: 'both', step: 'encoding tsconfig', cause }),
      ),
    )
    const configs = yield* Effect.forEach(TOOL_NAMES, (tool: ToolName) =>
      jsonText(configOf(pkg, folder, tool)).pipe(
        Effect.map((text): readonly [ToolName, string] => [tool, text]),
        Effect.mapError(
          (cause) =>
            new PublishedPackagesError({
              packageName: pkg.name,
              tool,
              step: 'encoding api-extractor config',
              cause,
            }),
        ),
      ),
    )
    yield* Effect.try({
      try: () => {
        rmSync(folder, { recursive: true, force: true })
        mkdirSync(folder, { recursive: true })
        const sourceRoot = packageRootOf(pkg.name)
        copyFileSync(join(sourceRoot, 'package.json'), join(folder, 'package.json'))
        copyDeclarations(sourceRoot, folder)
        symlinkSync(resolve(sourceRoot, '..', '..'), join(folder, 'node_modules'), 'dir')
        writeFileSync(join(folder, 'tsconfig.json'), tsconfigText)
        for (const [tool, text] of configs) {
          mkdirSync(outputDirectoryOf(pkg.name, tool), { recursive: true })
          writeFileSync(join(folder, configFileNameOf(tool)), text)
        }
        mkdirSync(outputDirectoryOf(pkg.name, 'next'), { recursive: true })
      },
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'both',
          step: 'preparing package directory',
          cause,
        }),
    })
  })

type ToolRun = {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

const runTool = (
  tool: ToolName,
  folder: string,
  configFileName = configFileNameOf(tool),
): Effect.Effect<ToolRun, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          process.execPath,
          [cliPathOf(tool), 'run', '--local', '--config', join(folder, configFileName)],
          {
            cwd: folder,
            stdout: 'pipe',
            stderr: 'pipe',
            env: { NO_COLOR: '1', FORCE_COLOR: '0' },
            extendEnv: true,
          },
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
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const result = yield* runTool(tool, folder).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({ packageName: pkg.name, tool, step: 'starting extractor', cause }),
      ),
    )
    if (result.exitCode !== 0) {
      return yield* new PublishedPackagesError({
        packageName: pkg.name,
        tool,
        step: 'running extractor',
        cause: result,
      })
    }
    const missing = TOOL_OUTPUT_FILES.filter((file) => !existsSync(outputPathOf(pkg.name, tool, file)))
    if (missing.length > 0) {
      return yield* new PublishedPackagesError({
        packageName: pkg.name,
        tool,
        step: 'verifying extractor outputs',
        cause: missing,
      })
    }
    const messages = messagesFromStderr(result.stderr)
    const encodedMessages = yield* messagesText(messages).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName: pkg.name, tool, step: 'encoding messages', cause }),
      ),
    )
    yield* Effect.try({
      try: () => writeFileSync(outputPathOf(pkg.name, tool, OUTPUT_FILES.messages), encodedMessages),
      catch: (cause) =>
        new PublishedPackagesError({ packageName: pkg.name, tool, step: 'writing messages', cause }),
    })
  })

const writeNextFile = (pkg: PublishedPackage, file: string, text: string): Effect.Effect<void, PublishedPackagesError> =>
  Effect.try({
    try: () => writeFileSync(nextFilePathOf({ packageName: pkg.name, file }), text),
    catch: (cause) =>
      new PublishedPackagesError({
        packageName: pkg.name,
        tool: 'next',
        step: `writing next ${file}`,
        cause,
      }),
  })

const errorLinesOf = (stdout: string, stderr: string): ReadonlyArray<string> =>
  `${stdout}${stderr}`.split('\n').filter((line) => /error TS\d+/.test(line))

const ownErrorLinesOf = (variant: RollupOutput, lines: ReadonlyArray<string>): ReadonlyArray<string> => {
  const file = `next/${variant}.d.ts`
  return lines.filter((line) => line.startsWith(`${file}(`) || line.startsWith(`${file}:`))
}

const typecheckRollup = (
  pkg: PublishedPackage,
  folder: string,
  variant: RollupOutput,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          process.execPath,
          [
            tscPathOf(), '--noEmit', '--strict', '--skipLibCheck', 'false', '--target', 'es2022',
            '--module', 'nodenext', '--moduleResolution', 'nodenext', '--pretty', 'false', `next/${variant}.d.ts`,
          ],
          { cwd: folder, stdout: 'pipe', stderr: 'pipe', env: { NO_COLOR: '1', FORCE_COLOR: '0' }, extendEnv: true },
        ),
      ).pipe(
        Effect.mapError(
          (cause) =>
            new PublishedPackagesError({
              packageName: pkg.name,
              tool: 'next',
              step: `starting rollup typecheck for ${variant}`,
              cause,
            }),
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
      const lines = errorLinesOf(stdout, stderr)
      if (exitCode !== 0 && lines.length === 0) {
        return yield* new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'next',
          step: `running rollup typecheck for ${variant}`,
          cause: `${stdout}${stderr}`,
        })
      }
      const own = ownErrorLinesOf(variant, lines)
      yield* writeNextFile(pkg, `${variant}.typecheck.txt`, own.length === 0 ? '' : `${own.join('\n')}\n`)
    }),
  ).pipe(
    Effect.mapError((cause) =>
      Schema.is(PublishedPackagesError)(cause)
        ? cause
        : new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: `running rollup typecheck for ${variant}`,
            cause,
          }),
    ),
  )

const runNext = (
  pkg: PublishedPackage,
  folder: string,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const request = {
      projectFolder: folder,
      entryPoint: pkg.entry,
      tsconfigFilePath: 'tsconfig.json',
      packageName: pkg.name,
    }
    const result = yield* extractOutputs(request).pipe(
      Effect.map((value) => ({ ok: true as const, value })),
      Effect.catchTag('MissingExport', (error) =>
        Effect.succeed({
          ok: false as const,
          error: { tag: error._tag, typeName: error.typeName, declaration: error.declaration },
        })),
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: 'running next extractor',
            cause,
          }),
      ),
    )
    if (!result.ok) {
      const errorText = yield* jsonText(result.error).pipe(
        Effect.mapError(
          (cause) =>
            new PublishedPackagesError({
              packageName: pkg.name,
              tool: 'next',
              step: 'encoding next extractor error',
              cause,
            }),
        ),
      )
      yield* Effect.try({
        try: () => writeFileSync(nextErrorPathOf(pkg.name), errorText),
        catch: (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: 'writing next extractor error',
            cause,
          }),
      })
      return
    }
    yield* writeNextFile(pkg, OUTPUT_FILES.report, result.value.reportText)
    for (const variant of ROLLUP_OUTPUTS) {
      yield* writeNextFile(pkg, `${variant}.d.ts`, result.value.rollups[variant])
    }
    for (const variant of ROLLUP_OUTPUTS) {
      yield* typecheckRollup(pkg, folder, variant)
    }
  })

const runNamespaceEntry = (
  pkg: PublishedPackage,
  folder: string,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const result = yield* Effect.try({
      try: () => buildNamespaceEntry({ folder, entry: pkg.entry }),
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'microsoft',
          step: 'building the namespaced entry',
          cause,
        }),
    })
    if (result === undefined) return
    const metadataText = yield* Schema.encodeEffect(NamespaceMetadataJson)(result.metadata).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'microsoft',
            step: 'encoding namespaced entry metadata',
            cause,
          }),
      ),
    )
    yield* Effect.try({
      try: () => writeFileSync(namespaceMetadataPathOf(pkg.name), metadataText),
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'microsoft',
          step: 'writing namespaced entry metadata',
          cause,
        }),
    })
    const configText = yield* jsonText(namespaceConfigOf(folder, result.entry)).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'microsoft',
            step: 'encoding namespaced api-extractor config',
            cause,
          }),
      ),
    )
    yield* Effect.try({
      try: () => {
        mkdirSync(namespaceOutputDirectoryOf(pkg.name), { recursive: true })
        writeFileSync(join(folder, NAMESPACE_CONFIG_FILE), configText)
      },
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'microsoft',
          step: 'writing namespaced api-extractor config',
          cause,
        }),
    })
    const run = yield* runTool('microsoft', folder, NAMESPACE_CONFIG_FILE).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'microsoft',
            step: 'starting extractor on namespaced entry',
            cause,
          }),
      ),
    )
    if (run.exitCode !== 0) {
      return yield* new PublishedPackagesError({
        packageName: pkg.name,
        tool: 'microsoft',
        step: `running extractor on namespaced entry (exit ${run.exitCode})`,
        cause: run,
      })
    }
    if (!existsSync(namespaceReportPathOf(pkg.name))) {
      return yield* new PublishedPackagesError({
        packageName: pkg.name,
        tool: 'microsoft',
        step: 'verifying namespaced extractor report',
        cause: run,
      })
    }
  })

const preparePackage = (
  pkg: PublishedPackage,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const folder = preparedPackageDirectory(pkg.name)
    yield* prepareDirectory(pkg, folder)
    if (!NEW_EXTRACTOR_ONLY_PACKAGES.has(pkg.name)) yield* runAndCheck(pkg, 'ours', folder)
    yield* runAndCheck(pkg, 'microsoft', folder)
    yield* runNext(pkg, folder)
    yield* runNamespaceEntry(pkg, folder)
  })

const prepareAll: Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =
  Effect.gen(function* () {
    yield* Effect.try({
      try: () => {
        rmSync(PREPARED_ROOT, { recursive: true, force: true })
        mkdirSync(PREPARED_ROOT, { recursive: true })
      },
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: 'published-packages',
          tool: 'both',
          step: 'clearing prepared root',
          cause,
        }),
    })
    yield* Effect.forEach(PUBLISHED_PACKAGES, (pkg) => preparePackage(pkg), { concurrency: PREPARE_CONCURRENCY })
  })

export const setup = (): Promise<void> =>
  Effect.runPromise(prepareAll.pipe(Effect.provide(NodeServices.layer)))
