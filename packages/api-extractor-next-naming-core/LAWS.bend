# What holds for the naming rule of api-extractor-next: every entry gets one name, no two
# entries in one file share a name, a free ideal name is kept, and a blocked ideal name takes the
# first free candidate in suffix order.
# Frozen with syntax-only normalization: Bool constructor spelling True{}/False{}.

import Base
import ./Core.bend as Core

law assign_names_length_matches_entries:
  for req: Core.AssignNamesRequest
  {Core.list_length(Core.assign_names(req)) == Core.entry_count(req) : Nat}


law assign_names_at_most_once:
  for req: Core.AssignNamesRequest
  for tok: Nat
  {Core.exports_unique(req) == True{} : Bool} -> {Core.names_ready(req) == True{} : Bool} -> {Nat.is_lt(Core.list_count(Core.assign_names(req), tok), (2n : Nat)) == True{} : Bool}


law ideal_free_keeps_ideal:
  for req: Core.AssignNamesRequest
  for idx: Nat
  {Core.ideal_is_free(req, idx) == True{} : Bool} -> {Core.chosen_at(req, idx) == Core.ideal_at(req, idx) : Nat}


law ideal_blocked_takes_first_free_candidate:
  for req: Core.AssignNamesRequest
  for idx: Nat
  {Core.ideal_is_free(req, idx) == False{} : Bool} -> {Core.chosen_at(req, idx) == Core.first_free_candidate(req, idx) : Nat}


law chosen_token_allowed_for_entry:
  for req: Core.AssignNamesRequest
  for idx: Nat
  {Core.names_ready(req) == True{} : Bool} -> {Nat.is_lt(idx, Core.entry_count(req)) == True{} : Bool} -> {Core.name_allowed(req, idx, Core.chosen_at(req, idx)) == True{} : Bool}


law blocked_ideal_not_used_before:
  for req: Core.AssignNamesRequest
  for idx: Nat
  {Core.names_ready(req) == True{} : Bool} -> {Nat.is_lt(idx, Core.entry_count(req)) == True{} : Bool} -> {Core.ideal_is_free(req, idx) == False{} : Bool} -> {Core.used_before(req, idx, Core.chosen_at(req, idx)) == False{} : Bool}


law first_free_candidate_skips_earlier_blocked:
  for req: Core.AssignNamesRequest
  for idx: Nat
  for pos: Nat
  {Core.names_ready(req) == True{} : Bool} -> {Nat.is_lt(idx, Core.entry_count(req)) == True{} : Bool} -> {Nat.is_lt(pos, Core.list_length(Core.candidates_of_entry(Core.entry_at(req, idx)))) == True{} : Bool} -> {Core.candidate_at(req, idx, pos) == Core.first_free_candidate(req, idx) : Nat} -> {Core.earlier_candidates_blocked(req, idx, pos) == True{} : Bool}


law first_free_candidate_zero_implies_no_free_or_oob:
  for req: Core.AssignNamesRequest
  for idx: Nat
  {Core.list_contains(Core.candidates_of_entry(Core.entry_at(req, idx)), (0n : Nat)) == False{} : Bool} -> {Core.first_free_candidate(req, idx) == (0n : Nat) : Nat} -> {Core.earlier_candidates_blocked(req, idx, Core.list_length(Core.candidates_of_entry(Core.entry_at(req, idx)))) == True{} : Bool}


law liveness_ready_request_has_nonzero_chosen:
  for req: Core.AssignNamesRequest
  for idx: Nat
  exs tok: Nat
  {Core.names_ready(req) == True{} : Bool} -> {Nat.is_lt(idx, Core.entry_count(req)) == True{} : Bool} -> {Core.chosen_at(req, idx) == tok : Nat}
