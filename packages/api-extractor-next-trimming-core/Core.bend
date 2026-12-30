# The pure rules that decide the reachability closure and release-level trimming kept
# indices for a rollup. Every entity id, release tag and rank is mapped to a Nat token
# by the host; the host walks the ApiModel, builds maps and mention index lists, and
# only this core decides which indices survive and in which order.

import Base

# One node in a release-level trim request. `level` is the host release-level token
# (the release rank shifted up by one: 0 below internal, 1 internal, 2 alpha, 3 beta,
# 4 public or none). `mentions` lists the node indices named when this node is at or
# above the threshold; `kept_below_mentions` lists the node indices named when this
# node is below the threshold.
# EXTERNAL_INPUT
type TrimNode is Data:
  TrimNode{level: Nat, mentions: +List<Nat>, kept_below_mentions: +List<Nat>}

# The request for release-level trimming. `nodes` is ordered by node index and
# `threshold` is the lowest level token kept as a seed; threshold token 0 keeps every
# node. Only node indices below the node count can be kept; a mention target outside
# the node table is ignored.
# EXTERNAL_INPUT
type TrimRequest is Data:
  TrimRequest{nodes: +List<TrimNode>, threshold: Nat}

# The request for a plain reachability closure. `seeds` lists seed node indices and
# `mentions[i]` lists the node indices mentioned by node i, where i is the position
# in the mention table. Only indices below the mention-table length can be kept.
# EXTERNAL_INPUT
type ReachRequest is Data:
  ReachRequest{seeds: +List<Nat>, mentions: +List<+List<Nat>>}

# Add one when the flag is true.
def add_one_if(cond: Bool, +n: Nat) -> Nat:
  match cond:
    case True{}:
      Nat.add(1n, n)
    case False{}:
      n

# Keep one valid mention target or drop it.
def valid_target_step(+keep: Bool, +target: Nat, +tail: +List<Nat>) -> +List<Nat>:
  match keep:
    case True{}:
      target <> tail
    case False{}:
      tail

# Keep only mention targets below the node limit, in their original order.
def valid_targets(+targets: +List<Nat>, +limit: Nat) -> +List<Nat>:
  match targets:
    case Nil{}:
      Nil{}
    case (+target) <> (+rest):
      valid_target_step(Nat.is_lt(target, limit), target, valid_targets(rest, limit))

# The number of rows in a mention table.
def mention_table_length(+table: +List<+List<Nat>>) -> Nat:
  match table:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, mention_table_length(rest))

# The number of nodes in a trim request's node list.
def node_list_length(+nodes: +List<TrimNode>) -> Nat:
  match nodes:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, node_list_length(rest))

# How many times `index` occurs in `indices`.
def index_count(+indices: +List<Nat>, +index: Nat) -> Nat:
  match indices:
    case Nil{}:
      0n
    case (+head) <> (+rest):
      add_one_if(Nat.is_eq(head, index), index_count(rest, index))

# Whether `index` occurs in `indices`.
def contains_index(+indices: +List<Nat>, +index: Nat) -> Bool:
  match indices:
    case Nil{}:
      False{}
    case (+head) <> (+rest):
      Bool.or(Nat.is_eq(head, index), contains_index(rest, index))

# Whether every index in `indices` is below `limit`.
def all_indices_below(+indices: +List<Nat>, +limit: Nat) -> Bool:
  match indices:
    case Nil{}:
      True{}
    case (+head) <> (+rest):
      Bool.and(Nat.is_lt(head, limit), all_indices_below(rest, limit))

# Whether every element of `rest` is strictly above `previous` and the rest is ascending.
def indices_ordered_from(+rest: +List<Nat>, +previous: Nat) -> Bool:
  match rest:
    case Nil{}:
      True{}
    case (+next) <> (+tail):
      Bool.and(Nat.is_lt(previous, next), indices_ordered_from(tail, next))

# Whether `indices` is strictly ascending: every element is below the next.
def indices_ordered(+indices: +List<Nat>) -> Bool:
  match indices:
    case Nil{}:
      True{}
    case (+first) <> (+rest):
      indices_ordered_from(rest, first)

# Whether every index in `part` also occurs in `whole`.
def indices_contained(+part: +List<Nat>, +whole: +List<Nat>) -> Bool:
  match part:
    case Nil{}:
      True{}
    case (+head) <> (+rest):
      Bool.and(contains_index(whole, head), indices_contained(rest, whole))

# Whether every index in `mentions` occurs in `indices`.
def all_mentions_contained(+mentions: +List<Nat>, +indices: +List<Nat>) -> Bool:
  match mentions:
    case Nil{}:
      True{}
    case (+head) <> (+rest):
      Bool.and(contains_index(indices, head), all_mentions_contained(rest, indices))

