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

const lineEntriesOf = (oursText: string, microsoftText: string): ReadonlyArray<string> => {
  const oursLines = oursText.split('\n')
  const microsoftLines = microsoftText.split('\n')
  const lineCount = Math.max(oursLines.length, microsoftLines.length)
  const entries: string[] = []
  for (let index = 0; index < lineCount; index += 1) {
    const oursLine = oursLines[index]
    const microsoftLine = microsoftLines[index]
    if (oursLine !== microsoftLine) {
      entries.push(`Ours line ${index + 1}: ${oursLine ?? '<missing>'}`)
      entries.push(`Microsoft line ${index + 1}: ${microsoftLine ?? '<missing>'}`)
    }
  }
  return entries
}

const sortedEntries = (entries: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...entries].sort((left, right) => Order.String(left, right))

export const differenceOfBytes: {
  (microsoft: Uint8Array): (ours: Uint8Array) => ReadonlyArray<string>
  (ours: Uint8Array, microsoft: Uint8Array): ReadonlyArray<string>
} = Function.dual(2, (ours: Uint8Array, microsoft: Uint8Array): ReadonlyArray<string> => {
  if (sameBytes(ours, microsoft)) return []
  const entries = lineEntriesOf(decodeUtf8(ours), decodeUtf8(microsoft))
  return sortedEntries(entries.length === 0 ? ['The byte contents differ'] : entries)
})

const messageTextOf = (entry: MessageEntry): string =>
  `(${entry.messageId}) ${entry.declaration === '' ? '<no declaration>' : entry.declaration}: ${entry.text}`

export const differenceOfMessages: {
  (microsoft: ReadonlyArray<MessageEntry>): (ours: ReadonlyArray<MessageEntry>) => ReadonlyArray<string>
  (
    ours: ReadonlyArray<MessageEntry>,
    microsoft: ReadonlyArray<MessageEntry>,
  ): ReadonlyArray<string>
} = Function.dual(2, (ours: ReadonlyArray<MessageEntry>, microsoft: ReadonlyArray<MessageEntry>) => {
  const oursByKey = new Map<string, MessageEntry>()
  for (const entry of ours) oursByKey.set(messageKeyOf(entry), entry)
  const microsoftByKey = new Map<string, MessageEntry>()
  for (const entry of microsoft) microsoftByKey.set(messageKeyOf(entry), entry)
  const entries: string[] = []
  for (const [key, entry] of oursByKey) {
    if (!microsoftByKey.has(key)) entries.push(`Ours only: ${messageTextOf(entry)}`)
  }
  for (const [key, entry] of microsoftByKey) {
    if (!oursByKey.has(key)) entries.push(`Microsoft only: ${messageTextOf(entry)}`)
  }
  return sortedEntries(entries)
})
