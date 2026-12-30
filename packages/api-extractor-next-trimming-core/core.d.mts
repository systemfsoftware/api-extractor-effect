// Types of the compiled trimming core. Nats are whole numbers below 2^48, the
// largest immediate a compiled Nat carries; the compiled module throws past that.

export type List<T> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: T; readonly tail: List<T> }

// One node in a release-level trim request. `level` is the host release-level token:
// the release rank shifted up by one (0 below internal, 1 internal, 2 alpha, 3 beta,
// 4 public or none). `mentions` holds node indices named at or above the threshold;
// `kept_below_mentions` holds node indices named below the threshold.
export interface TrimNode {
  readonly $: 'TrimNode'
  readonly level: number
  readonly mentions: List<number>
  readonly kept_below_mentions: List<number>
}

export interface TrimRequest {
  readonly $: 'TrimRequest'
  readonly nodes: List<TrimNode>
  readonly threshold: number
}

export interface ReachRequest {
  readonly $: 'ReachRequest'
  readonly seeds: List<number>
  readonly mentions: List<List<number>>
}

declare const core: {
  readonly index_count: (indices: List<number>, index: number) => number
  readonly contains_index: (indices: List<number>, index: number) => boolean
  readonly all_indices_below: (indices: List<number>, limit: number) => boolean
  readonly indices_ordered: (indices: List<number>) => boolean
  readonly indices_contained: (part: List<number>, whole: List<number>) => boolean

  readonly reach_node_count: (request: ReachRequest) => number
  readonly reach_seed_at: (request: ReachRequest, index: number) => boolean
  readonly reach_mentions_at: (request: ReachRequest, index: number) => List<number>
  readonly reach_seeds_included: (request: ReachRequest, indices: List<number>) => boolean
  readonly reach_mentions_closed: (request: ReachRequest, indices: List<number>) => boolean
  readonly reachable_indices: (request: ReachRequest) => List<number>

  readonly trim_node_count: (request: TrimRequest) => number
  readonly trim_level_at: (request: TrimRequest, index: number) => number
  readonly trim_is_seed: (request: TrimRequest, index: number) => boolean
  readonly trim_above_mentions_at: (request: TrimRequest, index: number) => List<number>
  readonly trim_below_mentions_at: (request: TrimRequest, index: number) => List<number>
  readonly trim_mentions_at: (request: TrimRequest, index: number) => List<number>
  readonly trim_seeds_included: (request: TrimRequest, indices: List<number>) => boolean
  readonly trim_mentions_closed: (request: TrimRequest, indices: List<number>) => boolean
  readonly trimmed_indices: (request: TrimRequest) => List<number>
}

export default core
