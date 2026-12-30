// Types for the compiled listing step (listing.mjs, emitted from listing.bend by the pinned Bend compiler).
// Nat values cross the boundary as host numbers; a List is Nil/Con cells.

export type BendList<A> =
  | { readonly $: 'Nil' }
  | { readonly $: 'Con'; readonly head: A; readonly tail: BendList<A> }

declare const listing: {
  readonly listed: (xs: BendList<number>) => BendList<number>
}
export default listing
