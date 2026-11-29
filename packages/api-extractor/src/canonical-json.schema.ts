/**
 * The one serialiser every output goes through. Keys are ordered by UTF-16 code
 * unit (`Order.String`), so the bytes never depend on the process locale, time
 * zone or host.
 *
 * `JsonFromJsonText` is the JSON-text codec: decode parses any key order and
 * encode writes canonical text (object keys in code-unit order, two-space
 * indentation, trailing newline). The transform is subtractive: decode accepts
 * any JSON text; encode emits one canonical form. A non-finite number cannot be
 * written as JSON, so it is refused as `CanonicalJsonRejected`, never thrown.
 */
import { Effect, Match, Order, Predicate, Result, Schema, SchemaGetter, SchemaIssue, SchemaParser } from 'effect'
import type { Cause } from 'effect'

/** A JSON value: what every output is serialised from. */
export const Json: typeof Schema.Json = Schema.Json
export type Json = Schema.Json

type CanonicalJsonRejectedFields = { readonly issue: Schema.String }

const CanonicalJsonRejectedBase: Schema.Class<CanonicalJsonRejected, Schema.TaggedStruct<'CanonicalJsonRejected', CanonicalJsonRejectedFields>, Cause.YieldableError> =
  Schema.TaggedError<CanonicalJsonRejected>()('CanonicalJsonRejected', { issue: Schema.String })

/** A value that canonical JSON cannot carry, refused instead of thrown. */
export class CanonicalJsonRejected extends CanonicalJsonRejectedBase {
  override get message(): string {
    return `the value cannot be written as canonical JSON: ${this.issue}`
  }
}

const jsonTextCodec = Schema.fromJsonString(Schema.Unknown)

const encodeText = (value: Json): string => Result.getOrThrow(Schema.encodeResult(jsonTextCodec)(value))

type Scalar = string | number | boolean | null

const isJsonArray = (value: Json): value is Schema.JsonArray => Array.isArray(value)

const isJsonObject = (value: Json): value is Schema.JsonObject => Predicate.isObject(value) && !isJsonArray(value)

type Entry = readonly [string, Json]

const byKey: Order.Order<Entry> = Order.mapInput(Order.String, ([key]: Entry) => key)

/** The members of an object, ordered by key code unit. */
const entriesOf = (value: Schema.JsonObject): ReadonlyArray<Entry> => Object.entries(value).sort(byKey)

const textOfScalar = (scalar: Scalar): string => encodeText(scalar)

const writeNumber = (value: number): Result.Result<string, CanonicalJsonRejected> =>
  Number.isFinite(value)
    ? Result.succeed(textOfScalar(value))
    : Result.fail(new CanonicalJsonRejected({ issue: `the number ${value} is not finite` }))

const writeArray = (items: Schema.JsonArray, indent: string): Result.Result<string, CanonicalJsonRejected> => {
  const inner = `${indent}  `
  return items.length === 0
    ? Result.succeed('[]')
    : Result.map(Result.all(items.map((item) => write(item, inner))), (parts) => `[\n${parts.map((part) => inner + part).join(',\n')}\n${indent}]`)
}

const writeObject = (value: Schema.JsonObject, indent: string): Result.Result<string, CanonicalJsonRejected> => {
  const inner = `${indent}  `
  const entries = entriesOf(value)
  return entries.length === 0
    ? Result.succeed('{}')
    : Result.map(
        Result.all(entries.map(([key, member]) => Result.map(write(member, inner), (part) => `${inner}${textOfScalar(key)}: ${part}`))),
        (lines) => `{\n${lines.join(',\n')}\n${indent}}`,
      )
}

const write = (value: Json, indent: string): Result.Result<string, CanonicalJsonRejected> =>
  Match.value(value).pipe(
    Match.when(Match.number, writeNumber),
    Match.when(isJsonArray, (items) => writeArray(items, indent)),
    Match.when(isJsonObject, (object) => writeObject(object, indent)),
    Match.orElse((scalar) => Result.succeed(textOfScalar(scalar))),
  )

/** Serialises a JSON value with sorted keys, two-space indentation and a trailing newline. */
export const canonicalJson = (value: Json): Result.Result<string, CanonicalJsonRejected> =>
  Result.map(write(value, ''), (text) => `${text}\n`)

const numberKey = (value: number): string => (Number.isFinite(value) ? textOfScalar(value) : String(value))

const writeCompact = (value: Json): string =>
  Match.value(value).pipe(
    Match.when(Match.number, numberKey),
    Match.when(isJsonArray, (items) => `[${items.map(writeCompact).join(',')}]`),
    Match.when(isJsonObject, (object) =>
      `{${entriesOf(object).map(([key, member]) => `${textOfScalar(key)}:${writeCompact(member)}`).join(',')}}`),
    Match.orElse(textOfScalar),
  )

/** The same ordering on one line: a structural identity key. */
export const canonicalKey = (value: Json): string => writeCompact(value)

const canonicalText = (value: Json): Effect.Effect<string, SchemaIssue.Issue> =>
  Result.match(canonicalJson(value), {
    onFailure: (error) => Effect.fail(new SchemaIssue.InvalidValue({ message: error.message }, value)),
    onSuccess: Effect.succeed,
  })

export type JsonFromJsonText = Schema.Codec<Json, string>

/** The JSON text encoding: decode parses any JSON text, encode writes canonical bytes. */
export const JsonFromJsonText: JsonFromJsonText = Schema.String.pipe(
  Schema.decodeTo(Schema.Json, {
    decode: SchemaGetter.parseJson(),
    encode: SchemaGetter.transformEffect(canonicalText),
  }),
)

export type CanonicalJsonTextOf<A> = Schema.Codec<A, string>

/**
 * The canonical JSON-text encoding of any codec: decode parses any key order and
 * validates, encode writes canonical bytes. This is the codec a module exports
 * as `<Type>FromJsonText`.
 */
export const canonicalJsonTextOf = <A, I = unknown>(schema: Schema.Codec<A, I>): CanonicalJsonTextOf<A> =>
  Schema.fromJsonString(schema).pipe(
    Schema.encode({
      decode: SchemaGetter.passthrough(),
      encode: SchemaGetter.transformEffect((text: string) =>
        Effect.flatMap(SchemaParser.decodeEffect(JsonFromJsonText)(text), SchemaParser.encodeEffect(JsonFromJsonText)),
      ),
    }),
  )
