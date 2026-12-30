# The naming rules of api-extractor-next: every named thing gets one name not used by another thing, a
# free ideal name is kept, and a blocked name is skipped to the first free suffixed candidate.
# Every name string is mapped by the host to a positive whole-number token before it reaches this
# core (0n means no name), and tokens keep no string order because the rule never orders names. The
# host only maps strings to tokens and back, reads the model, builds the input lists and formats the
# chosen tokens.

import Base

# One named thing as the naming rule sees it. `ideal` is the token of its ideal name (the part before
# the first '.'), `exports` are the tokens of its export names, `declared` false means global names do
# not apply to it, `forbidden` are the tokens of names it may not take, and `candidates` are the
# tokens of its candidate names in suffix order: the ideal name first (suffix 1), then the ideal name
# with _2, _3, and so on.
# EXTERNAL_INPUT
type NameEntry is Data:
  NameEntry{ideal: Nat, exports: +List<Nat>, declared: Bool, forbidden: +List<Nat>, candidates: +List<Nat>}

# The naming request: the entries in file order, the global name tokens, and the token of the name
# 'default'.
# EXTERNAL_INPUT
type AssignNamesRequest is Data:
  AssignNamesRequest{entries: +List<NameEntry>, globals: +List<Nat>, default_token: Nat}

# ---------- Helpers ----------

def add_if(cond: Bool, +n: Nat) -> Nat:
  match cond:
    case True{}:
      Nat.add(n, 1n)
    case False{}:
      n

def choose_nat(cond: Bool, +a: Nat, +b: Nat) -> Nat:
  match cond:
    case True{}:
      a
    case False{}:
      b

def empty_entry() -> NameEntry:
  NameEntry{0n, Nil{}, False{}, Nil{}, Nil{}}

def nat_list_length_loop(+items: +List<Nat>, +acc: Nat) -> Nat:
  match items:
    case Nil{}:
      acc
    case _ <> (+rest):
      nat_list_length_loop(rest, Nat.add(acc, 1n))

# How many items the list holds.
def list_length(+items: +List<Nat>) -> Nat:
  nat_list_length_loop(items, 0n)

def nat_list_count_loop(+items: +List<Nat>, +token: Nat, +acc: Nat) -> Nat:
  match items:
    case Nil{}:
      acc
    case (+x) <> (+rest):
      nat_list_count_loop(rest, token, add_if(Nat.is_eq(x, token), acc))

# How many times the token appears in the list.
def list_count(+items: +List<Nat>, +token: Nat) -> Nat:
  nat_list_count_loop(items, token, 0n)

# Whether the token appears in the list.
def list_contains(+items: +List<Nat>, +token: Nat) -> Bool:
  match items:
    case Nil{}:
      False{}
    case (+x) <> (+rest):
      Bool.pick(Unit -> Bool, Nat.is_eq(x, token), _ => True{}, _ => list_contains(rest, token))(Unit{})

def prepend_all(+items: +List<Nat>, +acc: +List<Nat>) -> +List<Nat>:
  match items:
    case Nil{}:
      acc
    case x <> (+rest):
      x <> prepend_all(rest, acc)

def entry_at_loop(+entries: +List<NameEntry>, +index: Nat) -> NameEntry:
  match entries index:
    case Nil{} _:
      empty_entry()
    case e <> _ 0n:
      e
    case _ <> (+rest) 1n+p:
      entry_at_loop(rest, p)

# The entry at the 0-based index, or an entry with ideal 0n, no exports, declared false, no forbidden
# names and no candidates when the index is past the end.
def entry_at(+request: AssignNamesRequest, +index: Nat) -> NameEntry:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      entry_at_loop(entries, index)

def ideal_of_entry(+entry: NameEntry) -> Nat:
  match entry:
    case NameEntry{+ideal, _, _, _, _}:
      ideal

def candidates_of_entry(+entry: NameEntry) -> +List<Nat>:
  match entry:
    case NameEntry{_, _, _, _, +candidates}:
      candidates

def entry_count_loop(+entries: +List<NameEntry>, +acc: Nat) -> Nat:
  match entries:
    case Nil{}:
      acc
    case _ <> (+rest):
      entry_count_loop(rest, Nat.add(acc, 1n))

# How many entries the request holds.
def entry_count(+request: AssignNamesRequest) -> Nat:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      entry_count_loop(entries, 0n)

