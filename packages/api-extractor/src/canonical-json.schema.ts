/**
 * Canonical JSON is Effect's `Schema.fromJsonString` with one replacer that
 * orders object keys by UTF-16 code unit (`Order.String`), so the bytes never
 * depend on the process locale, time zone or host. `Schema.Json` refuses a
 * non-finite number, so no output can hold one.
 */
import { Order, Predicate, Result, Schema, SchemaGetter } from 'effect'

export type Json = Schema.Json

type Entry = readonly [string, Json]

const byKey: Order.Order<Entry> = Order.mapInput(Order.String, ([key]: Entry) => key)

const isJsonObject = (value: Json): value is Schema.JsonObject => Predicate.isObject(value) && !Array.isArray(value)

const sortKeys = (_key: string, value: Json): Json =>
  isJsonObject(value) ? Object.fromEntries(Object.entries(value).sort(byKey)) : value

/** A schema's canonical JSON text: keys in code-unit order, two-space indentation, a trailing newline. Decode accepts any key order. */
export type CanonicalJsonText<A> = Schema.Codec<A, string>

export const canonicalJsonOf = <A, I>(schema: Schema.Codec<A, I>): CanonicalJsonText<A> =>
  Schema.fromJsonString(schema, { replacer: sortKeys, space: 2 }).pipe(
    Schema.encode({ decode: SchemaGetter.passthrough(), encode: SchemaGetter.transform((text: string) => `${text}\n`) }),
  )

/** Any JSON value as canonical JSON text. */
export const CanonicalJson: Schema.Codec<Json, string> = canonicalJsonOf(Schema.Json)

/** Writes a JSON value as canonical JSON text. */
export const canonicalJson = (value: Json): Result.Result<string, Schema.SchemaError> => Schema.encodeResult(CanonicalJson)(value)

const CompactJson: Schema.Codec<Json, string> = Schema.fromJsonString(Schema.Json, { replacer: sortKeys })

/** The same key order on one line: a structural identity key. */
export const canonicalKey = (value: Json): string => Result.getOrThrow(Schema.encodeResult(CompactJson)(value))
