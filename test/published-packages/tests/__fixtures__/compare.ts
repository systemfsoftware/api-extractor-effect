import { Effect, Schema } from 'effect'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DifferenceSide } from './differences.js'
import { namespaceMatchedDifferencesOf } from './namespace-compare.js'
import {
  missingFilePathOf,
  namespaceMetadataPathOf,
  namespaceReportPathOf,
  NEXT_ERROR_FILE,
  nextFilePathOf,
  OUTPUT_FILES,
  preparedPackageDirectory,
  ROLLUP_OUTPUTS,
  type RollupOutput,
} from './prepared.js'
import { PublishedPackagesError } from './published-packages-error.schema.js'
import { reportDifferencePartsOf } from './report.js'
import { rollupDifferencePartsOf } from './rollup.js'

const NamespaceMetadataJson = Schema.fromJsonString(
  Schema.Struct({
    aliases: Schema.Array(Schema.Struct({ alias: Schema.String, name: Schema.String })),
  }),
)
const MissingExportItemJson = Schema.Struct({
  typeName: Schema.String,
  declaration: Schema.String,
  emittedName: Schema.String,
  localName: Schema.String,
  sourceFile: Schema.String,
})
const NextErrorJson = Schema.fromJsonString(
  Schema.Struct({
    tag: Schema.Literal('MissingExport'),
    typeName: Schema.String,
    declaration: Schema.String,
    missing: Schema.Array(MissingExportItemJson),
  }),
)

const microsoftPathOf = (packageName: string, file: string): string =>
  join(preparedPackageDirectory(packageName), 'microsoft', file)

const readTextFor = (packageName: string, file: string): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: (): string => readFileSync(microsoftPathOf(packageName, file), 'utf8'),
    catch: (cause) => new PublishedPackagesError({ packageName, tool: 'microsoft', step: `reading ${file}`, cause }),
  })

const readNextFileFor = (
  packageName: string,
  file: string,
  step: string,
): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: () => readFileSync(nextFilePathOf({ packageName, file }), 'utf8'),
    catch: (cause) => new PublishedPackagesError({ packageName, tool: 'next', step, cause }),
  })

const readNextReportFor = (packageName: string): Effect.Effect<string, PublishedPackagesError> =>
  readNextFileFor(packageName, OUTPUT_FILES.report, 'reading next report')

const readNamespaceReportFor = (packageName: string): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: () => readFileSync(namespaceReportPathOf(packageName), 'utf8'),
    catch: (cause) =>
      new PublishedPackagesError({ packageName, tool: 'microsoft', step: 'reading namespaced report', cause }),
  })

const readNamespaceMetadataFor = (
  packageName: string,
): Effect.Effect<{ readonly aliases: ReadonlyArray<{ readonly alias: string; readonly name: string }> }, PublishedPackagesError> =>
  Effect.gen(function* () {
    const text = yield* Effect.try({
      try: () => readFileSync(namespaceMetadataPathOf(packageName), 'utf8'),
      catch: (cause) =>
        new PublishedPackagesError({ packageName, tool: 'microsoft', step: 'reading namespaced metadata', cause }),
    })
    return yield* Schema.decodeEffect(NamespaceMetadataJson)(text).pipe(
      Effect.mapError(
        (cause) =>
          new PublishedPackagesError({ packageName, tool: 'microsoft', step: 'decoding namespaced metadata', cause }),
      ),
    )
  })

export const nextReportDifferencesOf = (request: {
  readonly packageName: string
}): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const next = yield* readNextReportFor(request.packageName)
    const microsoft = yield* readTextFor(request.packageName, OUTPUT_FILES.report)
    const differences = reportDifferencePartsOf({ ours: next, microsoft })
    if (!existsSync(namespaceMetadataPathOf(request.packageName))) return differences
    const [metadata, namespaceReport] = yield* Effect.all([
      readNamespaceMetadataFor(request.packageName),
      readNamespaceReportFor(request.packageName),
    ])
    return namespaceMatchedDifferencesOf({ differences, oursReport: next, namespaceReport, metadata })
  })

