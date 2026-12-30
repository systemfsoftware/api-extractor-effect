import { type Cause, Schema } from 'effect'

const ReportDiffersBase: Schema.Class<
  ReportDiffers,
  Schema.TaggedStruct<
    'ReportDiffers',
    {
      readonly fileName: Schema.String
      readonly missing: Schema.optionalKey<Schema.Boolean>
      readonly differences: Schema.$Array<Schema.String>
    }
  >,
  Cause.YieldableError
> = Schema.TaggedError<ReportDiffers>()('ReportDiffers', {
  fileName: Schema.String,
  missing: Schema.optionalKey(Schema.Boolean),
  differences: Schema.Array(Schema.String),
})

export class ReportDiffers extends ReportDiffersBase {
  override get message(): string {
    if (this.missing === true) {
      return `API report "${this.fileName}" is missing. Run \`api-extractor update\` to write it.`
    }
    const details = this.differences.length === 0 ? '' : `\n${this.differences.join('\n')}`
    return `API report "${this.fileName}" differs from the extracted report.${details}\nRun \`api-extractor update\` to write it.`
  }
}
