import { Schema } from 'effect'

const ExtractionFamily: unique symbol = Symbol.for('@systemfsoftware/api-extractor-next/ExtractionFamily')

export class ExtractAnswer extends Schema.TaggedClass<ExtractAnswer, { readonly brand: unique symbol }>()(
  'ExtractAnswer',
  {
    reportText: Schema.String,
  },
) {}

export class ReportReady
  extends Schema.TaggedClass<ReportReady, { readonly brand: unique symbol }>()('ReportReady', {
    reportText: Schema.String,
  })
{
  readonly [ExtractionFamily] = ExtractionFamily
}

export class ReportEmpty
  extends Schema.TaggedClass<ReportEmpty, { readonly brand: unique symbol }>()('ReportEmpty', {})
{
  readonly [ExtractionFamily] = ExtractionFamily
}

export class ExtractionFailed
  extends Schema.TaggedClass<ExtractionFailed, { readonly brand: unique symbol }>()('ExtractionFailed', {
    step: Schema.String,
    cause: Schema.Unknown,
  }) {}