# The ideal name token of the entry at the 0-based index, or 0n when the index is past the end.
def ideal_at(+request: AssignNamesRequest, +index: Nat) -> Nat:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      ideal_of_entry(entry_at_loop(entries, index))

def export_name_used_loop(+entries: +List<NameEntry>, +token: Nat) -> Bool:
  match entries:
    case Nil{}:
      False{}
    case NameEntry{_, +exports, _, _, _} <> (+rest):
      Bool.pick(
        Unit -> Bool,
        list_contains(exports, token),
        _ => True{},
        _ => export_name_used_loop(rest, token),
      )(Unit{})

# Whether any entry exports the token.
def export_name_used(+request: AssignNamesRequest, +token: Nat) -> Bool:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      export_name_used_loop(entries, token)

def parts_allow(+declared: Bool, +forbidden: +List<Nat>, +globals: +List<Nat>, +default_token: Nat, +token: Nat) -> Bool:
  match declared:
    case True{}:
      Bool.and(
        Bool.not(Nat.is_eq(token, default_token)),
        Bool.and(Bool.not(list_contains(globals, token)), Bool.not(list_contains(forbidden, token))),
      )
    case False{}:
      Bool.and(Bool.not(Nat.is_eq(token, default_token)), Bool.not(list_contains(forbidden, token)))

def entry_allows(+entry: NameEntry, +globals: +List<Nat>, +default_token: Nat, +token: Nat) -> Bool:
  match entry:
    case NameEntry{_, _, +declared, +forbidden, _}:
      parts_allow(declared, forbidden, globals, default_token, token)

# Whether the entry at the 0-based index may take the token: the token is not the default token, the
# entry's forbidden tokens do not contain it, and it is not a global token when global names apply to
# the entry (the entry is declared). False when the index is past the end.
def name_allowed(+request: AssignNamesRequest, +index: Nat, +token: Nat) -> Bool:
  match request:
    case AssignNamesRequest{+entries, +globals, +default_token}:
      entry_allows(entry_at_loop(entries, index), globals, default_token, token)

def ideal_free_entry(
  +ideal: Nat,
  +exports: +List<Nat>,
  +declared: Bool,
  +forbidden: +List<Nat>,
  +globals: +List<Nat>,
  +default_token: Nat,
) -> Bool:
  Bool.and(
    list_contains(exports, ideal),
    parts_allow(declared, forbidden, globals, default_token, ideal),
  )

def ideal_free_request_entry(+entry: NameEntry, +globals: +List<Nat>, +default_token: Nat) -> Bool:
  match entry:
    case NameEntry{+ideal, +exports, +declared, +forbidden, _}:
      ideal_free_entry(ideal, exports, declared, forbidden, globals, default_token)

# The item at the 0-based index of the list, or 0n when the index is past the end.
def name_at(+names: +List<Nat>, +index: Nat) -> Nat:
  match names index:
    case Nil{} _:
      0n
    case x <> _ 0n:
      x
    case _ <> (+rest) 1n+p:
      name_at(rest, p)

# ---------- Naming ----------

def collect_exports_loop(+entries: +List<NameEntry>, +acc: +List<Nat>) -> +List<Nat>:
  match entries:
    case Nil{}:
      acc
    case NameEntry{_, +exports, _, _, _} <> (+rest):
      collect_exports_loop(rest, prepend_all(exports, acc))

def candidate_free_parts(
  +declared: Bool,
  +forbidden: +List<Nat>,
  +globals: +List<Nat>,
  +default_token: Nat,
  +used: +List<Nat>,
  +token: Nat,
) -> Bool:
  Bool.and(
    parts_allow(declared, forbidden, globals, default_token, token),
    Bool.not(list_contains(used, token)),
  )

def first_free_in(
  +candidates: +List<Nat>,
  +declared: Bool,
  +forbidden: +List<Nat>,
  +globals: +List<Nat>,
  +default_token: Nat,
  +used: +List<Nat>,
) -> Nat:
  match candidates:
    case Nil{}:
      0n
    case (+c) <> (+rest):
      Bool.pick(
        Unit -> Nat,
        candidate_free_parts(declared, forbidden, globals, default_token, used, c),
        _ => c,
        _ => first_free_in(rest, declared, forbidden, globals, default_token, used),
      )(Unit{})