# Read the flag at a 0-based index, or False when the index is past the end.
def bool_list_at(+flags: +List<Bool>, +index: Nat) -> Bool:
  match flags index:
    case Nil{} _:
      False{}
    case (+flag) <> (+rest) 0n:
      flag
    case (_) <> (+rest) 1n+p:
      bool_list_at(rest, p)

# Set the flag at a 0-based index to true; an index past the end leaves the list unchanged.
def bool_list_set_true(+flags: +List<Bool>, +index: Nat) -> +List<Bool>:
  match flags index:
    case Nil{} _:
      Nil{}
    case _ <> (+rest) 0n:
      True{} <> rest
    case (+flag) <> (+rest) 1n+p:
      flag <> bool_list_set_true(rest, p)

# The mention row at a 0-based index, or the empty list when the index is past the end.
def mention_table_at(+table: +List<+List<Nat>>, +index: Nat) -> +List<Nat>:
  match table index:
    case Nil{} _:
      Nil{}
    case (+row) <> (+rest) 0n:
      row
    case (_) <> (+rest) 1n+p:
      mention_table_at(rest, p)

# The work queue and kept flags while computing a closure.
type ClosureState is Data:
  ClosureState{flags: +List<Bool>, queue: +List<Nat>}

# Collect the true flag positions in ascending index order.
def kept_indices_from_flags(+flags: +List<Bool>, +index: Nat) -> +List<Nat>:
  match flags:
    case Nil{}:
      Nil{}
    case True{} <> (+rest):
      index <> kept_indices_from_flags(rest, Nat.add(1n, index))
    case False{} <> (+rest):
      kept_indices_from_flags(rest, Nat.add(1n, index))

# Collect the true flag positions as a queue of indices.
def queue_from_flags(+flags: +List<Bool>, +index: Nat) -> +List<Nat>:
  kept_indices_from_flags(flags, index)

# Add one mention target when it is a valid node and is not already kept.
def add_target_step(+eligible: Bool, +target: Nat, +state: ClosureState) -> ClosureState:
  match eligible:
    case True{}:
      match state:
        case ClosureState{+flags, +queue}:
          ClosureState{bool_list_set_true(flags, target), target <> queue}
    case False{}:
      state

# Add every mention target of one processed node to the closure work state.
def add_targets(+targets: +List<Nat>, +n: Nat, +state: ClosureState) -> ClosureState:
  match targets:
    case Nil{}:
      state
    case (+target) <> (+rest):
      match state:
        case ClosureState{+flags, _}:
          add_targets(
            rest,
            n,
            add_target_step(
              Bool.and(Nat.is_lt(target, n), Bool.not(bool_list_at(flags, target))),
              target,
              state,
            ),
          )

# Every flag set to true.
def all_true_flags(+remaining: Nat) -> +List<Bool>:
  match remaining:
    case 0n:
      Nil{}
    case 1n+p:
      True{} <> all_true_flags(p)

# Process queued nodes until the queue is empty or the fuel runs out.
def process_queue(
  fuel: Nat,
  +n: Nat,
  +table: +List<+List<Nat>>,
  +state: ClosureState,
) -> +List<Bool>:
  match fuel:
    case 0n:
      all_true_flags(n)
    case 1n+p:
      match state:
        case ClosureState{+flags, +queue}:
          match queue:
            case Nil{}:
              flags
            case (+index) <> (+rest):
              process_queue(
                p,
                n,
                table,
                add_targets(mention_table_at(table, index), n, ClosureState{flags, rest}),
              )

# One seed flag per node index, in ascending index order.
def seed_flags(+remaining: Nat, +seeds: +List<Nat>, +index: Nat) -> +List<Bool>:
  match remaining:
    case 0n:
      Nil{}
    case 1n+p:
      contains_index(seeds, index) <> seed_flags(p, seeds, Nat.add(1n, index))

# ---------- Reachability closure ----------

# The number of nodes in a reachability request (the length of its mention table).
def reach_node_count(+request: ReachRequest) -> Nat:
  match request:
    case ReachRequest{_, +mentions}:
      mention_table_length(mentions)

# Whether `index` is a node of the request and occurs in its seed list.
def reach_seed_at(+request: ReachRequest, +index: Nat) -> Bool:
  match request:
    case ReachRequest{+seeds, +mentions}:
      Bool.and(Nat.is_lt(index, mention_table_length(mentions)), contains_index(seeds, index))

