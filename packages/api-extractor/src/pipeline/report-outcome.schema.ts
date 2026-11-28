import { Schema } from 'effect'
import { Workflow } from '@systemfsoftware/effect-cell-types'

export const ReportOutcomeTypeId: unique symbol = Symbol.for('@systemfsoftware/api-extractor/ReportOutcome')

type ReportOutcomeBrand = { readonly [ReportOutcomeTypeId]: symbol }

type ReportOutcomeCommandFields = {
  readonly newText: Schema.String
  readonly committed: Schema.NullOr<Schema.String>
  readonly local: Schema.Boolean
}

type ReportOutcomeCommandStruct = Schema.TaggedStruct<'ReportOutcomeCommand', ReportOutcomeCommandFields>

export type ReportOutcomeCommand = ReportOutcomeCommandStruct['Type']

export const ReportOutcomeCommand:
  & Schema.Class<ReportOutcomeCommand, ReportOutcomeCommandStruct, {}>
  & { readonly [Workflow.InstrumentationBrand]: {} } = Object.assign(
  Schema.TaggedClass<ReportOutcomeCommand>()('ReportOutcomeCommand', {
    newText: Schema.String,
    committed: Schema.NullOr(Schema.String),
    local: Schema.Boolean,
  }),
  { [Workflow.InstrumentationBrand]: {} },
)

type UnchangedStruct = Schema.TaggedStruct<'Unchanged', {}>
type UnchangedValue = UnchangedStruct['Type'] & ReportOutcomeBrand

export interface Unchanged extends UnchangedValue {}

export const Unchanged: Schema.Class<Unchanged, UnchangedStruct, ReportOutcomeBrand> = Schema.TaggedClass<Unchanged, ReportOutcomeBrand>()('Unchanged', {})
Object.defineProperty(Unchanged.prototype, ReportOutcomeTypeId, { value: ReportOutcomeTypeId })

type ChangedStruct = Schema.TaggedStruct<'Changed', {}>
type ChangedValue = ChangedStruct['Type'] & ReportOutcomeBrand

export interface Changed extends ChangedValue {}

export const Changed: Schema.Class<Changed, ChangedStruct, ReportOutcomeBrand> = Schema.TaggedClass<Changed, ReportOutcomeBrand>()('Changed', {})
Object.defineProperty(Changed.prototype, ReportOutcomeTypeId, { value: ReportOutcomeTypeId })

type NewStruct = Schema.TaggedStruct<'New', {}>
type NewValue = NewStruct['Type'] & ReportOutcomeBrand

export interface New extends NewValue {}

export const New: Schema.Class<New, NewStruct, ReportOutcomeBrand> = Schema.TaggedClass<New, ReportOutcomeBrand>()('New', {})
Object.defineProperty(New.prototype, ReportOutcomeTypeId, { value: ReportOutcomeTypeId })

export const ReportOutcome = Schema.Union([Unchanged, Changed, New])

export type ReportOutcome = typeof ReportOutcome.Type

export const ReportRejected: Schema.TaggedStruct<'ReportRejected', { readonly issue: Schema.String }> = Schema.TaggedStruct('ReportRejected', {
  issue: Schema.String,
})

export type ReportRejected = typeof ReportRejected.Type

const comparedOutcome = (command: ReportOutcomeCommand) => (committed: string): ReportOutcome =>
  command.newText === committed ? new Unchanged({}) : new Changed({})

const localOutcome = (command: ReportOutcomeCommand) => (committed: string): ReportOutcome =>
  command.local ? new Changed({}) : comparedOutcome(command)(committed)

export const reportOutcomeFor = (command: ReportOutcomeCommand): ReportOutcome =>
  command.committed === null ? new New({}) : localOutcome(command)(command.committed)
