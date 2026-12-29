import { Effect, FileSystem, Order, Schema } from 'effect'
import { jsonText } from './json-text.js'
import { decodeMessages, type MessageEntry, messageKeyOf } from './messages.js'
import { OUTPUT_FILES, outputPath, type ToolName } from './prepared.js'

const decoder = new TextDecoder()

const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray => Array.isArray(value)

export type ByteOutputPair = {
  readonly ours: Uint8Array
  readonly microsoft: Uint8Array
}

export type JsonOutputPair = {
  readonly ours: Schema.Json
  readonly microsoft: Schema.Json
}

export type MessagesOutputPair = {
  readonly ours: ReadonlyArray<MessageEntry>
  readonly microsoft: ReadonlyArray<MessageEntry>
}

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

export const differenceOfBytes = (ours: Uint8Array, microsoft: Uint8Array): ReadonlyArray<string> => {
  if (sameBytes(ours, microsoft)) return []
  const entries = lineEntriesOf(decodeUtf8(ours), decodeUtf8(microsoft))
  return sortedEntries(entries.length === 0 ? ['The byte contents differ'] : entries)
}

const PLACEHOLDER_PACKAGE = '@tool/package'
const PLACEHOLDER_VERSION = '0.0.0'

export const normalizeDocModel = (value: Schema.Json): Schema.Json => {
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

const normalizedToolPackage = (entry: Schema.Json): Schema.Json =>
  Schema.is(Schema.JsonObject)(entry)
    ? Object.assign({}, entry, { packageName: PLACEHOLDER_PACKAGE, packageVersion: PLACEHOLDER_VERSION })
    : entry

export const normalizeTsdocMetadata = (value: Schema.Json): Schema.Json => {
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

const errorMessageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const outputContext = (operation: string, packageName: string, tool: ToolName, file: string): string =>
  `${operation} ${file} for ${packageName} from ${tool}`

const readOutputText = (
  packageName: string,
  tool: ToolName,
  file: string,
): Effect.Effect<string, Error, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    return yield* fileSystem.readFileString(outputPath(packageName, tool, file)).pipe(
      Effect.mapError(
        (cause) => new Error(`${outputContext('reading', packageName, tool, file)}: ${errorMessageOf(cause)}`, { cause }),
      ),
    )
  })

const readOutputBytes = (
  packageName: string,
  tool: ToolName,
  file: string,
): Effect.Effect<Uint8Array, Error, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    return yield* fileSystem.readFile(outputPath(packageName, tool, file)).pipe(
      Effect.mapError(
        (cause) => new Error(`${outputContext('reading', packageName, tool, file)}: ${errorMessageOf(cause)}`, { cause }),
      ),
    )
  })

const readJsonPair = (
  packageName: string,
  file: string,
  prepareText: (text: string) => string,
  normalize: (value: Schema.Json) => Schema.Json,
): Effect.Effect<JsonOutputPair, Error, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const readOne = (tool: ToolName) =>
      Effect.gen(function* () {
        const text = yield* readOutputText(packageName, tool, file)
        const decoded = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(prepareText(text)).pipe(
          Effect.mapError(
            (cause) => new Error(`${outputContext('decoding', packageName, tool, file)}: ${errorMessageOf(cause)}`, { cause }),
          ),
        )
        return normalize(decoded)
      })
    const ours = yield* readOne('ours')
    const microsoft = yield* readOne('microsoft')
    return { ours, microsoft }
  })

export const readBytesOutput = (
  packageName: string,
  file: string,
): Effect.Effect<ByteOutputPair, Error, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const ours = yield* readOutputBytes(packageName, 'ours', file)
    const microsoft = yield* readOutputBytes(packageName, 'microsoft', file)
    return { ours, microsoft }
  })

export const readDocModelOutput = (
  packageName: string,
): Effect.Effect<JsonOutputPair, Error, FileSystem.FileSystem> =>
  readJsonPair(packageName, OUTPUT_FILES['doc-model'], (text) => text, normalizeDocModel)

