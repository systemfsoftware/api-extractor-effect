import { Result, Schema } from 'effect'

const codec = Schema.fromJsonString(Schema.Unknown)

export const jsonText = (value: object): string => Result.getOrThrow(Schema.encodeResult(codec)(value))
