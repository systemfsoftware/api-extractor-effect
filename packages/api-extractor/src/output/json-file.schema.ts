import { Result, Schema } from 'effect'

type Json = Schema.Json

const codec = Schema.fromJsonString(Schema.Json, { space: 2 })

export const jsonFileText = (value: Json): Result.Result<string, Schema.SchemaError> => Result.map(Schema.encodeResult(codec)(value), (text) => `${text}\n`)
