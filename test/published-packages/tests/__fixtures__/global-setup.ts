import { NodeServices } from '@effect/platform-node'
import { extractOutputs } from '@systemfsoftware/api-extractor-next'
import { Effect, FileSystem, HashSet, Schema, Stream } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, posix, resolve } from 'node:path'
import { jsonText } from './json-text.js'
import { messagesFromStderr, messagesText } from './messages.js'
import { buildMissingExportsEntry, type MissingExportItem } from './missing-exports-entry.js'
import { buildNamespaceEntry } from './namespace-reachability.js'
import { NEW_EXTRACTOR_ONLY_PACKAGES, PUBLISHED_PACKAGES, type PublishedPackage } from './packages.js'
import {
  MISSING_OUTPUT_DIRECTORY,
  missingFilePathOf,
  NEXT_DIRECTORY,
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
const TYPE_SHIM_FILE = 'react-shim.d.ts'
// shortcut: React has no @types package in this test workspace; pin the peer types the published rollups import.
const REACT_SHIM = `declare module 'react' {
  export type ReactNode = unknown;
  export interface ProviderProps<T> {
    readonly value: T;
    readonly children?: ReactNode;
  }
  export type FC<P = {}> = (props: P) => ReactNode;
  export type FunctionComponentElement<P = {}> = { readonly type: unknown; readonly props: P };
  export interface Context<T> {
    readonly Provider: FC<ProviderProps<T>>;
    readonly Consumer: FC<{ readonly children?: (value: T) => ReactNode }>;
  }
}
`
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
        writeFileSync(join(folder, TYPE_SHIM_FILE), REACT_SHIM)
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

const writeTextAt = (
  pkg: PublishedPackage,
  step: string,
  targetPath: string,
  text: string,
): Effect.Effect<void, PublishedPackagesError> =>
  Effect.try({
    try: () => {
      mkdirSync(dirname(targetPath), { recursive: true })
      writeFileSync(targetPath, text)
    },
    catch: (cause) => new PublishedPackagesError({ packageName: pkg.name, tool: 'next', step, cause }),
  })

const writeNextFile = (pkg: PublishedPackage, file: string, text: string): Effect.Effect<void, PublishedPackagesError> =>
  writeTextAt(pkg, `writing next ${file}`, nextFilePathOf({ packageName: pkg.name, file }), text)

const errorLinesOf = (stdout: string, stderr: string): ReadonlyArray<string> =>
  `${stdout}${stderr}`.split('\n').filter((line) => /error TS\d+/.test(line))

const ownErrorLinesOf = (
  relativeFiles: ReadonlyArray<string>,
  lines: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  lines.filter((line) =>
    relativeFiles.some((relativeFile) =>
      line.startsWith(`${relativeFile}(`) || line.startsWith(`${relativeFile}:`)))

const tscErrorLinesOf = (
  pkg: PublishedPackage,
  folder: string,
  files: ReadonlyArray<string>,
  step: string,
): Effect.Effect<ReadonlyArray<string>, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          process.execPath,
          [
            tscPathOf(), '--ignoreConfig', '--noEmit', '--strict', '--skipLibCheck', 'false', '--target', 'es2022',
            '--module', 'nodenext', '--moduleResolution', 'nodenext', '--pretty', 'false', TYPE_SHIM_FILE,
            ...files,
          ],
          { cwd: folder, stdout: 'pipe', stderr: 'pipe', env: { NO_COLOR: '1', FORCE_COLOR: '0' }, extendEnv: true },
        ),
      ).pipe(
        Effect.mapError((cause) => new PublishedPackagesError({ packageName: pkg.name, tool: 'next', step, cause })),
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
        return yield* new PublishedPackagesError({ packageName: pkg.name, tool: 'next', step, cause: `${stdout}${stderr}` })
      }
      return lines
    }),
  ).pipe(
    Effect.mapError((cause) =>
      Schema.is(PublishedPackagesError)(cause)
        ? cause
        : new PublishedPackagesError({ packageName: pkg.name, tool: 'next', step, cause }),
    ),
  )

const diagnosticSuffixOf = (line: string): string => {
  const index = line.indexOf('error TS')
  return index === -1 ? line : line.slice(index)
}

const typecheckRollup = (
  pkg: PublishedPackage,
  folder: string,
  variant: RollupOutput,
  options: {
    readonly relativeFile?: string
    readonly relativeFiles?: ReadonlyArray<string>
    readonly sourceEntry?: string
    readonly diagnosticsPath: string
    readonly label: string
  },
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const relativeFiles = options.relativeFiles ?? [options.relativeFile ?? '']
    const lines = yield* tscErrorLinesOf(
      pkg,
      folder,
      relativeFiles,
      `running ${options.label} for ${variant}`,
    )
    const own = ownErrorLinesOf(relativeFiles, lines)
    let diagnostics = own
    if (own.length > 0) {
      // Published declarations can already fail strict checking; only diagnostics absent from the source entry are rollup errors.
      const sourceLines = yield* tscErrorLinesOf(
        pkg,
        folder,
        [options.sourceEntry ?? pkg.entry],
        `checking ${pkg.name} source diagnostics for ${options.label} for ${variant}`,
      )
      const sourceSuffixes = HashSet.fromIterable(sourceLines.map(diagnosticSuffixOf))
      diagnostics = own.filter((line) => !HashSet.has(sourceSuffixes, diagnosticSuffixOf(line)))
    }
    yield* writeTextAt(
      pkg,
      `writing ${options.label} diagnostics for ${variant}`,
      options.diagnosticsPath,
      diagnostics.length === 0 ? '' : `${diagnostics.join('\n')}\n`,
    )
  })

