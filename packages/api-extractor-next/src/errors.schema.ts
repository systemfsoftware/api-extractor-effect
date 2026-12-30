import { type Cause, Schema } from 'effect'

const ExtractFailureBase: Schema.Class<
  ExtractFailure,
  Schema.TaggedStruct<'ExtractFailure', { readonly step: Schema.String; readonly cause: Schema.Unknown }>,
  Cause.YieldableError
> = Schema.TaggedError<ExtractFailure>()('ExtractFailure', { step: Schema.String, cause: Schema.Unknown })

export class ExtractFailure extends ExtractFailureBase {
  override get message(): string {
    return `API extraction failed while ${this.step}; the carried cause names the failure`
  }
}

const EntryPointNotFoundBase: Schema.Class<
  EntryPointNotFound,
  Schema.TaggedStruct<'EntryPointNotFound', { readonly entryPoint: Schema.String }>,
  Cause.YieldableError
> = Schema.TaggedError<EntryPointNotFound>()('EntryPointNotFound', { entryPoint: Schema.String })

export class EntryPointNotFound extends EntryPointNotFoundBase {
  override get message(): string {
    return `Entry point "${this.entryPoint}" was not found in the TypeScript program`
  }
}

export type CompilerFailure = ExtractFailure | EntryPointNotFound
