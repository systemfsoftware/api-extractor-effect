import { NodeRuntime, NodeServices } from '@effect/platform-node'
import { Effect, FileSystem, Match, Path, Schema } from 'effect'
import packageManifest from '../package.json' with { type: 'json' }
import { CliError, Command, Flag } from 'effect/cli'
import { ReportDiffers } from './cli.schema.js'
import { missingExportFixOf } from './errors.schema.js'
import {
  extractOutputs,
  ExtractFailure,
  MissingExport,
  type CompilerFailure,
} from './mod.js'
import type { RollupFile } from './request.schema.js'

type Mode = 'check' | 'update'
type CauseValue = ExtractFailure['cause']

const isMessageValue = (value: CauseValue): value is { readonly message: string } =>
  typeof value === 'object' && value !== null && 'message' in value && typeof value.message === 'string'

const causeTextOf = (value: CauseValue): string => {
  if (isMessageValue(value)) return value.message
  return typeof value === 'string' ? value : `a failure of type ${typeof value}`
}

const missingExportReportOf = (error: MissingExport): string => {
  if (error.missing.length === 0) return error.message
  return error.missing.map((item) => {
    const fix = missingExportFixOf(item)
    return `Missing export in entry point "${item.entryPoint}": declaration "${item.declaration}" in ${item.declarationFile} mentions "${item.typeName}". ${fix}`
  }).join('\n')
}

const failureTextOf = (error: CompilerFailure | ReportDiffers): string => {
  if (Schema.is(MissingExport)(error)) return missingExportReportOf(error)
  if (Schema.is(ExtractFailure)(error)) {
    return `API extraction failed while ${error.step}: ${causeTextOf(error.cause)}`
  }
  return error.message
}

const firstLinesThatDifferOf = (report: string, extracted: string): ReadonlyArray<string> => {
  const reportLines = report.split('\n')
  const extractedLines = extracted.split('\n')
  const lines: Array<string> = []
  const count = Math.max(reportLines.length, extractedLines.length)
  for (let index = 0; index < count && lines.length < 6; index += 1) {
    if (reportLines[index] !== extractedLines[index]) {
      lines.push(`line ${index + 1} report: ${reportLines[index] ?? '(end of file)'}`)
      lines.push(`line ${index + 1} extracted: ${extractedLines[index] ?? '(end of file)'}`)
    }
  }
  return lines
}

const writeFileAt = (
  projectFolder: string,
  file: RollupFile,
): Effect.Effect<void, ExtractFailure, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const target = path.join(projectFolder, file.fileName)
    yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true }).pipe(
      Effect.mapError((cause) => ExtractFailure.make({ step: `create the folder for ${file.fileName}`, cause })),
    )
    yield* fileSystem.writeFileString(target, file.text).pipe(
      Effect.mapError((cause) => ExtractFailure.make({ step: `write ${file.fileName}`, cause })),
    )
  })

const runCommand = (
  mode: Mode,
  options: { readonly declarations: string; readonly tsconfig: string },
): Effect.Effect<void, CompilerFailure | ReportDiffers, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const projectFolder = process.cwd()
    const relative = path.relative(projectFolder, path.resolve(projectFolder, options.declarations))
    const declarationsFolder = relative === '' ? '.' : relative.split(path.sep).join('/')
    const result = yield* extractOutputs({
      projectFolder,
      tsconfigFilePath: options.tsconfig,
      declarationsFolder,
    })
    const written: Array<string> = []
    if (mode === 'update') {
      yield* writeFileAt(projectFolder, { fileName: result.reportFileName, text: result.reportText })
      written.push(result.reportFileName)
    } else {
      const reportPath = path.join(projectFolder, result.reportFileName)
      const exists = yield* fileSystem.exists(reportPath).pipe(
        Effect.mapError((cause) => ExtractFailure.make({ step: `check ${result.reportFileName}`, cause })),
      )
      if (!exists) {
        return yield* ReportDiffers.make({ fileName: result.reportFileName, missing: true, differences: [] })
      }
      const existing = yield* fileSystem.readFileString(reportPath).pipe(
        Effect.mapError((cause) => ExtractFailure.make({ step: `read ${result.reportFileName}`, cause })),
      )
      if (existing !== result.reportText) {
        return yield* ReportDiffers.make({
          fileName: result.reportFileName,
          differences: firstLinesThatDifferOf(existing, result.reportText),
        })
      }
    }
    for (const file of result.declarationFiles) {
      yield* writeFileAt(projectFolder, file)
      written.push(file.fileName)
    }
    yield* Effect.sync(() => { process.stdout.write(`wrote ${written.join(', ')}\n`) })
  })

const declarationsFlag = Flag.String('declarations').pipe(
  Flag.withDescription('Folder that holds the raw declarations the bundler wrote'),
)
const tsconfigFlag = Flag.String('tsconfig').pipe(
  Flag.withDefault('tsconfig.json'),
  Flag.withDescription('TypeScript configuration file that lists the declarations'),
)
const commandOf = (mode: Mode) =>
  Command.make(mode, { declarations: declarationsFlag, tsconfig: tsconfigFlag }, (options) =>
    runCommand(mode, options)).pipe(
    Command.withDescription(mode === 'check'
      ? 'Check the API report and write the public declarations'
      : 'Write the API report and the public declarations'),
  )
const root = Command.make('api-extractor').pipe(
  Command.withDescription('Write a package API report and the declaration files package.json exports names'),
  Command.withSubcommands([commandOf('check'), commandOf('update')]),
)

const renderAndExit = (error: CompilerFailure | ReportDiffers | CliError.CliError) =>
  Effect.sync(() => {
    if (CliError.isCliError(error)) {
      process.exitCode = Match.value(error).pipe(
        Match.tag('ShowHelp', (help) => (help.errors.length > 0 ? 2 : 0)),
        Match.orElse(() => {
          process.stderr.write(`${error.message}\n`)
          return 2
        }),
      )
      return
    }
    process.stderr.write(`${failureTextOf(error)}\n`)
    process.exitCode = 1
  })

const main = Command.runWith(root, { version: packageManifest.version })(process.argv.slice(2)).pipe(
  Effect.catch((error) => renderAndExit(error)),
  Effect.catchDefect((defect) => Effect.sync(() => {
    process.stderr.write(`${causeTextOf(defect)}\n`)
    process.exitCode = 1
  })),
)

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)), { disableErrorReporting: true })
