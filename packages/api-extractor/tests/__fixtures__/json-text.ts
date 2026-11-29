import { Json } from '@systemfsoftware/api-extractor'
import { Result } from 'effect'

export const jsonText = (value: object): string => Result.getOrThrow(Json.canonicalJson(value))
