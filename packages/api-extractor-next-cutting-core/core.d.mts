// Types of the compiled cutting core. Nats are whole numbers below 2^48, the
// largest immediate a compiled Nat carries; the compiled module throws past that.

export type List<T> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: T; readonly tail: List<T> }

export interface BindingParameter {
  readonly $: 'BindingParameter'
}

export interface NamedParameter {
  readonly $: 'NamedParameter'
  readonly token: number
}

export type Parameter = BindingParameter | NamedParameter

export interface RenameRequest {
  readonly $: 'RenameRequest'
  readonly parameters: List<Parameter>
  readonly candidates: List<number>
}

export interface PlainText {
  readonly $: 'PlainText'
  readonly tokens: List<number>
}

export interface AccessDotText {
  readonly $: 'AccessDotText'
  readonly tokens: List<number>
}

export interface Other {
  readonly $: 'Other'
  readonly id: number
}

export interface Child {
  readonly $: 'Child'
  readonly id: number
  readonly separator: List<number>
}

export type Piece = PlainText | AccessDotText | Other | Child

export interface SkipJSDoc {
  readonly $: 'SkipJSDoc'
  readonly end: number
}

export interface PlaceChild {
  readonly $: 'PlaceChild'
  readonly start: number
  readonly end: number
  readonly skip_gap_after: boolean
  readonly anonymous_piece: number
}

export type CutEvent = SkipJSDoc | PlaceChild

export interface ChildGap {
  readonly $: 'ChildGap'
  readonly start: number
  readonly end: number
}

export interface PlaceChildAction {
  readonly $: 'PlaceChildAction'
  readonly event_index: number
  readonly anonymous_piece: number
}

export interface TrailingGap {
  readonly $: 'TrailingGap'
  readonly start: number
  readonly end: number
}

export type CutAction = ChildGap | PlaceChildAction | TrailingGap

export interface CutPlan {
  readonly $: 'CutPlan'
  readonly actions: List<CutAction>
  readonly skip_gap_after: boolean
  readonly final_cursor: number
  readonly final_omit: boolean
}

export interface GapItem {
  readonly $: 'GapItem'
  readonly tokens: List<number>
}

export interface PiecesItem {
  readonly $: 'PiecesItem'
  readonly pieces: List<Piece>
}

export interface AnonymousItem {
  readonly $: 'AnonymousItem'
  readonly space_token: number
  readonly piece_id: number
}

export type CutItem = GapItem | PiecesItem | AnonymousItem

declare const core: {
  readonly binding_rename_tokens: (request: RenameRequest) => List<number>
  readonly binding_rename_count: (request: RenameRequest) => number
  readonly binding_rename_at: (request: RenameRequest, index: number) => number

  readonly append_gap: (pieces: List<Piece>, gap: List<number>) => List<Piece>
  readonly append_pieces: (pieces: List<Piece>, next: List<Piece>) => List<Piece>

  readonly cut_plan: (node_start: number, node_end: number, events: List<CutEvent>) => CutPlan
  readonly assemble_cut_items: (items: List<CutItem>) => List<Piece>
}

export default core
