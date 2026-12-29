import { Schema } from 'effect'
import { ExtractReportRequestSchema } from './request.schema.js'

export class ExtractionState
  extends Schema.TaggedClass<ExtractionState, { readonly brand: unique symbol }>()('ExtractionState', {
    request: ExtractReportRequestSchema,
  }) {}