# The valid mention indices of node `index`, or the empty list when `index` is not a node.
def reach_mentions_at(+request: ReachRequest, +index: Nat) -> +List<Nat>:
  match request:
    case ReachRequest{_, +mentions}:
      valid_targets(mention_table_at(mentions, index), mention_table_length(mentions))

def reach_seeds_included_loop(
  +request: ReachRequest,
  +indices: +List<Nat>,
  +remaining: Nat,
  +index: Nat,
) -> Bool:
  match remaining:
    case 0n:
      True{}
    case 1n+p:
      Bool.and(
        Bool.or(Bool.not(reach_seed_at(request, index)), contains_index(indices, index)),
        reach_seeds_included_loop(request, indices, p, Nat.add(1n, index)),
      )

# Whether every valid seed of the request occurs in `indices`.
def reach_seeds_included(+request: ReachRequest, +indices: +List<Nat>) -> Bool:
  reach_seeds_included_loop(request, indices, reach_node_count(request), 0n)

def reach_mentions_closed_loop(
  +request: ReachRequest,
  +indices: +List<Nat>,
  +remaining: Nat,
  +index: Nat,
) -> Bool:
  match remaining:
    case 0n:
      True{}
    case 1n+p:
      Bool.and(
        Bool.or(
          Bool.not(contains_index(indices, index)),
          all_mentions_contained(reach_mentions_at(request, index), indices),
        ),
        reach_mentions_closed_loop(request, indices, p, Nat.add(1n, index)),
      )

# Whether every mention of every node occurring in `indices` also occurs in `indices`.
def reach_mentions_closed(+request: ReachRequest, +indices: +List<Nat>) -> Bool:
  reach_mentions_closed_loop(request, indices, reach_node_count(request), 0n)

# The node indices reachable from the request's seed nodes through repeated mention
# edges, each index returned once in strictly ascending order.
def reachable_indices(+request: ReachRequest) -> +List<Nat>:
  match request:
    case ReachRequest{+seeds, +mentions}:
      +n = mention_table_length(mentions)
      +initial = seed_flags(n, seeds, 0n)
      +closed = process_queue(n, n, mentions, ClosureState{initial, queue_from_flags(initial, 0n)})
      kept_indices_from_flags(closed, 0n)

# ---------- Release-level trimming ----------

# The level token of node `index`, or zero when `index` is not a node.
def node_level_at(+nodes: +List<TrimNode>, +index: Nat) -> Nat:
  match nodes index:
    case Nil{} _:
      0n
    case TrimNode{+level, _, _} <> (+rest) 0n:
      level
    case (_) <> (+rest) 1n+p:
      node_level_at(rest, p)

# The above-threshold mentions of node `index`, or the empty list when it is not a node.
def node_above_mentions_at(+nodes: +List<TrimNode>, +index: Nat) -> +List<Nat>:
  match nodes index:
    case Nil{} _:
      Nil{}
    case TrimNode{_, +mentions, _} <> (+rest) 0n:
      mentions
    case (_) <> (+rest) 1n+p:
      node_above_mentions_at(rest, p)

# The kept-below mentions of node `index`, or the empty list when it is not a node.
def node_below_mentions_at(+nodes: +List<TrimNode>, +index: Nat) -> +List<Nat>:
  match nodes index:
    case Nil{} _:
      Nil{}
    case TrimNode{_, _, +kept} <> (+rest) 0n:
      kept
    case (_) <> (+rest) 1n+p:
      node_below_mentions_at(rest, p)

# Choose the mentions row for a node from its level comparison.
def choose_mentions(+above: Bool, +mentions: +List<Nat>, +kept: +List<Nat>) -> +List<Nat>:
  match above:
    case True{}:
      mentions
    case False{}:
      kept

# Whether node `index` is a valid seed for `threshold`.
def trim_seed_step(
  +nodes: +List<TrimNode>,
  +index: Nat,
  +threshold: Nat,
) -> Bool:
  match nodes index:
    case Nil{} _:
      False{}
    case TrimNode{+level, _, _} <> (+rest) 0n:
      Nat.is_ge(level, threshold)
    case (_) <> (+rest) 1n+p:
      trim_seed_step(rest, p, threshold)

# The effective mentions followed when node `index` is kept.
def trim_mentions_step(
  +nodes: +List<TrimNode>,
  +index: Nat,
  +threshold: Nat,
) -> +List<Nat>:
  match nodes index:
    case Nil{} _:
      Nil{}
    case TrimNode{+level, +mentions, +kept} <> (+rest) 0n:
      choose_mentions(Nat.is_ge(level, threshold), mentions, kept)
    case (_) <> (+rest) 1n+p:
      trim_mentions_step(rest, p, threshold)

