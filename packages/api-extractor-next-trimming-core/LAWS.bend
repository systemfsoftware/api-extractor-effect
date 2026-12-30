# What holds for release-level trimming: reachable_indices (the mention-edge closure from seeds) and
# trimmed_indices (nodes at or above the release-level threshold, closed under effective mentions).
# Gemini Auto drafts 20261230T120336Z-4c074fad (all laws) and 20261230T124511Z-a7d18a7d (guarded
# replacement for trim_out_of_bounds_mentions_empty after the first draft omitted its out-of-bounds
# precondition), frozen with syntax-only normalization: a guard written as the Bend-legal guarded
# implication `{guard : Bool} -> {equality : T}` and Bool constructor spelling True{}/False{}.

import Base
import ./Core.bend as Core

# 1. Every seed node of a reachability request is returned
law reach_seeds_included_holds:
  for req: Core.ReachRequest
  {Core.reach_seeds_included(req, Core.reachable_indices(req)) == True{} : Bool}

# 2. reachable_indices is closed under mention edges
law reach_mentions_closed_holds:
  for req: Core.ReachRequest
  {Core.reach_mentions_closed(req, Core.reachable_indices(req)) == True{} : Bool}

# 3. reachable_indices is strictly ascending without duplicates
law reach_indices_ordered_holds:
  for req: Core.ReachRequest
  {Core.indices_ordered(Core.reachable_indices(req)) == True{} : Bool}

# 4. Every reachable_indices entry is a node index of the request
law reach_indices_in_bounds:
  for req: Core.ReachRequest
  {Core.all_indices_below(Core.reachable_indices(req), Core.reach_node_count(req)) == True{} : Bool}

# 5. An at-or-above-threshold node follows its above-threshold mentions
law trim_effective_mentions_at_or_above:
  for req: Core.TrimRequest
  for idx: Nat
  {Core.trim_is_seed(req, idx) == True{} : Bool} -> {Core.trim_mentions_at(req, idx) == Core.trim_above_mentions_at(req, idx) : +List<Nat>}

# 6. A below-threshold node follows its kept-below mentions
law trim_effective_mentions_below:
  for req: Core.TrimRequest
  for idx: Nat
  {Core.trim_is_seed(req, idx) == False{} : Bool} -> {Core.trim_mentions_at(req, idx) == Core.trim_below_mentions_at(req, idx) : +List<Nat>}

# 7. Every node at or above the threshold is returned by trimmed_indices
law trim_seeds_included_holds:
  for req: Core.TrimRequest
  {Core.trim_seeds_included(req, Core.trimmed_indices(req)) == True{} : Bool}

# 8. trimmed_indices is closed under trim_mentions_at
law trim_mentions_closed_holds:
  for req: Core.TrimRequest
  {Core.trim_mentions_closed(req, Core.trimmed_indices(req)) == True{} : Bool}

# 9. trimmed_indices is strictly ascending without duplicates
law trim_indices_ordered_holds:
  for req: Core.TrimRequest
  {Core.indices_ordered(Core.trimmed_indices(req)) == True{} : Bool}

# 10. Every trimmed_indices entry is a node index of the request
law trim_indices_in_bounds:
  for req: Core.TrimRequest
  {Core.all_indices_below(Core.trimmed_indices(req), Core.trim_node_count(req)) == True{} : Bool}

# 11. An out-of-bounds index has empty effective mentions
law trim_out_of_bounds_mentions_empty:
  for req: Core.TrimRequest
  for idx: Nat
  {Nat.is_ge(idx, Core.trim_node_count(req)) == True{} : Bool} -> {Core.trim_mentions_at(req, idx) == [] : +List<Nat>}
