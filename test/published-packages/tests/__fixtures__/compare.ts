import { Effect, Function, Order, Schema } from 'effect'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodeMessages, type MessageEntry, messageKeyOf } from './messages.js'
import { OUTPUT_FILES, preparedPackageDirectory, type ToolName } from './prepared.js'
import { PublishedPackagesError } from './published-packages-error.schema.js'

const decoder = new TextDecoder()
const encoder = new TextEncoder()
const JsonText = Schema.fromJsonString(Schema.Json, { space: 2 })
const PLACEHOLDER_PACKAGE = '@tool/package'
const PLACEHOLDER_VERSION = '0.0.0'

const outputPathOf = (packageName: string, tool: ToolName, file: string): string =>
  join(preparedPackageDirectory(packageName), tool, file)

const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray => Array.isArray(value)

const canonicalJson = (value: Schema.Json): Schema.Json => {
  if (Schema.is(Schema.JsonObject)(value)) {
    const entries = Object.entries(value).sort(([left], [right]) => Order.String(left, right))
    const sorted: Record<string, Schema.Json> = {}
    for (const [key, child] of entries) sorted[key] = canonicalJson(child)
    return sorted
  }
  if (isJsonArray(value)) return value.map(canonicalJson)
  return value
}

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

const readBytesFor = (packageName: string, tool: ToolName, file: string): Effect.Effect<Uint8Array, PublishedPackagesError> =>
  Effect.try({
    try: (): Uint8Array => readFileSync(outputPathOf(packageName, tool, file)),
    catch: (cause) => new PublishedPackagesError({ packageName, tool, step: `reading ${file}`, cause }),
  })

const readTextFor = (packageName: string, tool: ToolName, file: string): Effect.Effect<string, PublishedPackagesError> =>
  Effect.try({
    try: (): string => readFileSync(outputPathOf(packageName, tool, file), 'utf8'),
    catch: (cause) => new PublishedPackagesError({ packageName, tool, step: `reading ${file}`, cause }),
  })

const readJsonFor = (
  packageName: string,
  tool: ToolName,
  file: string,
  prepareText: (text: string) => string,
  normalize: (value: Schema.Json) => Schema.Json,
): Effect.Effect<Uint8Array, PublishedPackagesError> =>
  Effect.gen(function* () {
    const text = yield* readTextFor(packageName, tool, file)
    const decoded = yield* Schema.decodeEffect(JsonText)(prepareText(text)).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName, tool, step: `decoding ${file}`, cause }),
      ),
    )
    const canonical = canonicalJson(normalize(decoded))
    const encoded = yield* Schema.encodeEffect(JsonText)(canonical).pipe(
      Effect.mapError(
        (cause) => new PublishedPackagesError({ packageName, tool, step: `encoding ${file}`, cause }),
      ),
    )
    return encoder.encode(encoded)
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

export const readBytesOutput: {
  (request: { readonly packageName: string; readonly file: string }): (
    tool: ToolName,
  ) => Effect.Effect<Uint8Array, PublishedPackagesError>
  (tool: ToolName, request: { readonly packageName: string; readonly file: string }): Effect.Effect<
    Uint8Array,
    PublishedPackagesError
  >
} = Function.dual(2, (tool: ToolName, request: { readonly packageName: string; readonly file: string }) =>
  readBytesFor(request.packageName, tool, request.file),
)

export const readDocModelOutput: {
  (packageName: string): (tool: ToolName) => Effect.Effect<Uint8Array, PublishedPackagesError>
  (tool: ToolName, packageName: string): Effect.Effect<Uint8Array, PublishedPackagesError>
} = Function.dual(2, (tool: ToolName, packageName: string) =>
  readJsonFor(packageName, tool, OUTPUT_FILES['doc-model'], (text) => text, normalizeDocModel),
)

export const readMetadataOutput: {
  (packageName: string): (tool: ToolName) => Effect.Effect<Uint8Array, PublishedPackagesError>
  (tool: ToolName, packageName: string): Effect.Effect<Uint8Array, PublishedPackagesError>
} = Function.dual(2, (tool: ToolName, packageName: string) =>
  readJsonFor(packageName, tool, OUTPUT_FILES.metadata, commentlessJsonText, normalizeTsdocMetadata),
)

export const readMessagesOutput: {
  (packageName: string): (tool: ToolName) => Effect.Effect<ReadonlyArray<MessageEntry>, PublishedPackagesError>
  (tool: ToolName, packageName: string): Effect.Effect<ReadonlyArray<MessageEntry>, PublishedPackagesError>
} = Function.dual(2, (tool: ToolName, packageName: string) => readMessagesFor(packageName, tool))

const decodeUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes)

const sameBytes = (ours: Uint8Array, microsoft: Uint8Array): boolean =>
  ours.length === microsoft.length && ours.every((byte, index) => byte === microsoft[index])

const MAX_REPORTED_LINES = 20

const commonPrefixLength = (oursLines: ReadonlyArray<string>, microsoftLines: ReadonlyArray<string>): number => {
  let index = 0
  while (index < oursLines.length && index < microsoftLines.length && oursLines[index] === microsoftLines[index]) {
    index += 1
  }
  return index
}

