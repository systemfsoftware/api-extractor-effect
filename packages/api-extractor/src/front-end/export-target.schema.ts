import { Schema } from 'effect'

const PathTag = { _tag: 'Path' } as const
type PathTag = typeof PathTag

const ConditionsTag = { _tag: 'Conditions' } as const
type ConditionsTag = typeof ConditionsTag

const FallbacksTag = { _tag: 'Fallbacks' } as const
type FallbacksTag = typeof FallbacksTag

const ExcludedTag = { _tag: 'Excluded' } as const
type ExcludedTag = typeof ExcludedTag

export interface ExportPath extends PathTag {
  readonly path: string
}

export interface ExportConditions extends ConditionsTag {
  readonly conditions: { readonly [condition: string]: ExportTarget }
}

export interface ExportFallbacks extends FallbacksTag {
  readonly targets: ReadonlyArray<ExportTarget>
}

export interface ExportExcluded extends ExcludedTag {}

/** One package export path's target, as the front-end resolves it (not npm's first-match order). */
export type ExportTarget = ExportPath | ExportConditions | ExportFallbacks | ExportExcluded

export const ExportPath: Schema.Codec<ExportPath> = Schema.TaggedStruct('Path', { path: Schema.String })

export const ExportExcluded: Schema.Codec<ExportExcluded> = Schema.TaggedStruct('Excluded', {})

export const ExportConditions: Schema.Codec<ExportConditions> = Schema.suspend((): Schema.Codec<ExportConditions> =>
  Schema.TaggedStruct('Conditions', { conditions: Schema.Record(Schema.String, ExportTarget) }),
)

export const ExportFallbacks: Schema.Codec<ExportFallbacks> = Schema.suspend((): Schema.Codec<ExportFallbacks> =>
  Schema.TaggedStruct('Fallbacks', { targets: Schema.Array(ExportTarget) }),
)

export const ExportTarget: Schema.Codec<ExportTarget> = Schema.suspend((): Schema.Codec<ExportTarget> =>
  Schema.Union([ExportPath, ExportConditions, ExportFallbacks, ExportExcluded]),
).annotate({ recursionBudget: { maxDepth: 6, depthSize: 'small' } })
