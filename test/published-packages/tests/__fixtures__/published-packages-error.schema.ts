import { type Cause, Schema } from 'effect'

const PublishedPackagesTool: Schema.Literals<readonly ['ours', 'next', 'microsoft', 'both']> = Schema.Literals([
  'ours',
  'next',
  'microsoft',
  'both',
])
export type PublishedPackagesTool = typeof PublishedPackagesTool.Type

type PublishedPackagesErrorFields = {
  readonly packageName: Schema.String
  readonly tool: typeof PublishedPackagesTool
  readonly step: Schema.String
  readonly cause: Schema.Unknown
}

const PublishedPackagesErrorBase: Schema.Class<
  PublishedPackagesError,
  Schema.TaggedStruct<'PublishedPackagesError', PublishedPackagesErrorFields>,
  Cause.YieldableError
> = Schema.TaggedError<PublishedPackagesError>()('PublishedPackagesError', {
  packageName: Schema.String,
  tool: PublishedPackagesTool,
  step: Schema.String,
  cause: Schema.Unknown,
})

export class PublishedPackagesError extends PublishedPackagesErrorBase {
  override get message(): string {
    return `${this.packageName} (${this.tool}) failed while ${this.step}; the carried cause names the failure`
  }
}