export const readMetadataOutput = (
  packageName: string,
): Effect.Effect<JsonOutputPair, Error, FileSystem.FileSystem> =>
  readJsonPair(packageName, OUTPUT_FILES.metadata, commentlessJsonText, normalizeTsdocMetadata)

export const readMessagesOutput = (
  packageName: string,
): Effect.Effect<MessagesOutputPair, Error, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const readOne = (tool: ToolName) =>
      Effect.gen(function* () {
        const text = yield* readOutputText(packageName, tool, OUTPUT_FILES.messages)
        return yield* decodeMessages(text).pipe(
          Effect.mapError(
            (cause) =>
              new Error(
                `${outputContext('decoding', packageName, tool, OUTPUT_FILES.messages)}: ${errorMessageOf(cause)}`,
                { cause },
              ),
          ),
        )
      })
    const ours = yield* readOne('ours')
    const microsoft = yield* readOne('microsoft')
    return { ours, microsoft }
  })

const valueText = (value: Schema.Json | undefined): string => (value === undefined ? '<missing>' : jsonText(value).trim())

function differenceOfJsonObject(
  path: string,
  ours: Schema.JsonObject,
  microsoft: Schema.JsonObject,
): ReadonlyArray<string> {
  const keys = sortedEntries([...new Set([...Object.keys(ours), ...Object.keys(microsoft)])])
  return keys.flatMap((key) => {
    const keyPath = `${path}.${key}`
    const oursHas = Object.hasOwn(ours, key)
    const microsoftHas = Object.hasOwn(microsoft, key)
    if (!oursHas && !microsoftHas) return []
    if (!oursHas) return [`Microsoft only at ${keyPath}: ${valueText(microsoft[key])}`]
    if (!microsoftHas) return [`Ours only at ${keyPath}: ${valueText(ours[key])}`]
    return differenceOfJsonValue(keyPath, ours[key], microsoft[key])
  })
}

function differenceOfJsonArray(
  path: string,
  ours: ReadonlyArray<Schema.Json>,
  microsoft: ReadonlyArray<Schema.Json>,
): ReadonlyArray<string> {
  const entries: string[] = []
  const itemCount = Math.max(ours.length, microsoft.length)
  for (let index = 0; index < itemCount; index += 1) {
    const itemPath = `${path}[${index}]`
    const oursValue = index < ours.length ? ours[index] : undefined
    const microsoftValue = index < microsoft.length ? microsoft[index] : undefined
    entries.push(...differenceOfJsonValue(itemPath, oursValue, microsoftValue))
  }
  return entries
}

function differenceOfJsonValue(
  path: string,
  ours: Schema.Json | undefined,
  microsoft: Schema.Json | undefined,
): ReadonlyArray<string> {
  if (ours === undefined) return microsoft === undefined ? [] : [`Microsoft only at ${path}: ${valueText(microsoft)}`]
  if (microsoft === undefined) return [`Ours only at ${path}: ${valueText(ours)}`]
  if (ours === microsoft) return []
  if (Schema.is(Schema.JsonObject)(ours) && Schema.is(Schema.JsonObject)(microsoft)) {
    return differenceOfJsonObject(path, ours, microsoft)
  }
  if (isJsonArray(ours) && isJsonArray(microsoft)) return differenceOfJsonArray(path, ours, microsoft)
  return [`Ours at ${path}: ${valueText(ours)}`, `Microsoft at ${path}: ${valueText(microsoft)}`]
}

export const differenceOfJson = (ours: Schema.Json, microsoft: Schema.Json): ReadonlyArray<string> =>
  sortedEntries(differenceOfJsonValue('$', ours, microsoft))

const messageTextOf = (entry: MessageEntry): string =>
  `(${entry.messageId}) ${entry.declaration === '' ? '<no declaration>' : entry.declaration}: ${entry.text}`

export const differenceOfMessages = (
  ours: ReadonlyArray<MessageEntry>,
  microsoft: ReadonlyArray<MessageEntry>,
): ReadonlyArray<string> => {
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
}