def choose_name_for(
  +entry: NameEntry,
  +globals: +List<Nat>,
  +default_token: Nat,
  +used: +List<Nat>,
) -> Nat:
  match entry:
    case NameEntry{+ideal, +exports, +declared, +forbidden, +candidates}:
      Bool.pick(
        Unit -> Nat,
        Bool.and(
          ideal_free_entry(ideal, exports, declared, forbidden, globals, default_token),
          Nat.is_eq(list_count(used, ideal), list_count(exports, ideal)),
        ),
        _ => ideal,
        _ => first_free_in(candidates, declared, forbidden, globals, default_token, used),
      )(Unit{})

def assign_loop(
  +entries: +List<NameEntry>,
  +globals: +List<Nat>,
  +default_token: Nat,
  +used: +List<Nat>,
  +acc: +List<Nat>,
) -> +List<Nat>:
  match entries:
    case Nil{}:
      List.reverse(&2, Nat, acc)
    case (+entry) <> (+rest):
      +chosen = choose_name_for(entry, globals, default_token, used)
      assign_loop(rest, globals, default_token, chosen <> used, chosen <> acc)

# Assign one name token to each entry in entry order. When the entry's ideal name is free, take the
# ideal token; otherwise take the entry's first free candidate in suffix order. Every chosen token
# joins the used names for the entries after it.
def assign_names(+request: AssignNamesRequest) -> +List<Nat>:
  match request:
    case AssignNamesRequest{+entries, +globals, +default_token}:
      assign_loop(entries, globals, default_token, collect_exports_loop(entries, Nil{}), Nil{})

# The chosen name token of the entry at the 0-based index in assign_names(request), or 0n when the
# index is past the end.
def chosen_at(+request: AssignNamesRequest, +index: Nat) -> Nat:
  name_at(assign_names(request), index)

def chosen_before_loop(+request: AssignNamesRequest, +countdown: Nat, +token: Nat) -> Bool:
  match countdown:
    case 0n:
      False{}
    case 1n+p:
      Bool.pick(
        Unit -> Bool,
        Nat.is_eq(chosen_at(request, p), token),
        _ => True{},
        _ => chosen_before_loop(request, p, token),
      )(Unit{})

def chosen_before(+request: AssignNamesRequest, +index: Nat, +token: Nat) -> Bool:
  chosen_before_loop(request, index, token)

# Whether the token is an export name of any entry or is the chosen name of an entry before the
# 0-based index.
def used_before(+request: AssignNamesRequest, +index: Nat, +token: Nat) -> Bool:
  Bool.pick(
    Unit -> Bool,
    export_name_used(request, token),
    _ => True{},
    _ => chosen_before(request, index, token),
  )(Unit{})

# Whether the token is a free candidate for the entry at the 0-based index: the entry may take it and
# it was not used before the index.
def candidate_is_free(+request: AssignNamesRequest, +index: Nat, +token: Nat) -> Bool:
  Bool.pick(
    Unit -> Bool,
    name_allowed(request, index, token),
    _ => Bool.not(used_before(request, index, token)),
    _ => False{},
  )(Unit{})

# The candidate token at the 0-based position of the entry at the 0-based index, or 0n when either
# index is past the end.
def candidate_at(+request: AssignNamesRequest, +index: Nat, +position: Nat) -> Nat:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      name_at(candidates_of_entry(entry_at_loop(entries, index)), position)

# Whether every candidate at the positions below the 0-based position of the entry at the 0-based
# index is not free for that entry. True at position 0n.
def earlier_candidates_blocked(+request: AssignNamesRequest, +index: Nat, +position: Nat) -> Bool:
  match position:
    case 0n:
      True{}
    case 1n+p:
      Bool.pick(
        Unit -> Bool,
        candidate_is_free(request, index, candidate_at(request, index, p)),
        _ => False{},
        _ => earlier_candidates_blocked(request, index, p),
      )(Unit{})

def scan_candidates(+request: AssignNamesRequest, +index: Nat, +candidates: +List<Nat>) -> Nat:
  match candidates:
    case Nil{}:
      0n
    case (+c) <> (+rest):
      Bool.pick(
        Unit -> Nat,
        candidate_is_free(request, index, c),
        _ => c,
        _ => scan_candidates(request, index, rest),
      )(Unit{})

# The first candidate token of the entry at the 0-based index that is free, in suffix order, or 0n
# when the entry has no free candidate or the index is past the end.
def first_free_candidate(+request: AssignNamesRequest, +index: Nat) -> Nat:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      scan_candidates(request, index, candidates_of_entry(entry_at_loop(entries, index)))

