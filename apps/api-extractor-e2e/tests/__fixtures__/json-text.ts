import { Result, Schema } from 'effect'

const codec = Schema.fromJsonString(Schema.Json)

export const jsonText = (value: Schema.Json): string => Result.getOrThrow(Schema.encodeResult(codec)(value))
