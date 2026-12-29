import { Effect, Order, Schema } from 'effect'
import { stripVTControlCharacters } from 'node:util'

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

export const messagesFromStderr = (stderr: string): ReadonlyArray<MessageEntry> => {
  const entries = new Map<string, MessageEntry>()
  for (const rawLine of stderr.split(/\r?\n/)) {
    const match = MESSAGE_LINE.exec(stripVTControlCharacters(rawLine))
    if (match !== null) {
      const declaration = match[1] ?? ''
      const messageId = match[2]
      const text = match[3]
      if (messageId !== undefined && text !== undefined) {
        const entry: MessageEntry = { messageId, declaration, text }
        entries.set(messageKeyOf(entry), entry)
      }
    }
  }
  return [...entries.values()].sort((left, right) => Order.String(messageKeyOf(left), messageKeyOf(right)))
}
