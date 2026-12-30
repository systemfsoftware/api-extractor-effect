import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws
import ./ProofLemmas.bend as PL

def Laws.append_gap_empty_is_identity(pieces):
  {==}

def Laws.append_gap_non_child_increments_count(tok):
  {==}

def Laws.append_pieces_empty_right_is_identity(left):
  {==}

def Laws.append_pieces_plain_text_coalesces(a, b):
  {==}

def Laws.assemble_cut_items_empty_is_empty():
  {==}

def Laws.assemble_cut_items_anonymous_no_coalesce(tok, sp, id):
  {==}

def Laws.witness_binding_rename_free_choice():
  (Core.RenameRequest{Core.BindingParameter{} <> Nil{}, Nil{}}, {==})

def Laws.append_gap_preserves_text_and_barriers(pieces, gap):
  PL.append_gap_barrier_ids(pieces, gap)

def Laws.append_pieces_conserves_text_tokens(left, right):
  PL.append_pieces_loop_text(right, left)

def Laws.append_pieces_conserves_barrier_tags(left, right):
  PL.append_pieces_loop_barrier_tags(right, left)

def Laws.append_pieces_conserves_barrier_ids(left, right):
  PL.append_pieces_loop_barrier_ids(right, left)

def Laws.assemble_cut_items_conserves_text_tokens(items):
  PL.assemble_cut_items_loop_text(items, Nil{})

def Laws.assemble_cut_items_conserves_barrier_tags_and_ids(items):
  PL.assemble_cut_items_loop_barrier_ids(items, Nil{})

def Laws.binding_rename_length_matches_count(req):
  PL.binding_rename_length(req)

def Laws.binding_rename_at_past_end_is_zero(req, offset):
  PL.binding_rename_at_past_end(req, offset)

def Laws.binding_rename_refusal_when_unavailable(params):
  PL.binding_rename_refusal(params)

def Laws.cut_plan_empty_events_no_trailing_gap_when_at_end(pos):
  PL.cut_plan_empty_no_trailing(pos)

def Laws.binding_rename_avoids_named_tokens(req):
  PL.binding_rename_disjoint_named(req)

def Laws.binding_rename_tokens_pairwise_distinct(req):
  PL.binding_rename_distinct(req)

def Laws.binding_rename_candidate_is_free_iff_unblocked(req, idx):
  PL.binding_rename_candidate_absent(req, idx)

def Laws.cut_plan_final_cursor_matches_helper(start, end, events):
  PL.cut_plan_final_cursor_matches(start, end, events)

def Laws.cut_plan_final_omit_matches_helper(start, end, events):
  PL.cut_plan_final_omit_matches(start, end, events)

def Laws.cut_plan_placed_events_strictly_ascending(start, end, events):
  PL.cut_plan_placed_ordered(start, end, events)
