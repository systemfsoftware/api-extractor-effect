import { Schema } from 'effect'

const RELEASE_TAGS = ['none', 'internal', 'alpha', 'beta', 'public'] as const

export const ReleaseTag: Schema.Literals<typeof RELEASE_TAGS> = Schema.Literals(RELEASE_TAGS)
export type ReleaseTag = typeof ReleaseTag.Type

export type DocParam = {
  readonly name: string
  readonly text: string
}

export type DocComment = {
  readonly summary: ReadonlyArray<string>
  readonly remarks: ReadonlyArray<string>
  readonly params: ReadonlyArray<DocParam>
  readonly returns: ReadonlyArray<string>
  readonly deprecated: ReadonlyArray<string>
}

export const DocParam: Schema.Codec<DocParam> = Schema.Struct({ name: Schema.String, text: Schema.String })

export const DocComment: Schema.Codec<DocComment> = Schema.Struct({
  summary: Schema.Array(Schema.String),
  remarks: Schema.Array(Schema.String),
  params: Schema.Array(DocParam),
  returns: Schema.Array(Schema.String),
  deprecated: Schema.Array(Schema.String),
})
