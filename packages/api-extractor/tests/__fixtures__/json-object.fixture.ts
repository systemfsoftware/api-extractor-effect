import { Schema } from 'effect'

export const jsonObjectTextSchema = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