# The number of nodes in a trim request.
def trim_node_count(+request: TrimRequest) -> Nat:
  match request:
    case TrimRequest{+nodes, _}:
      node_list_length(nodes)

# The level token of node `index`, or zero when `index` is not a node.
def trim_level_at(+request: TrimRequest, +index: Nat) -> Nat:
  match request:
    case TrimRequest{+nodes, _}:
      node_level_at(nodes, index)

# Whether `index` is a node of the request whose level token is at or above the
# request's threshold.
def trim_is_seed(+request: TrimRequest, +index: Nat) -> Bool:
  match request:
    case TrimRequest{+nodes, +threshold}:
      trim_seed_step(nodes, index, threshold)

# The valid above-threshold mentions of node `index`, or the empty list when it is not a node.
def trim_above_mentions_at(+request: TrimRequest, +index: Nat) -> +List<Nat>:
  match request:
    case TrimRequest{+nodes, _}:
      valid_targets(node_above_mentions_at(nodes, index), node_list_length(nodes))

# The valid kept-below mentions of node `index`, or the empty list when it is not a node.
def trim_below_mentions_at(+request: TrimRequest, +index: Nat) -> +List<Nat>:
  match request:
    case TrimRequest{+nodes, _}:
      valid_targets(node_below_mentions_at(nodes, index), node_list_length(nodes))

# The effective mentions followed when node `index` is kept: its above-threshold
# mentions when its level is at or above the threshold, its kept-below mentions when
# its level is below the threshold, and the empty list when it is not a node.
def trim_mentions_at(+request: TrimRequest, +index: Nat) -> +List<Nat>:
  match request:
    case TrimRequest{+nodes, +threshold}:
      valid_targets(trim_mentions_step(nodes, index, threshold), node_list_length(nodes))

# One seed flag per node, in node order.
def trim_seed_flags(+nodes: +List<TrimNode>, +threshold: Nat) -> +List<Bool>:
  match nodes:
    case Nil{}:
      Nil{}
    case TrimNode{+level, _, _} <> (+rest):
      Nat.is_ge(level, threshold) <> trim_seed_flags(rest, threshold)

# One effective mention row per node, in node order.
def trim_effective_table(
  +nodes: +List<TrimNode>,
  +threshold: Nat,
) -> +List<+List<Nat>>:
  match nodes:
    case Nil{}:
      Nil{}
    case TrimNode{+level, +mentions, +kept} <> (+rest):
      +row = choose_mentions(Nat.is_ge(level, threshold), mentions, kept)
      row <> trim_effective_table(rest, threshold)

def trim_seeds_included_loop(
  +request: TrimRequest,
  +indices: +List<Nat>,
  +remaining: Nat,
  +index: Nat,
) -> Bool:
  match remaining:
    case 0n:
      True{}
    case 1n+p:
      Bool.and(
        Bool.or(Bool.not(trim_is_seed(request, index)), contains_index(indices, index)),
        trim_seeds_included_loop(request, indices, p, Nat.add(1n, index)),
      )

# Whether every valid seed of the request occurs in `indices`.
def trim_seeds_included(+request: TrimRequest, +indices: +List<Nat>) -> Bool:
  trim_seeds_included_loop(request, indices, trim_node_count(request), 0n)

def trim_mentions_closed_loop(
  +request: TrimRequest,
  +indices: +List<Nat>,
  +remaining: Nat,
  +index: Nat,
) -> Bool:
  match remaining:
    case 0n:
      True{}
    case 1n+p:
      Bool.and(
        Bool.or(
          Bool.not(contains_index(indices, index)),
          all_mentions_contained(trim_mentions_at(request, index), indices),
        ),
        trim_mentions_closed_loop(request, indices, p, Nat.add(1n, index)),
      )

# Whether every effective mention of every node occurring in `indices` also occurs
# in `indices`.
def trim_mentions_closed(+request: TrimRequest, +indices: +List<Nat>) -> Bool:
  trim_mentions_closed_loop(request, indices, trim_node_count(request), 0n)

# The node indices kept by release-level trimming: every node whose level token is
# at or above the threshold, closed under effective mentions, each index returned
# once in strictly ascending order.
def trimmed_indices(+request: TrimRequest) -> +List<Nat>:
  match request:
    case TrimRequest{+nodes, +threshold}:
      +n = node_list_length(nodes)
      +initial = trim_seed_flags(nodes, threshold)
      +table = trim_effective_table(nodes, threshold)
      +closed = process_queue(n, n, table, ClosureState{initial, queue_from_flags(initial, 0n)})
      kept_indices_from_flags(closed, 0n)
