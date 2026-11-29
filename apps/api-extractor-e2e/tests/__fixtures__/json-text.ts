import { Json } from '@systemfsoftware/api-extractor'
import { Result } from 'effect'

export const jsonText = (value: Json.Json): string => Result.getOrThrow(Json.canonicalJson(value))