const commonSuffixLength = (
  oursLines: ReadonlyArray<string>,
  microsoftLines: ReadonlyArray<string>,
  prefixLength: number,
): number => {
  let count = 0
  while (
    count < oursLines.length - prefixLength &&
    count < microsoftLines.length - prefixLength &&
    oursLines[oursLines.length - 1 - count] === microsoftLines[microsoftLines.length - 1 - count]
  ) {
    count += 1
  }
  return count
}

const rangeTextOf = (startIndex: number, count: number): string =>
  count === 0 ? 'none' : `${startIndex + 1}-${startIndex + count}`

const linesReportOf = (
  label: string,
  lines: ReadonlyArray<string>,
  startIndex: number,
): ReadonlyArray<string> => {
  if (lines.length === 0) return [`${label}: none`]
  const shown = Math.min(lines.length, MAX_REPORTED_LINES)
  const numbered = lines
    .slice(0, MAX_REPORTED_LINES)
    .map((line, offset) => `${startIndex + offset + 1}: ${line}`)
  return [
    `${label} lines ${rangeTextOf(startIndex, lines.length)} (showing ${shown} of ${lines.length})`,
    ...numbered,
  ]
}

const changedRegionEntryOf = (oursText: string, microsoftText: string): string | undefined => {
  const oursLines = oursText.split('\n')
  const microsoftLines = microsoftText.split('\n')
  const prefixLength = commonPrefixLength(oursLines, microsoftLines)
  const suffixLength = commonSuffixLength(oursLines, microsoftLines, prefixLength)
  const oursChanged = oursLines.slice(prefixLength, oursLines.length - suffixLength)
  const microsoftChanged = microsoftLines.slice(prefixLength, microsoftLines.length - suffixLength)
  if (oursChanged.length === 0 && microsoftChanged.length === 0) return undefined
  return [
    ...linesReportOf('Ours changed', oursChanged, prefixLength),
    ...linesReportOf('Microsoft changed', microsoftChanged, prefixLength),
  ].join('\n')
}

const byteHexOf = (value: number | undefined): string =>
  value === undefined ? '<missing>' : `0x${value.toString(16).padStart(2, '0')}`

const byteBlockOf = (ours: Uint8Array, microsoft: Uint8Array): string => {
  const commonLength = Math.min(ours.length, microsoft.length)
  let offset = 0
  while (offset < commonLength && ours[offset] === microsoft[offset]) offset += 1
  return `Bytes differ at offset ${offset}: ours ${byteHexOf(ours[offset])}, microsoft ${byteHexOf(microsoft[offset])}`
}

export const differenceOfBytes: {
  (microsoft: Uint8Array): (ours: Uint8Array) => ReadonlyArray<string>
  (ours: Uint8Array, microsoft: Uint8Array): ReadonlyArray<string>
} = Function.dual(2, (ours: Uint8Array, microsoft: Uint8Array): ReadonlyArray<string> => {
  if (sameBytes(ours, microsoft)) return []
  const block = changedRegionEntryOf(decodeUtf8(ours), decodeUtf8(microsoft))
  return block === undefined ? [byteBlockOf(ours, microsoft)] : [block]
})

type MessageCount = {
  readonly entry: MessageEntry
  readonly count: number
}

const messageTextOf = (entry: MessageEntry): string =>
  `(${entry.messageId}) ${entry.declaration === '' ? '<no declaration>' : entry.declaration}: ${entry.text}`

const countMessages = (entries: ReadonlyArray<MessageEntry>): ReadonlyMap<string, MessageCount> => {
  const counts = new Map<string, MessageCount>()
  for (const entry of entries) {
    const key = messageKeyOf(entry)
    const previous = counts.get(key)
    counts.set(key, { entry, count: (previous?.count ?? 0) + 1 })
  }
  return counts
}

const messageCountLabel = (oursCount: number, microsoftCount: number, entry: MessageEntry): string =>
  `Ours ${oursCount}, Microsoft ${microsoftCount}: ${messageTextOf(entry)}`

const messageDifferenceOf = (
  ours: ReadonlyArray<MessageEntry>,
  microsoft: ReadonlyArray<MessageEntry>,
): ReadonlyArray<string> => {
  const oursCounts = countMessages(ours)
  const microsoftCounts = countMessages(microsoft)
  const entries: string[] = []
  for (const [key, oursCount] of oursCounts) {
    const microsoftCount = microsoftCounts.get(key)?.count ?? 0
    if (oursCount.count !== microsoftCount) {
      entries.push(messageCountLabel(oursCount.count, microsoftCount, oursCount.entry))
    }
  }
  for (const [key, microsoftCount] of microsoftCounts) {
    if (!oursCounts.has(key)) entries.push(messageCountLabel(0, microsoftCount.count, microsoftCount.entry))
  }
  return entries.sort((left, right) => Order.String(left, right))
}

export const differenceOfMessages: {
  (microsoft: ReadonlyArray<MessageEntry>): (ours: ReadonlyArray<MessageEntry>) => ReadonlyArray<string>
  (
    ours: ReadonlyArray<MessageEntry>,
    microsoft: ReadonlyArray<MessageEntry>,
  ): ReadonlyArray<string>
} = Function.dual(2, (ours: ReadonlyArray<MessageEntry>, microsoft: ReadonlyArray<MessageEntry>) =>
  messageDifferenceOf(ours, microsoft),
)
