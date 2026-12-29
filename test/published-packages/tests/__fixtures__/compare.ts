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

const lineAt = (lines: ReadonlyArray<string>, index: number): string => lines[index] ?? '<missing>'

type LineEdit = {
  readonly kind: 'equal' | 'delete' | 'insert'
  readonly text: string
}

type OpenLineBlock = {
  readonly oursStart: number
  readonly microsoftStart: number
  readonly ours: ReadonlyArray<string>
  readonly microsoft: ReadonlyArray<string>
}

type DiffWalk = {
  readonly blocks: ReadonlyArray<string>
  readonly current: OpenLineBlock | undefined
  readonly oursLine: number
  readonly microsoftLine: number
}

const sameLineAt = (
  oursLines: ReadonlyArray<string>,
  microsoftLines: ReadonlyArray<string>,
  oursIndex: number,
  microsoftIndex: number,
): boolean =>
  oursIndex < oursLines.length &&
  microsoftIndex < microsoftLines.length &&
  oursLines[oursIndex] === microsoftLines[microsoftIndex]

const preferDown = (v: Int32Array, offset: number, d: number, k: number): boolean =>
  k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])

const nextX = (v: Int32Array, offset: number, d: number, k: number): number =>
  preferDown(v, offset, d, k) ? v[offset + k + 1] : v[offset + k - 1] + 1

const choosePrevK = (v: Int32Array, offset: number, d: number, k: number): number =>
  preferDown(v, offset, d, k) ? k + 1 : k - 1

const pushEqualRun = (
  edits: LineEdit[],
  oursLines: ReadonlyArray<string>,
  fromX: number,
  fromY: number,
  stopX: number,
  stopY: number,
): { readonly x: number; readonly y: number } => {
  let x = fromX
  let y = fromY
  while (x > stopX && y > stopY) {
    x -= 1
    y -= 1
    edits.push({ kind: 'equal', text: lineAt(oursLines, x) })
  }
  return { x, y }
}

const emptyTraceSnapshot = new Int32Array(0)

const traceAt = (trace: ReadonlyArray<Int32Array>, d: number): Int32Array => trace[d] ?? emptyTraceSnapshot

const editsFromTrace = (
  trace: ReadonlyArray<Int32Array>,
  oursLines: ReadonlyArray<string>,
  microsoftLines: ReadonlyArray<string>,
  offset: number,
): ReadonlyArray<LineEdit> => {
  const edits: LineEdit[] = []
  let x = oursLines.length
  let y = microsoftLines.length
  for (let d = trace.length - 1; d > 0; d -= 1) {
    const v = traceAt(trace, d)
    const k = x - y
    const prevK = choosePrevK(v, offset, d, k)
    const prevX = v[offset + prevK]
    const prevY = prevX - prevK
    const diagonal = pushEqualRun(edits, oursLines, x, y, prevX, prevY)
    x = diagonal.x
    y = diagonal.y
    if (x === prevX) {
      y -= 1
      edits.push({ kind: 'insert', text: lineAt(microsoftLines, y) })
    } else {
      x -= 1
      edits.push({ kind: 'delete', text: lineAt(oursLines, x) })
    }
  }
  pushEqualRun(edits, oursLines, x, y, 0, 0)
  return edits.reverse()
}

const myersEdits = (
  oursLines: ReadonlyArray<string>,
  microsoftLines: ReadonlyArray<string>,
): ReadonlyArray<LineEdit> => {
  const max = oursLines.length + microsoftLines.length
  const offset = max + 1
  const v = new Int32Array(2 * max + 3)
  const trace: Array<Int32Array> = []
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      let x = nextX(v, offset, d, k)
      let y = x - k
      while (sameLineAt(oursLines, microsoftLines, x, y)) {
        x += 1
        y += 1
      }
      v[offset + k] = x
      if (x >= oursLines.length && y >= microsoftLines.length) {
        return editsFromTrace(trace, oursLines, microsoftLines, offset)
      }
    }
  }
  return []
}

const openBlockAt = (oursLine: number, microsoftLine: number): OpenLineBlock => ({
  oursStart: oursLine,
  microsoftStart: microsoftLine,
  ours: [],
  microsoft: [],
})

const blockTextOf = (block: OpenLineBlock): string => {
  const heading = `Changed block at ours line ${block.oursStart + 1}, microsoft line ${block.microsoftStart + 1}`
  const oursLines = block.ours.map((line, index) => `- ours ${block.oursStart + index + 1}: ${line}`)
  const microsoftLines = block.microsoft.map((line, index) => `+ microsoft ${block.microsoftStart + index + 1}: ${line}`)
  return [heading, ...oursLines, ...microsoftLines].join('\n')
}

const closeBlock = (walk: DiffWalk): DiffWalk =>
  walk.current === undefined
    ? walk
    : { ...walk, blocks: [...walk.blocks, blockTextOf(walk.current)], current: undefined }

const openCurrent = (walk: DiffWalk): OpenLineBlock =>
  walk.current ?? openBlockAt(walk.oursLine, walk.microsoftLine)

const appendOursLine = (walk: DiffWalk, edit: LineEdit): DiffWalk => {
  const current = openCurrent(walk)
  return {
    ...walk,
    current: { ...current, ours: [...current.ours, edit.text] },
    oursLine: walk.oursLine + 1,
  }
}

const appendMicrosoftLine = (walk: DiffWalk, edit: LineEdit): DiffWalk => {
  const current = openCurrent(walk)
  return {
    ...walk,
    current: { ...current, microsoft: [...current.microsoft, edit.text] },
    microsoftLine: walk.microsoftLine + 1,
  }
}

const applyLineEdit = (walk: DiffWalk, edit: LineEdit): DiffWalk => {
  if (edit.kind === 'equal') {
    return {
      ...closeBlock(walk),
      oursLine: walk.oursLine + 1,
      microsoftLine: walk.microsoftLine + 1,
    }
  }
  if (edit.kind === 'delete') return appendOursLine(walk, edit)
  return appendMicrosoftLine(walk, edit)
}

const blocksFromEdits = (edits: ReadonlyArray<LineEdit>): ReadonlyArray<string> => {
  const initial: DiffWalk = { blocks: [], current: undefined, oursLine: 0, microsoftLine: 0 }
  const closed = closeBlock(edits.reduce(applyLineEdit, initial))
  return closed.blocks
}

const lineBlocksOf = (oursText: string, microsoftText: string): ReadonlyArray<string> =>
  blocksFromEdits(myersEdits(oursText.split('\n'), microsoftText.split('\n')))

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
  const blocks = lineBlocksOf(decodeUtf8(ours), decodeUtf8(microsoft))
  return blocks.length > 0 ? blocks : [byteBlockOf(ours, microsoft)]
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
