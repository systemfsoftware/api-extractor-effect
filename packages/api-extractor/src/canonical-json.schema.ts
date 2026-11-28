/**
 * The one serialiser every output goes through. Keys are ordered by UTF-16 code
 * unit (`Order.String`), so the bytes never depend on the process locale, time
 * zone or host.
 */
import { Match, Order, Predicate, Result, Schema } from 'effect'

/** A JSON value: what every output is serialised from. */
export const Json: typeof Schema.Json = Schema.Json
export type Json = Schema.Json

type Entry = readonly [string, Json]

const byKey: Order.Order<Entry> = Order.mapInput(Order.String, ([key]: Entry) => key)

const isJsonArray = (value: Json): value is Schema.JsonArray => Array.isArray(value)

const isJsonObject = (value: Json): value is Schema.JsonObject => Predicate.isObject(value) && !isJsonArray(value)

/** The members of an object, ordered by key code unit. */
const entriesOf = (value: Schema.JsonObject): ReadonlyArray<Entry> => Object.entries(value).sort(byKey)

const jsonTextCodec = Schema.fromJsonString(Schema.Unknown)
const indentedTextCodec = Schema.fromJsonString(Schema.Unknown, { space: 2 })

const encodeText = (codec: typeof jsonTextCodec, value: Json): string => Result.getOrThrow(Schema.encodeResult(codec)(value))

/** Writes `value` with the same JSON text, its object keys in code-unit order, at every depth. */
export const jsonText = (value: Json): string => encodeText(jsonTextCodec, value)

const ordered = (value: Json): Json =>
  Match.value(value).pipe(
    Match.when(Match.number, (number) => {
      if (!Number.isFinite(number)) throw new TypeError(`canonicalJson: non-finite number ${number}`)
      return number
    }),
    Match.when(isJsonArray, (items) => items.map(ordered)),
    Match.when(isJsonObject, (object) =>
      Object.fromEntries(entriesOf(object).map(([key, member]): Entry => [key, ordered(member)]))),
    Match.orElse((scalar) => scalar),
  )

/** Serialises a JSON value with sorted keys, two-space indentation and a trailing newline. */
export const canonicalJson = (value: Json): string => `${encodeText(indentedTextCodec, ordered(value))}\n`

/** The same ordering on one line: a structural identity key. */
export const canonicalKey = (value: Json): string => encodeText(jsonTextCodec, ordered(value))