# ---------- Request conditions ----------

def export_owner_count_loop(+entries: +List<NameEntry>, +token: Nat, +acc: Nat) -> Nat:
  match entries:
    case Nil{}:
      acc
    case NameEntry{_, +exports, _, _, _} <> (+rest):
      export_owner_count_loop(rest, token, add_if(list_contains(exports, token), acc))

def export_owner_count(+request: AssignNamesRequest, +token: Nat) -> Nat:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      export_owner_count_loop(entries, token, 0n)

# Whether the ideal name of the entry at the 0-based index is free: the entry exports the ideal token
# and the entry may take it, no other entry exports that token, and no earlier entry chose it. False
# when the index is past the end.
def ideal_is_free(+request: AssignNamesRequest, +index: Nat) -> Bool:
  match request:
    case AssignNamesRequest{+entries, +globals, +default_token}:
      +entry = entry_at_loop(entries, index)
      +ideal = ideal_of_entry(entry)
      Bool.and(
        ideal_free_request_entry(entry, globals, default_token),
        Bool.and(
          Nat.is_le(export_owner_count(request, ideal), 1n),
          Bool.not(chosen_before(request, index, ideal)),
        ),
      )

# Whether the token is exported by more than one entry.
def export_owned_twice(+request: AssignNamesRequest, +token: Nat) -> Bool:
  Nat.is_gt(export_owner_count(request, token), 1n)

def exports_list_unique(+request: AssignNamesRequest, +items: +List<Nat>) -> Bool:
  match items:
    case Nil{}:
      True{}
    case (+x) <> (+rest):
      Bool.pick(
        Unit -> Bool,
        Nat.is_le(export_owner_count(request, x), 1n),
        _ => exports_list_unique(request, rest),
        _ => False{},
      )(Unit{})

def exports_unique_loop(+request: AssignNamesRequest, +entries: +List<NameEntry>) -> Bool:
  match entries:
    case Nil{}:
      True{}
    case NameEntry{_, +exports, _, _, _} <> (+rest):
      Bool.pick(
        Unit -> Bool,
        exports_list_unique(request, exports),
        _ => exports_unique_loop(request, rest),
        _ => False{},
      )(Unit{})

# Whether no token is exported by more than one entry.
def exports_unique(+request: AssignNamesRequest) -> Bool:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      exports_unique_loop(request, entries)

def candidates_distinct_list(+items: +List<Nat>) -> Bool:
  match items:
    case Nil{}:
      True{}
    case (+x) <> (+rest):
      Bool.pick(
        Unit -> Bool,
        list_contains(rest, x),
        _ => False{},
        _ => candidates_distinct_list(rest),
      )(Unit{})

def blocked_in_candidates(+request: AssignNamesRequest, +index: Nat, +items: +List<Nat>, +acc: Nat) -> Nat:
  match items:
    case Nil{}:
      acc
    case (+c) <> (+rest):
      blocked_in_candidates(
        request,
        index,
        rest,
        add_if(Bool.not(candidate_is_free(request, index, c)), acc),
      )

def entry_ready(+request: AssignNamesRequest, +index: Nat) -> Bool:
  match request:
    case AssignNamesRequest{+entries, _, _}:
      +candidates = candidates_of_entry(entry_at_loop(entries, index))
      Bool.pick(
        Unit -> Bool,
        candidates_distinct_list(candidates),
        _ => Bool.pick(
          Unit -> Bool,
          Nat.is_ge(
            list_length(candidates),
            Nat.add(2n, blocked_in_candidates(request, index, candidates, 0n)),
          ),
          _ => True{},
          _ => False{},
        )(Unit{}),
        _ => False{},
      )(Unit{})

def names_ready_loop(+request: AssignNamesRequest, +remaining: Nat) -> Bool:
  match remaining:
    case 0n:
      True{}
    case 1n+p:
      Bool.pick(
        Unit -> Bool,
        entry_ready(request, p),
        _ => names_ready_loop(request, p),
        _ => False{},
      )(Unit{})

# Whether every entry's candidate list holds distinct tokens and enough tokens to reach a free
# candidate past every blocked name: at least 2n plus the number of candidate positions of that entry
# whose token is not a free candidate for that entry (already named by the default token, an export
# name, an applicable global name or a forbidden name, or chosen for an earlier entry).
def names_ready(+request: AssignNamesRequest) -> Bool:
  names_ready_loop(request, entry_count(request))
