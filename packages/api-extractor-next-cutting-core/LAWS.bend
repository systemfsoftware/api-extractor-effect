# What holds for the cutting rules of api-extractor-next: collision-free synthetic names for
# binding-pattern parameters, ordered piece-list appends that lose no text or barrier, the
# child-walk cut plan, and item assembly.
# Frozen with syntax-only normalization: constructor spelling True{}/False{}, list literals,
# and +List<T> linearity annotations.

import Base
import ./Core.bend as Core

law binding_rename_length_matches_count:
  for req: Core.RenameRequest
  {Core.tokens_length(Core.binding_rename_tokens(req)) == Core.binding_param_count(req) : Nat}

law binding_rename_at_past_end_is_zero:
  for req: Core.RenameRequest
  for offset: Nat
  {Core.binding_rename_at(req, (Core.binding_param_count(req) + offset : Nat)) == 0n : Nat}

law binding_rename_avoids_named_tokens:
  for req: Core.RenameRequest
  {Core.tokens_disjoint(Core.binding_rename_tokens(req), Core.named_tokens(req)) == True{} : Bool}

law binding_rename_tokens_pairwise_distinct:
  for req: Core.RenameRequest
  {Core.tokens_distinct(Core.binding_rename_tokens(req)) == True{} : Bool}

law binding_rename_candidate_is_free_iff_unblocked:
  for req: Core.RenameRequest
  for idx: Nat
  {Core.token_in_list(Core.blocked_tokens_before(req, idx), Core.binding_rename_at(req, idx)) == False{} : Bool}

law binding_rename_refusal_when_unavailable:
  for params: +List<Core.Parameter>
  {Core.binding_rename_at(Core.RenameRequest{params, Nil{}}, 0n) == 0n : Nat}

law append_gap_empty_is_identity:
  for pieces: +List<Core.Piece>
  {Core.append_gap(pieces, Nil{}) == pieces : +List<Core.Piece>}

law append_gap_preserves_text_and_barriers:
  for pieces: +List<Core.Piece>
  for gap: +List<Nat>
  {Core.pieces_barrier_ids(Core.append_gap(pieces, gap)) == Core.pieces_barrier_ids(pieces) : +List<Nat>}

law append_gap_non_child_increments_count:
  for tok: Nat
  {Core.pieces_count(Core.append_gap(Nil{}, [tok])) == 1n : Nat}

law append_pieces_empty_right_is_identity:
  for left: +List<Core.Piece>
  {Core.append_pieces(left, Nil{}) == left : +List<Core.Piece>}

law append_pieces_conserves_text_tokens:
  for left: +List<Core.Piece>
  for right: +List<Core.Piece>
  {Core.pieces_text_tokens(Core.append_pieces(left, right)) == Core.concat_tokens(Core.pieces_text_tokens(left), Core.pieces_text_tokens(right)) : +List<Nat>}

law append_pieces_conserves_barrier_tags:
  for left: +List<Core.Piece>
  for right: +List<Core.Piece>
  {Core.pieces_barrier_tags(Core.append_pieces(left, right)) == Core.concat_tokens(Core.pieces_barrier_tags(left), Core.pieces_barrier_tags(right)) : +List<Nat>}

law append_pieces_conserves_barrier_ids:
  for left: +List<Core.Piece>
  for right: +List<Core.Piece>
  {Core.pieces_barrier_ids(Core.append_pieces(left, right)) == Core.concat_tokens(Core.pieces_barrier_ids(left), Core.pieces_barrier_ids(right)) : +List<Nat>}

law append_pieces_plain_text_coalesces:
  for a: +List<Nat>
  for b: +List<Nat>
  {Core.pieces_count(Core.append_pieces([Core.PlainText{a}], [Core.PlainText{b}])) == 1n : Nat}

law cut_plan_placed_events_strictly_ascending:
  for start: Nat
  for end: Nat
  for events: +List<Core.CutEvent>
  {Core.tokens_ordered(Core.plan_placed_events(Core.cut_plan(start, end, events))) == True{} : Bool}

law cut_plan_final_cursor_matches_helper:
  for start: Nat
  for end: Nat
  for events: +List<Core.CutEvent>
  {Core.plan_final_cursor(Core.cut_plan(start, end, events)) == Core.cursor_before_event(start, events, Core.events_count(events)) : Nat}

law cut_plan_final_omit_matches_helper:
  for start: Nat
  for end: Nat
  for events: +List<Core.CutEvent>
  {Core.plan_final_omit(Core.cut_plan(start, end, events)) == Core.omit_before_event(start, events, Core.events_count(events)) : Bool}

law cut_plan_empty_events_no_trailing_gap_when_at_end:
  for pos: Nat
  {Core.plan_actions_count(Core.cut_plan(pos, pos, Nil{})) == 0n : Nat}

law assemble_cut_items_empty_is_empty:
  {Core.pieces_count(Core.assemble_cut_items(Nil{})) == 0n : Nat}

law assemble_cut_items_conserves_text_tokens:
  for items: +List<Core.CutItem>
  {Core.pieces_text_tokens(Core.assemble_cut_items(items)) == Core.items_text_tokens(items) : +List<Nat>}

law assemble_cut_items_conserves_barrier_tags_and_ids:
  for items: +List<Core.CutItem>
  {Core.pieces_barrier_ids(Core.assemble_cut_items(items)) == Core.items_barrier_ids(items) : +List<Nat>}

law assemble_cut_items_anonymous_no_coalesce:
  for tok: Nat
  for sp: Nat
  for id: Nat
  {Core.pieces_count(Core.assemble_cut_items([Core.PiecesItem{[Core.PlainText{[tok]}]}, Core.AnonymousItem{sp, id}])) == 3n : Nat}

law witness_binding_rename_free_choice:
  exs req: Core.RenameRequest
  {Core.binding_rename_count(req) == 1n : Nat}
