import { type Cause, Schema } from 'effect'

type ConfigRejectedFields = { readonly configFile: Schema.String; readonly issue: Schema.String }

const ConfigRejectedBase: Schema.Class<ConfigRejected, Schema.TaggedStruct<'ConfigRejected', ConfigRejectedFields>, Cause.YieldableError> =
  Schema.TaggedError<ConfigRejected>()('ConfigRejected', { configFile: Schema.String, issue: Schema.String })

export class ConfigRejected extends ConfigRejectedBase {
  override get message(): string {
    return `${this.configFile}: the extractor configuration was refused: ${this.issue}`
  }
}
