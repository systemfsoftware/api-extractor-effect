import { Effect, Schema } from 'effect'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { docModelDifferencePartsOf, metadataDifferencePartsOf } from './doc-model.js'
import type { DifferenceSide } from './differences.js'
import { decodeMessages, type MessageEntry, messageDifferencePartsOf } from './messages.js'
import { namespaceMatchedDifferencesOf } from './namespace-compare.js'
import {
  namespaceMetadataPathOf,
  namespaceReportPathOf,
  OUTPUT_FILES,
  preparedPackageDirectory,
  type OutputName,
  type ToolName,
} from './prepared.js'
import { PublishedPackagesError } from './published-packages-error.schema.js'
import { reportDifferencePartsOf } from './report.js'
import { rollupDifferencePartsOf } from './rollup.js'

const JsonText = Schema.fromJsonString(Schema.Json, { space: 2 })
const NamespaceMetadataJson = Schema.fromJsonString(
  Schema.Struct({
    aliases: Schema.Array(Schema.Struct({ alias: Schema.String, name: Schema.String })),
  }),
)
const PLACEHOLDER_PACKAGE = '@tool/package'
const PLACEHOLDER_VERSION = '0.0.0'

const outputPathOf = (packageName: string, tool: ToolName, file: string): string =>
  join(preparedPackageDirectory(packageName), tool, file)

const readTextFor = (packageName: string, tool: ToolName, file: string): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: (): string => readFileSync(outputPathOf(packageName, tool, file), 'utf8'),
    catch: (cause) => new PublishedPackagesError({ packageName, tool, step: `reading ${file}`, cause }),
  })

const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray => Array.isArray(value)

const normalizedToolPackage = (entry: Schema.Json): Schema.Json =>
  Schema.is(Schema.JsonObject)(entry)
    ? Object.assign({}, entry, { packageName: PLACEHOLDER_PACKAGE, packageVersion: PLACEHOLDER_VERSION })
    : entry

const normalizeDocModel = (value: Schema.Json): Schema.Json => {
  if (!Schema.is(Schema.JsonObject)(value)) return value
  const metadata = value['metadata']
  if (!Schema.is(Schema.JsonObject)(metadata)) return value
  return Object.assign({}, value, {
    metadata: Object.assign({}, metadata, {
      toolPackage: PLACEHOLDER_PACKAGE,
      toolVersion: PLACEHOLDER_VERSION,
    }),
  })
}

const normalizeTsdocMetadata = (value: Schema.Json): Schema.Json => {
  if (!Schema.is(Schema.JsonObject)(value)) return value
  const packages = value['toolPackages']
  return isJsonArray(packages)
    ? Object.assign({}, value, { toolPackages: packages.map(normalizedToolPackage) })
    : value
}

const commentlessJsonText = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')

const readJsonFor = (
  packageName: string,
  tool: ToolName,
  file: string,
  prepareText: (text: string) => string,
  normalize: (value: Schema.Json) => Schema.Json,
): Effect.Effect<Schema.Json, PublishedPackagesError> =>
  Effect.gen(function* () {
    const text = yield* readTextFor(packageName, tool, file)
    const decoded = yield* Schema.decodeEffect(JsonText)(prepareText(text)).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName, tool, step: `decoding ${file}`, cause }),
      ),
    )
    return normalize(decoded)
  })

const readMessagesFor = (
  packageName: string,
  tool: ToolName,
): Effect.Effect<ReadonlyArray<MessageEntry>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const text = yield* readTextFor(packageName, tool, OUTPUT_FILES.messages)
    return yield* decodeMessages(text).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName, tool, step: `decoding ${OUTPUT_FILES.messages}`, cause }),
      ),
    )
  })

const textPairFor = (
  packageName: string,
  file: string,
  difference: (texts: { readonly ours: string; readonly microsoft: string }) => ReadonlyArray<DifferenceSide>,
): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const ours = yield* readTextFor(packageName, 'ours', file)
    const microsoft = yield* readTextFor(packageName, 'microsoft', file)
    return difference({ ours, microsoft })
  })

const jsonPairFor = (
  packageName: string,
  file: string,
  prepareText: (text: string) => string,
  normalize: (value: Schema.Json) => Schema.Json,
  difference: (values: { readonly ours: Schema.Json; readonly microsoft: Schema.Json }) => ReadonlyArray<DifferenceSide>,
): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const ours = yield* readJsonFor(packageName, 'ours', file, prepareText, normalize)
    const microsoft = yield* readJsonFor(packageName, 'microsoft', file, prepareText, normalize)
    return difference({ ours, microsoft })
  })

const messagesPairFor = (
  packageName: string,
): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const ours = yield* readMessagesFor(packageName, 'ours')
    const microsoft = yield* readMessagesFor(packageName, 'microsoft')
    return messageDifferencePartsOf({ ours, microsoft })
  })

const nextReportPathOf = (packageName: string): string =>
  join(preparedPackageDirectory(packageName), 'next', OUTPUT_FILES.report)

const readNextReportFor = (packageName: string): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: () => readFileSync(nextReportPathOf(packageName), 'utf8'),
    catch: (cause) =>
      new PublishedPackagesError({ packageName, tool: 'next', step: 'reading next report', cause }),
  })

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
    const microsoft = yield* readTextFor(request.packageName, 'microsoft', OUTPUT_FILES.report)
    const differences = reportDifferencePartsOf({ ours: next, microsoft })
    if (!existsSync(namespaceMetadataPathOf(request.packageName))) return differences
    const [metadata, namespaceReport] = yield* Effect.all([
      readNamespaceMetadataFor(request.packageName),
      readNamespaceReportFor(request.packageName),
    ])
    return namespaceMatchedDifferencesOf({ differences, oursReport: next, namespaceReport, metadata })
  })

const rollupOutputs = new Set<OutputName>(['untrimmed', 'alpha', 'beta', 'public'])

export const outputDifferencesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
}): Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError> => {
  if (request.output === 'report') {
    return textPairFor(request.packageName, OUTPUT_FILES.report, reportDifferencePartsOf)
  }
  if (rollupOutputs.has(request.output)) {
    return textPairFor(request.packageName, OUTPUT_FILES[request.output], rollupDifferencePartsOf)
  }
  if (request.output === 'doc-model') {
    return jsonPairFor(
      request.packageName,
      OUTPUT_FILES['doc-model'],
      (text) => text,
      normalizeDocModel,
      docModelDifferencePartsOf,
    )
  }
  if (request.output === 'metadata') {
    return jsonPairFor(
      request.packageName,
      OUTPUT_FILES.metadata,
      commentlessJsonText,
      normalizeTsdocMetadata,
      metadataDifferencePartsOf,
    )
  }
  return messagesPairFor(request.packageName)
}
