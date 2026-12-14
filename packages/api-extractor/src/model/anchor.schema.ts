import { Schema } from 'effect'

/** A declaration's source location: a repository-relative file and a 1-based line. */
export type Anchor = {
  readonly file: string
  readonly line: number
}

export const Anchor: Schema.Codec<Anchor> = Schema.Struct({
  file: Schema.String,
  line: Schema.Int.check(Schema.isGreaterThan(0)),
})


export type ItemMeta = {
  readonly anchor: Anchor | null
  readonly stability: string | null
}

export const ItemMeta: Schema.Codec<ItemMeta> = Schema.Struct({
  anchor: Schema.NullOr(Anchor),
  stability: Schema.NullOr(Schema.String),
})

/** The anchor the model gives an item the source index could not map. */
export const NO_ITEM_META: ItemMeta = { anchor: null, stability: null }
