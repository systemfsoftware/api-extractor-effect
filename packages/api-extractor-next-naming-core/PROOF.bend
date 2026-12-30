import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws
import ./ProofAux.bend as Aux

def Laws.assign_names_length_matches_entries(req):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      Aux.assign_loop_len(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), Nil{})

def Laws.ideal_free_keeps_ideal(req, idx, h):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +nf = Aux.name_at_fold(entries, globals, default_token, u0, i)
      %Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), Aux.fold_choice(entries, globals, default_token, u0, i), nf) : {_ == Core.ideal_at(Core.AssignNamesRequest{entries, globals, default_token}, i) : Nat}
      Aux.ideal_free_fold_choice(entries, globals, default_token, i, h)

def Laws.chosen_token_allowed_for_entry(req, idx, hready, hlt):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +nf = Aux.name_at_fold(entries, globals, default_token, u0, i)
      %Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), Aux.fold_choice(entries, globals, default_token, u0, i), nf) : {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, i, _) == True{} : Bool}
      +e = Core.entry_at_loop(entries, i)
      Aux.choose_allowed_bool(entries, globals, default_token, i, hready, hlt, Core.ideal_free_request_entry(e, globals, default_token), {==})

def Laws.first_free_candidate_zero_implies_no_free_or_oob(req, idx, hno, hfirst):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, i))
      Aux.earlier_from_scan_zero(entries, globals, default_token, i, Core.list_length(cands), Aux.lt_succ_self(Core.list_length(cands)), hno, hfirst)


def Laws.first_free_candidate_skips_earlier_blocked(req, idx, pos, hready, hlt, hpos, hprem):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +p = pos
      +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, i))
      +reqC: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +er = Aux.entry_ready_of_names_ready(reqC, i, hready, hlt)
      +ep = Aux.entry_ready_parts(entries, globals, default_token, i)
      +ig = Nat.is_ge(Core.list_length(cands), Nat.add(2n, Core.blocked_in_candidates(reqC, i, cands, 0n)))
      +andTrue = Equal.trans(Bool, Bool.and(Core.candidates_distinct_list(cands), ig), Core.entry_ready(reqC, i), True{}, Equal.sym(Bool, Core.entry_ready(reqC, i), Bool.and(Core.candidates_distinct_list(cands), ig), ep), er)
      +cdist = Aux.and_left(Core.candidates_distinct_list(cands), ig, andTrue)
      +hscan = Equal.sym(Nat, Core.candidate_at(reqC, i, p), Core.first_free_candidate(reqC, i), hprem)
      Aux.earlier_before_scan_target(entries, globals, default_token, i, p, cdist, hpos, hscan, p, Aux.lt_succ_self(p))

def Laws.blocked_ideal_not_used_before(req, idx, hready, hlt, hideal):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +nf = Aux.name_at_fold(entries, globals, default_token, u0, i)
      +ib = Aux.ideal_blocked_choice_bool(entries, globals, default_token, i, hideal, Nat.is_lt(i, Core.entry_count_loop(entries, 0n)), {==})
      +eq = Equal.trans(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), Aux.fold_choice(entries, globals, default_token, u0, i), Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, i), nf, ib)
      %Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, i), eq) : {Core.used_before(Core.AssignNamesRequest{entries, globals, default_token}, i, _) == False{} : Bool}
      +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, i))
      +reqC: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +er = Aux.entry_ready_of_names_ready(reqC, i, hready, hlt)
      +ep = Aux.entry_ready_parts(entries, globals, default_token, i)
      +ig = Nat.is_ge(Core.list_length(cands), Nat.add(2n, Core.blocked_in_candidates(reqC, i, cands, 0n)))
      +andTrue = Equal.trans(Bool, Bool.and(Core.candidates_distinct_list(cands), ig), Core.entry_ready(reqC, i), True{}, Equal.sym(Bool, Core.entry_ready(reqC, i), Bool.and(Core.candidates_distinct_list(cands), ig), ep), er)
      +igTrue = Aux.and_right(Core.candidates_distinct_list(cands), ig, andTrue)
      +free = Aux.scan_free_strong(reqC, i, cands, igTrue)
      +notUsed = Aux.pick_branch_true(Core.name_allowed(reqC, i, Core.first_free_candidate(reqC, i)), Bool.not(Core.used_before(reqC, i, Core.first_free_candidate(reqC, i))), free)
      Aux.not_true_to_false(Core.used_before(reqC, i, Core.first_free_candidate(reqC, i)), notUsed)

def Laws.ideal_blocked_takes_first_free_candidate(req, idx, h):
  match req:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +nf = Aux.name_at_fold(entries, globals, default_token, u0, i)
      %Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), Aux.fold_choice(entries, globals, default_token, u0, i), nf) : {_ == Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, i) : Nat}
      Aux.ideal_blocked_choice_bool(entries, globals, default_token, i, h, Nat.is_lt(i, Core.entry_count_loop(entries, 0n)), {==})

def liveness_free_eq(req: Core.AssignNamesRequest, idx: Nat, +free: Bool, hfree: {free == Core.ideal_is_free(req, idx) : Bool}) -> {Core.chosen_at(req, idx) == Core.choose_nat(free, Core.ideal_at(req, idx), Core.first_free_candidate(req, idx)) : Nat}:
  match free:
    case True{}:
      +h = Equal.sym(Bool, True{}, Core.ideal_is_free(req, idx), hfree)
      Laws.ideal_free_keeps_ideal(req, idx, h)
    case False{}:
      +h = Equal.sym(Bool, False{}, Core.ideal_is_free(req, idx), hfree)
      Laws.ideal_blocked_takes_first_free_candidate(req, idx, h)

def Laws.liveness_ready_request_has_nonzero_chosen(req, idx):
  +r = req
  +i = idx
  +free = Core.ideal_is_free(r, i)
  +chosen = Core.choose_nat(free, Core.ideal_at(r, i), Core.first_free_candidate(r, i))
  (chosen, hr => hlt => liveness_free_eq(r, i, free, {==}))

def Laws.assign_names_at_most_once(req, tok, hxu, hready):
  +r = req
  +t = tok
  hdup = Aux.assign_names_dup_no_match(r, t, hready, hxu)
  Aux.list_count_lt_two_of_no_later_dup(Core.assign_names(r), t, hdup)
