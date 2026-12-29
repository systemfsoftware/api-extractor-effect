import { Effect, Schema } from 'effect'

const JsonText = Schema.fromJsonString(Schema.Json, { space: 2 })

export const jsonText = (value: Schema.Json): Effect.Effect<string, Schema.SchemaError> =>
  Schema.encodeEffect(JsonText)(value)