const missingConfigOf = (folder: string, entry: string) => {
  const outputFolder = `<projectFolder>/${MISSING_OUTPUT_DIRECTORY}/microsoft/`
  return {
    projectFolder: folder,
    mainEntryPointFilePath: `<projectFolder>/${entry}`,
    compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.json' },
    apiReport: {
      enabled: true,
      reportFileName: OUTPUT_FILES.report,
      reportFolder: outputFolder,
      reportTempFolder: `${outputFolder}temp/`,
    },
    docModel: { enabled: false },
    dtsRollup: {
      enabled: true,
      untrimmedFilePath: `${outputFolder}${OUTPUT_FILES.untrimmed}`,
      alphaTrimmedFilePath: `${outputFolder}${OUTPUT_FILES.alpha}`,
      betaTrimmedFilePath: `${outputFolder}${OUTPUT_FILES.beta}`,
      publicTrimmedFilePath: `${outputFolder}${OUTPUT_FILES.public}`,
    },
    tsdocMetadata: { enabled: false },
    newlineKind: 'lf',
    messages: MESSAGE_RULES,
  }
}

const normalizeExportPath = (value: string): string => (value.startsWith('./') ? value.slice(2) : value)
const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray => Array.isArray(value)
const declarationsPathOf = (value: Schema.Json | undefined): string | undefined => {
  if (typeof value === 'string') return /\.d\.[cm]?ts$/.test(value) ? value : undefined
  if (isJsonArray(value)) {
    for (const item of value) {
      const found = declarationsPathOf(item)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!Schema.is(Schema.JsonObject)(value)) return undefined
  if (Object.hasOwn(value, 'types')) {
    const found = declarationsPathOf(value['types'])
    if (found !== undefined) return found
  }
  for (const nested of Object.values(value)) {
    const found = declarationsPathOf(nested)
    if (found !== undefined) return found
  }
  return undefined
}
const entryFileOf = (packageJson: Schema.JsonObject, entryPoint: string): string => {
  const exportsValue = packageJson['exports']
  if (!Schema.is(Schema.JsonObject)(exportsValue)) return entryPoint
  const target = exportsValue[entryPoint]
  const path = declarationsPathOf(target)
  return path === undefined ? entryPoint : normalizeExportPath(path)
}

const runMissingExports = (
  pkg: PublishedPackage,
  folder: string,
  missing: ReadonlyArray<MissingExportItem>,
  entryPoint: string,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const packageJsonPath = join(folder, 'package.json')
    const originalPackageJson = readFileSync(packageJsonPath, 'utf8')
    const parsedPackageJson = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.JsonObject))(
      originalPackageJson,
    ).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: 'parsing package.json before the missing-exports entry',
            cause,
          }),
      ),
    )
    const scratch = yield* Effect.try({
      try: () => buildMissingExportsEntry({
        folder, entry: entryFileOf(parsedPackageJson, entryPoint), missing,
      }),
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'next',
          step: 'building the missing-exports entry',
          cause,
        }),
    })
    const configText = yield* jsonText(missingConfigOf(folder, scratch.entry)).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: 'encoding the missing-exports api-extractor config',
            cause,
          }),
      ),
    )
    yield* Effect.try({
      try: () => {
        mkdirSync(dirname(missingFilePathOf({ packageName: pkg.name, tool: 'microsoft', file: OUTPUT_FILES.report })), {
          recursive: true,
        })
        mkdirSync(dirname(missingFilePathOf({ packageName: pkg.name, tool: 'next', file: OUTPUT_FILES.report })), {
          recursive: true,
        })
        writeFileSync(join(folder, 'api-extractor.missing.json'), configText)
      },
      catch: (cause) =>
        new PublishedPackagesError({
          packageName: pkg.name,
          tool: 'next',
          step: 'writing the missing-exports api-extractor config',
          cause,
        }),
    })
    const microsoftRun = yield* runTool('microsoft', folder, 'api-extractor.missing.json').pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'microsoft',
            step: 'starting Microsoft extractor on the missing-exports entry',
            cause,
          }),
      ),
    )
    if (microsoftRun.exitCode !== 0) {
      return yield* new PublishedPackagesError({
        packageName: pkg.name,
        tool: 'microsoft',
        step: `running Microsoft extractor on the missing-exports entry (exit ${microsoftRun.exitCode})`,
        cause: microsoftRun,
      })
    }
    const requiredFiles = [OUTPUT_FILES.report, ...ROLLUP_OUTPUTS.map((variant) => `${variant}.d.ts`)]
    const absent = requiredFiles.filter(
      (file) => !existsSync(missingFilePathOf({ packageName: pkg.name, tool: 'microsoft', file })),
    )
    if (absent.length > 0) {
      return yield* new PublishedPackagesError({
        packageName: pkg.name,
        tool: 'microsoft',
        step: 'verifying missing-exports outputs',
        cause: absent,
      })
    }
    const scratchTypes = `./${scratch.entry}`
    const scratchPackageJson = yield* jsonText({
      ...parsedPackageJson,
      types: scratchTypes,
      exports: { '.': { types: scratchTypes } },
    }).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: 'encoding package.json for the missing-exports entry',
            cause,
          }),
      ),
    )
    writeFileSync(packageJsonPath, scratchPackageJson)
    const result = yield* extractOutputs({
      projectFolder: folder,
      entryPoint: scratch.entry,
      tsconfigFilePath: 'tsconfig.json',
      packageName: pkg.name,
    }).pipe(
      Effect.ensuring(Effect.sync(() => writeFileSync(packageJsonPath, originalPackageJson))),
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({
            packageName: pkg.name,
            tool: 'next',
            step: 'running next extractor on the missing-exports entry',
            cause,
          }),
      ),
    )
    yield* writeTextAt(
      pkg,
      'writing next missing-export report',
      missingFilePathOf({ packageName: pkg.name, tool: 'next', file: OUTPUT_FILES.report }),
      result.reportText,
    )
    for (const variant of ROLLUP_OUTPUTS) {
      yield* writeTextAt(
        pkg,
        `writing next missing-export ${variant} rollup`,
        missingFilePathOf({ packageName: pkg.name, tool: 'next', file: `${variant}.d.ts` }),
        result.rollups[variant],
      )
    }
    for (const variant of ROLLUP_OUTPUTS) {
      yield* typecheckRollup(pkg, folder, variant, {
        relativeFile: `${MISSING_OUTPUT_DIRECTORY}/next/${variant}.d.ts`,
        sourceEntry: scratch.entry,
        diagnosticsPath: missingFilePathOf({ packageName: pkg.name, tool: 'next', file: `${variant}.typecheck.txt` }),
        label: 'missing-export rollup typecheck',
      })
    }
  })

