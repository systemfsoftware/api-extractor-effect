import { Effect, Order, Schema } from 'effect'
import { stripVTControlCharacters } from 'node:util'
import type { DifferenceSide } from './differences.js'
import { REPOSITORY_ROOT } from './prepared.js'

export const MessageEntry = Schema.Struct({
  messageId: Schema.String,
  declaration: Schema.String,
  text: Schema.String,
})
export type MessageEntry = typeof MessageEntry.Type

const MessageEntries = Schema.Array(MessageEntry)
const MessagesJson = Schema.fromJsonString(MessageEntries, { space: 2 })

export const messageKeyOf = (entry: MessageEntry): string => `${entry.messageId}\u0000${entry.declaration}\u0000${entry.text}`

export const messagesText = (entries: ReadonlyArray<MessageEntry>): Effect.Effect<string, Schema.SchemaError> =>
  Schema.encodeEffect(MessagesJson)(entries)

export const decodeMessages = (text: string): Effect.Effect<ReadonlyArray<MessageEntry>, Schema.SchemaError> =>
  Schema.decodeEffect(MessagesJson)(text)

const MESSAGE_LINE = /^(?:Warning|Error): (?:(.+?) - )?\((ae-[\w-]+|tsdoc-[\w-]+|TS\d+)\) (.*)$/
const PNPM_PATH = /node_modules\/\.pnpm\/[^/]+\/node_modules\//g
const REPOSITORY_PREFIX = `${REPOSITORY_ROOT}/`

const normalizeMessageText = (value: string): string =>
  value.split(REPOSITORY_PREFIX).join('').replace(PNPM_PATH, '')

export const messagesFromStderr = (stderr: string): ReadonlyArray<MessageEntry> => {
  const entries: Array<MessageEntry> = []
  for (const rawLine of stderr.split(/\r?\n/)) {
    const match = MESSAGE_LINE.exec(stripVTControlCharacters(rawLine))
    if (match !== null) {
      const declaration = normalizeMessageText(match[1] ?? '')
      const messageId = match[2]
      const text = normalizeMessageText(match[3] ?? '')
      if (messageId !== undefined && match[3] !== undefined) {
        entries.push({ messageId, declaration, text })
      }
    }
  }
  return entries.sort((left, right) => Order.String(messageKeyOf(left), messageKeyOf(right)))
}

type MessageCount = {
  readonly entry: MessageEntry
  readonly count: number
}

const countMessages = (entries: ReadonlyArray<MessageEntry>): ReadonlyMap<string, MessageCount> => {
  const counts = new Map<string, MessageCount>()
  for (const entry of entries) {
    const key = messageKeyOf(entry)
    const previous = counts.get(key)
    counts.set(key, { entry, count: (previous?.count ?? 0) + 1 })
  }
  return counts
}

const messagePieceOf = (entry: MessageEntry): string =>
  `message ${entry.messageId} ${entry.declaration === '' ? '<no declaration>' : entry.declaration}`

export const messageDifferencePartsOf = (sets: {
  readonly ours: ReadonlyArray<MessageEntry>
  readonly microsoft: ReadonlyArray<MessageEntry>
}): ReadonlyArray<DifferenceSide> => {
  const oursCounts = countMessages(sets.ours)
  const microsoftCounts = countMessages(sets.microsoft)
  const keys = [...new Set([...oursCounts.keys(), ...microsoftCounts.keys()])].sort((left, right) =>
    Order.String(left, right),
  )
  return keys.flatMap((key) => {
    const ours = oursCounts.get(key)
    const microsoft = microsoftCounts.get(key)
    const oursCount = ours?.count ?? 0
    const microsoftCount = microsoft?.count ?? 0
    if (oursCount === microsoftCount) return []
    const entry = ours?.entry ?? microsoft?.entry
    if (entry === undefined) return []
    return [
      {
        piece: messagePieceOf(entry),
        ours: `${oursCount} × ${entry.text}`,
        microsoft: `${microsoftCount} × ${entry.text}`,
      },
    ]
  })
}
