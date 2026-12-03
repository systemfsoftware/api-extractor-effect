import { Result, Schema } from 'effect'

const codec = Schema.fromJsonString(Schema.Json, { space: 2 })

export const jsonText = (value: Schema.Json): string => Result.getOrThrow(Schema.encodeResult(codec)(value))
