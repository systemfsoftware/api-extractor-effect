// Types of the compiled naming core. Nats are whole numbers below 2^48, the largest
// immediate a compiled Nat carries; the compiled module throws past that.

export type List<T> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: T; readonly tail: List<T> }

export interface NameEntry {
  readonly $: 'NameEntry'
  readonly ideal: number
  readonly exports: List<number>
  readonly declared: boolean
  readonly forbidden: List<number>
  readonly candidates: List<number>
}

export interface AssignNamesRequest {
  readonly $: 'AssignNamesRequest'
  readonly entries: List<NameEntry>
  readonly globals: List<number>
  readonly default_token: number
}

declare const core: {
  readonly list_length: (items: List<number>) => number
  readonly list_count: (items: List<number>, token: number) => number
  readonly list_contains: (items: List<number>, token: number) => boolean

  readonly entry_count: (request: AssignNamesRequest) => number
  readonly entry_at: (request: AssignNamesRequest, index: number) => NameEntry
  readonly ideal_at: (request: AssignNamesRequest, index: number) => number
  readonly export_name_used: (request: AssignNamesRequest, token: number) => boolean
  readonly name_allowed: (request: AssignNamesRequest, index: number, token: number) => boolean
  readonly ideal_is_free: (request: AssignNamesRequest, index: number) => boolean

  readonly name_at: (names: List<number>, index: number) => number
  readonly chosen_at: (request: AssignNamesRequest, index: number) => number
  readonly used_before: (request: AssignNamesRequest, index: number, token: number) => boolean
  readonly candidate_is_free: (request: AssignNamesRequest, index: number, token: number) => boolean
  readonly candidate_at: (request: AssignNamesRequest, index: number, position: number) => number
  readonly earlier_candidates_blocked: (request: AssignNamesRequest, index: number, position: number) => boolean
  readonly first_free_candidate: (request: AssignNamesRequest, index: number) => number

  readonly export_owned_twice: (request: AssignNamesRequest, token: number) => boolean
  readonly exports_unique: (request: AssignNamesRequest) => boolean
  readonly names_ready: (request: AssignNamesRequest) => boolean

  readonly assign_names: (request: AssignNamesRequest) => List<number>
}

export default core