export const nextRollupDifferencesOf = (request: {
  readonly packageName: string
  readonly output: RollupOutput
}): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const next = yield* readNextFileFor(
      request.packageName,
      `${request.output}.d.ts`,
      `reading next ${request.output} rollup`,
    )
    const microsoft = yield* readTextFor(request.packageName, OUTPUT_FILES[request.output])
    return rollupDifferencePartsOf({ ours: next, microsoft })
  })

export const nextRollupTypecheckDiagnosticsOf = (
  packageName: string,
): Effect.Effect<ReadonlyArray<string>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const diagnostics: Array<string> = []
    for (const variant of ROLLUP_OUTPUTS) {
      const text = yield* readNextFileFor(
        packageName,
        `${variant}.typecheck.txt`,
        `reading next ${variant} rollup typecheck`,
      )
      diagnostics.push(...text.split('\n').filter((line) => line.trim() !== ''))
    }
    return diagnostics
  })

export const nextMissingExportOf = (
  packageName: string,
): Effect.Effect<
  {
    readonly typeName: string
    readonly declaration: string
    readonly missing: ReadonlyArray<typeof MissingExportItemJson.Type>
  },
  PublishedPackagesError
> =>
  Effect.gen(function* () {
    const text = yield* readNextFileFor(packageName, NEXT_ERROR_FILE, 'reading next missing-export error')
    const decoded = yield* Schema.decodeEffect(NextErrorJson)(text).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName, tool: 'next', step: 'decoding missing-export error', cause }),
      ),
    )
    return { typeName: decoded.typeName, declaration: decoded.declaration, missing: decoded.missing }
  })

const readMissingFileFor = (
  packageName: string,
  tool: 'next' | 'microsoft',
  file: string,
  step: string,
): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: () => readFileSync(missingFilePathOf({ packageName, tool, file }), 'utf8'),
    catch: (cause) => new PublishedPackagesError({ packageName, tool, step, cause }),
  })

export const nextMissingReportDifferencesOf = (request: {
  readonly packageName: string
}): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const next = yield* readMissingFileFor(
      request.packageName,
      'next',
      OUTPUT_FILES.report,
      'reading next missing-export report',
    )
    const microsoft = yield* readMissingFileFor(
      request.packageName,
      'microsoft',
      OUTPUT_FILES.report,
      'reading Microsoft missing-export report',
    )
    const differences = reportDifferencePartsOf({ ours: next, microsoft })
    if (!existsSync(namespaceMetadataPathOf(request.packageName))) return differences
    const [metadata, namespaceReport] = yield* Effect.all([
      readNamespaceMetadataFor(request.packageName),
      readNamespaceReportFor(request.packageName),
    ])
    return namespaceMatchedDifferencesOf({ differences, oursReport: next, namespaceReport, metadata })
  })

export const nextMissingRollupDifferencesOf = (request: {
  readonly packageName: string
  readonly output: RollupOutput
}): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const next = yield* readMissingFileFor(
      request.packageName,
      'next',
      `${request.output}.d.ts`,
      `reading next missing-export ${request.output} rollup`,
    )
    const microsoft = yield* readMissingFileFor(
      request.packageName,
      'microsoft',
      OUTPUT_FILES[request.output],
      `reading Microsoft missing-export ${request.output} rollup`,
    )
    return rollupDifferencePartsOf({ ours: next, microsoft })
  })

export const nextMissingRollupTypecheckDiagnosticsOf = (
  packageName: string,
): Effect.Effect<ReadonlyArray<string>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const diagnostics: Array<string> = []
    for (const variant of ROLLUP_OUTPUTS) {
      const text = yield* readMissingFileFor(
        packageName,
        'next',
        `${variant}.typecheck.txt`,
        `reading next missing-export ${variant} rollup typecheck`,
      )
      diagnostics.push(...text.split('\n').filter((line) => line.trim() !== ''))
    }
    return diagnostics
  })
