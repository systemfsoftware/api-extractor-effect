import { type Cause, Schema } from 'effect'

const ExtractFailureBase: Schema.Class<
  ExtractFailure,
  Schema.TaggedStruct<'ExtractFailure', { readonly step: Schema.String; readonly cause: Schema.Unknown }>,
  Cause.YieldableError
> = Schema.TaggedError<ExtractFailure>()('ExtractFailure', {
  step: Schema.String,
  cause: Schema.Unknown,
})

export class ExtractFailure extends ExtractFailureBase {
  override get message(): string {
    return `API extraction failed while ${this.step}; the carried cause names the failure`
  }
}