const runNext = (
  pkg: PublishedPackage,
  folder: string,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem> =>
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
          error: {
            tag: error._tag,
            entryPoint: error.entryPoint,
            typeName: error.typeName,
            declaration: error.declaration,
            missing: error.missing,
          },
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
      yield* writeTextAt(
        pkg,
        'writing next extractor error',
        nextErrorPathOf(pkg.name),
        errorText,
      )
      yield* runMissingExports(pkg, folder, result.error.missing, result.error.entryPoint)
      return
    }
    yield* writeNextFile(pkg, OUTPUT_FILES.report, result.value.reportText)
    for (const variant of ROLLUP_OUTPUTS) {
      const files = result.value.rollupFiles?.[variant]
      if (files === undefined) {
        yield* writeNextFile(pkg, `${variant}.d.ts`, result.value.rollups[variant])
        yield* typecheckRollup(pkg, folder, variant, {
          relativeFile: `${NEXT_DIRECTORY}/${variant}.d.ts`,
          diagnosticsPath: nextFilePathOf({ packageName: pkg.name, file: `${variant}.typecheck.txt` }),
          label: 'next rollup typecheck',
        })
        continue
      }
      const relativeFiles = [
        `${NEXT_DIRECTORY}/${variant}/${files.shared.fileName}`,
        ...files.extra.map((extra) => `${NEXT_DIRECTORY}/${variant}/${extra.fileName}`),
        ...files.entries.map((entry) => `${NEXT_DIRECTORY}/${variant}/${entry.fileName}`),
      ]
      yield* writeNextFile(pkg, `${variant}/${files.shared.fileName}`, files.shared.text)
      for (const extra of files.extra) {
        yield* writeNextFile(pkg, `${variant}/${extra.fileName}`, extra.text)
      }
      for (const entry of files.entries) {
        yield* writeNextFile(pkg, `${variant}/${entry.fileName}`, entry.text)
      }
      yield* typecheckRollup(pkg, folder, variant, {
        relativeFiles,
        diagnosticsPath: nextFilePathOf({ packageName: pkg.name, file: `${variant}.typecheck.txt` }),
        label: 'next rollup typecheck',
      })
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

export const preparePackage = (
  pkg: PublishedPackage,
): Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const folder = preparedPackageDirectory(pkg.name)
    yield* prepareDirectory(pkg, folder)
    if (!NEW_EXTRACTOR_ONLY_PACKAGES.has(pkg.name)) yield* runAndCheck(pkg, 'ours', folder)
    yield* runAndCheck(pkg, 'microsoft', folder)
    yield* runNext(pkg, folder)
    yield* runNamespaceEntry(pkg, folder)
  })

const prepareAll: Effect.Effect<void, PublishedPackagesError, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem> =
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
