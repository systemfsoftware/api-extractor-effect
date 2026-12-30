# The cutting rules of api-extractor-next: an ordered declaration node's children are
# walked with a cursor and omit-next-gap state into ordered gap/child actions whose
# gaps and child pieces assemble into one ordered piece list without losing,
# duplicating or reordering text, and binding-pattern parameters receive
# collision-free synthetic names in order. Every string is mapped by the host to a
# positive whole-number token (0n means no token); a text piece or gap carries an
# ordered list of tokens that the host decodes by joining the token strings in order.
# The host only reads the AST, slices text, maps tokens and calls this core.

import Base

# ---------- Internal shared helpers ----------

# Choose between two deferred results from a computed boolean.
def select_bool(t: Unit -> Bool, f: Unit -> Bool, which: Bool) -> Bool:
  match which:
    case True{}:
      t(Unit{})
    case False{}:
      f(Unit{})

# Choose between two deferred natural numbers from a computed boolean.
def select_nat(t: Unit -> Nat, f: Unit -> Nat, which: Bool) -> Nat:
  match which:
    case True{}:
      t(Unit{})
    case False{}:
      f(Unit{})

# The larger of two natural numbers.
def cutting_nat_max(+a: Nat, +b: Nat) -> Nat:
  select_nat(u => b, u => a, Nat.is_lt(a, b))

# ---------- Shared token-list helpers ----------

# Add one to `n` when `cond` is true.
def add_one_if(cond: Bool, +n: Nat) -> Nat:
  match cond:
    case True{}:
      Nat.add(1n, n)
    case False{}:
      n

# Concatenate `right` after `left`.
def concat_tokens(+left: +List<Nat>, +right: +List<Nat>) -> +List<Nat>:
  match left:
    case Nil{}:
      right
    case (+head) <> (+rest):
      head <> concat_tokens(rest, right)
# Append one token at the end of a token list.
def append_token_end(+tokens: +List<Nat>, +token: Nat) -> +List<Nat>:
  concat_tokens(tokens, token <> Nil{})

# How many tokens `tokens` holds.
def tokens_length(+tokens: +List<Nat>) -> Nat:
  match tokens:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, tokens_length(rest))

# Whether a nonzero token occurs in `tokens`.
def token_in_list_nonzero(+tokens: +List<Nat>, +token: Nat) -> Bool:
  match tokens:
    case Nil{}:
      False{}
    case (+head) <> (+rest):
      Bool.or(Nat.is_eq(head, token), token_in_list_nonzero(rest, token))

# Whether `token` occurs in `tokens`. Token 0n means no token and never occurs.
def token_in_list(+tokens: +List<Nat>, +token: Nat) -> Bool:
  select_bool(u => False{}, u => token_in_list_nonzero(tokens, token), Nat.is_eq(token, 0n))

# How many times `token` occurs in `tokens`.
def token_count(+tokens: +List<Nat>, +token: Nat) -> Nat:
  match tokens:
    case Nil{}:
      0n
    case (+head) <> (+rest):
      add_one_if(Nat.is_eq(head, token), token_count(rest, token))

# Whether every token in `tokens` occurs at most once. Token 0n means no token.
def tokens_distinct(+tokens: +List<Nat>) -> Bool:
  match tokens:
    case Nil{}:
      True{}
    case (+head) <> (+rest):
      Bool.and(Bool.not(token_in_list(rest, head)), tokens_distinct(rest))

# Whether every element of `rest` is strictly above `previous` and the rest is ascending.
def tokens_ordered_from(+rest: +List<Nat>, +previous: Nat) -> Bool:
  match rest:
    case Nil{}:
      True{}
    case (+next) <> (+tail):
      Bool.and(Nat.is_lt(previous, next), tokens_ordered_from(tail, next))

# Whether `tokens` is strictly ascending: every token is below the next.
def tokens_ordered(+tokens: +List<Nat>) -> Bool:
  match tokens:
    case Nil{}:
      True{}
    case (+first) <> (+rest):
      tokens_ordered_from(rest, first)

# Whether no token occurs in both `left` and `right`.
def tokens_disjoint(+left: +List<Nat>, +right: +List<Nat>) -> Bool:
  match left:
    case Nil{}:
      True{}
    case (+head) <> (+rest):
      Bool.and(Bool.not(token_in_list(right, head)), tokens_disjoint(rest, right))

# ---------- Binding-pattern synthetic names ----------

# One parameter of a function-like declaration. `BindingParameter` means the
# parameter name is a binding pattern; `NamedParameter` carries the host token of the
# parameter's trimmed name text.
# EXTERNAL_INPUT
type Parameter is Data:
  BindingParameter{}
  NamedParameter{token: Nat}

# The rename request: parameters in source order, and the ordered candidate name
# tokens. Candidate index 0 is the token of 'input' (counter 2), index 1 is the token
# of 'input3' (counter 3), index 2 is the token of 'input4' (counter 4), and so on;
# list order is the candidate scan order.
# EXTERNAL_INPUT
type RenameRequest is Data:
  RenameRequest{parameters: +List<Parameter>, candidates: +List<Nat>}

# 0 for BindingParameter, 1 for NamedParameter.
def parameter_tag(+parameter: Parameter) -> Nat:
  match parameter:
    case BindingParameter{}:
      0n
    case NamedParameter{_}:
      1n

# Collect the tokens of every NamedParameter in parameter order.
def named_tokens_from(+parameters: +List<Parameter>) -> +List<Nat>:
  match parameters:
    case Nil{}:
      Nil{}
    case BindingParameter{} <> (+rest):
      named_tokens_from(rest)
    case NamedParameter{+token} <> (+rest):
      token <> named_tokens_from(rest)

# The tokens of every NamedParameter of the request, in parameter order.
def named_tokens(+request: RenameRequest) -> +List<Nat>:
  match request:
    case RenameRequest{+parameters, _}:
      named_tokens_from(parameters)

# Count BindingParameter entries in parameter order.
def binding_count_from(+parameters: +List<Parameter>) -> Nat:
  match parameters:
    case Nil{}:
      0n
    case BindingParameter{} <> (+rest):
      Nat.add(1n, binding_count_from(rest))
    case NamedParameter{_} <> (+rest):
      binding_count_from(rest)

# How many BindingParameter entries the request has.
def binding_param_count(+request: RenameRequest) -> Nat:
  match request:
    case RenameRequest{+parameters, _}:
      binding_count_from(parameters)

# How many candidate tokens the request holds.
def candidate_count(+request: RenameRequest) -> Nat:
  match request:
    case RenameRequest{_, +candidates}:
      tokens_length(candidates)

# The token at a 0-based list index, or 0n when past the end.
def nat_at_list(+tokens: +List<Nat>, +index: Nat) -> Nat:
  match tokens index:
    case Nil{} _:
      0n
    case (+head) <> (+rest) 0n:
      head
    case (_) <> (+rest) 1n+p:
      nat_at_list(rest, p)

# The candidate token at the 0-based candidate index, or 0n when past the end.
def candidate_at(+request: RenameRequest, +index: Nat) -> Nat:
  match request:
    case RenameRequest{_, +candidates}:
      nat_at_list(candidates, index)

# Step a candidate scan by one blocked head.
def first_free_step(head_blocked: Bool, +next: Nat) -> Nat:
  match head_blocked:
    case True{}:
      Nat.add(1n, next)
    case False{}:
      0n

# Scan candidates: count how many leading candidates are blocked, stopping one short
# of the first free candidate.
def first_free_scan(
  +candidates: +List<Nat>,
  +blocked: +List<Nat>,
) -> Nat:
  match candidates:
    case Nil{}:
      0n
    case (+token) <> (+rest):
      +next = first_free_scan(rest, blocked)
      first_free_step(token_in_list(blocked, token), next)

# The first candidate index whose token is not in `blocked`, or the candidate count
# when every candidate is blocked.
def first_free_index(+blocked: +List<Nat>, +candidates: +List<Nat>, +index: Nat) -> Nat:
  match candidates:
    case Nil{}:
      index
    case (+token) <> (+rest):
      Nat.add(index, first_free_scan(candidates, blocked))

# The token of the first candidate not in `blocked`, or 0n when none is free.
def first_free_token(+candidates: +List<Nat>, +blocked: +List<Nat>) -> Nat:
  idx = first_free_index(blocked, candidates, 0n)
  nat_at_list(candidates, idx)

# Assign one synthetic token to each binding parameter in order; `blocked` starts with
# the named-parameter tokens and grows by each chosen token.
def binding_assignments(
  +candidates: +List<Nat>,
  +parameters: +List<Parameter>,
  +blocked: +List<Nat>,
) -> +List<Nat>:
  match parameters:
    case Nil{}:
      Nil{}
    case NamedParameter{_} <> (+rest):
      binding_assignments(candidates, rest, blocked)
    case BindingParameter{} <> (+rest):
      +chosen = first_free_token(candidates, blocked)
      chosen <> binding_assignments(candidates, rest, append_token_end(blocked, chosen))

# One token per binding-pattern parameter, in parameter order: the token of the first
# free candidate, or 0n when no candidate is free. A candidate is blocked when its
# token is a named parameter token or the chosen token of an earlier binding index;
# candidates are tried from index 0 upward.
def binding_rename_tokens(+request: RenameRequest) -> +List<Nat>:
  match request:
    case RenameRequest{+parameters, +candidates}:
      +named = named_tokens_from(parameters)
      binding_assignments(candidates, parameters, named)

# How many tokens `binding_rename_tokens` returns (the binding-parameter count).
def binding_rename_count(+request: RenameRequest) -> Nat:
  binding_param_count(request)

# The chosen token at the 0-based binding index, or 0n when past the end.
def binding_rename_at(+request: RenameRequest, +index: Nat) -> Nat:
  nat_at_list(binding_rename_tokens(request), index)

# Keep the first `count` entries of `tokens`.
def take_tokens(+count: Nat, +tokens: +List<Nat>) -> +List<Nat>:
  match count:
    case 0n:
      Nil{}
    case 1n+p:
      match tokens:
        case Nil{}:
          Nil{}
        case (+head) <> (+rest):
          head <> take_tokens(p, rest)

# The tokens produced for binding indices below `index`, or all binding tokens when
# `index` exceeds the binding count.
def chosen_before(+request: RenameRequest, +index: Nat) -> +List<Nat>:
  match request:
    case RenameRequest{+parameters, +candidates}:
      +named = named_tokens_from(parameters)
      take_tokens(index, binding_assignments(candidates, parameters, named))

# The blocked tokens before binding index `index`: every named parameter token in
# parameter order, followed by the chosen token of every binding index below
# `index` in binding order.
def blocked_tokens_before(+request: RenameRequest, +index: Nat) -> +List<Nat>:
  match request:
    case RenameRequest{+parameters, _}:
      concat_tokens(named_tokens_from(parameters), chosen_before(request, index))

# The candidate tokens of the request.
def candidates_of(+request: RenameRequest) -> +List<Nat>:
  match request:
    case RenameRequest{_, +candidates}:
      candidates

# Whether candidate index `candidate_index` is in range and its token is not in
# `blocked_tokens_before(request, binding_index)`.
def candidate_is_free(+request: RenameRequest, +binding_index: Nat, +candidate_index: Nat) -> Bool:
  select_bool(
    u => Bool.not(
      token_in_list(
        blocked_tokens_before(request, binding_index),
        candidate_at(request, candidate_index),
      ),
    ),
    u => False{},
    Nat.is_lt(candidate_index, candidate_count(request)),
  )

# The smallest candidate index that is free for `binding_index`, or
# `candidate_count(request)` when no candidate is free.
def first_free_candidate_index(+request: RenameRequest, +binding_index: Nat) -> Nat:
  +blocked = blocked_tokens_before(request, binding_index)
  first_free_index(blocked, candidates_of(request), 0n)

# Whether every candidate index below `count` is blocked or out of range.
def candidates_below_blocked(
  +count: Nat,
  +blocked: +List<Nat>,
  +candidates: +List<Nat>,
) -> Bool:
  match count:
    case 0n:
      True{}
    case 1n+p:
      match candidates:
        case Nil{}:
          True{}
        case (+token) <> (+rest):
          select_bool(
            u => candidates_below_blocked(p, blocked, rest),
            u => False{},
            token_in_list(blocked, token),
          )

# Whether every candidate index below `candidate_index` is not free for
# `binding_index`.
def earlier_candidates_blocked(+request: RenameRequest, +binding_index: Nat, +candidate_index: Nat) -> Bool:
  +blocked = blocked_tokens_before(request, binding_index)
  candidates_below_blocked(candidate_index, blocked, candidates_of(request))

# Whether every binding index has a free candidate.
def all_bindings_available(+request: RenameRequest, +remaining: Nat, +index: Nat) -> Bool:
  match remaining:
    case 0n:
      True{}
    case 1n+p:
      Bool.and(
        Nat.is_lt(first_free_candidate_index(request, index), candidate_count(request)),
        all_bindings_available(request, p, Nat.add(1n, index)),
      )

# Whether every binding index of the request has a free candidate.
def renames_available(+request: RenameRequest) -> Bool:
  all_bindings_available(request, binding_param_count(request), 0n)

# ---------- Ordered pieces, gap append and piece append ----------

# One raw piece as the append rules see it. `PlainText` is a plain text piece;
# `AccessDotText` is a text piece marked as an access dot; `Other` is any non-text
# non-child piece (ref, namespace export, import type, brace) kept by host handle
# `id`; `Child` is a child declaration piece kept by host handle `id` with its
# `separator` tokens. Host handles are positive and unique across all Other and Child
# pieces of one call.
# EXTERNAL_INPUT
type Piece is Data:
  PlainText{tokens: +List<Nat>}
  AccessDotText{tokens: +List<Nat>}
  Other{id: Nat}
  Child{id: Nat, separator: +List<Nat>}

# 0 for PlainText, 1 for AccessDotText, 2 for Other, 3 for Child.
def piece_tag(+piece: Piece) -> Nat:
  match piece:
    case PlainText{_}:
      0n
    case AccessDotText{_}:
      1n
    case Other{_}:
      2n
    case Child{_, _}:
      3n

# The host handle of an Other or Child piece; 0n for a text piece.
def piece_id(+piece: Piece) -> Nat:
  match piece:
    case PlainText{_}:
      0n
    case AccessDotText{_}:
      0n
    case Other{+id}:
      id
    case Child{+id, _}:
      id

# Whether `piece` is a PlainText piece.
def piece_plain_text(+piece: Piece) -> Bool:
  match piece:
    case PlainText{_}:
      True{}
    case AccessDotText{_}:
      False{}
    case Other{_}:
      False{}
    case Child{_, _}:
      False{}

# Whether `piece` is an AccessDotText piece.
def piece_access_dot(+piece: Piece) -> Bool:
  match piece:
    case PlainText{_}:
      False{}
    case AccessDotText{_}:
      True{}
    case Other{_}:
      False{}
    case Child{_, _}:
      False{}

# Whether `piece` is a Child piece.
def piece_is_child(+piece: Piece) -> Bool:
  match piece:
    case PlainText{_}:
      False{}
    case AccessDotText{_}:
      False{}
    case Other{_}:
      False{}
    case Child{_, _}:
      True{}

# The text tokens of a piece: its tokens for PlainText and AccessDotText, its
# separator tokens for Child, and the empty list for Other.
def piece_text_tokens(+piece: Piece) -> +List<Nat>:
  match piece:
    case PlainText{+tokens}:
      tokens
    case AccessDotText{+tokens}:
      tokens
    case Other{_}:
      Nil{}
    case Child{_, +separator}:
      separator

# How many pieces `pieces` holds.
def pieces_count(+pieces: +List<Piece>) -> Nat:
  match pieces:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, pieces_count(rest))

# All text tokens of `pieces` in piece order, concatenating each piece's
# `piece_text_tokens`.
def pieces_text_tokens(+pieces: +List<Piece>) -> +List<Nat>:
  match pieces:
    case Nil{}:
      Nil{}
    case (+piece) <> (+rest):
      concat_tokens(piece_text_tokens(piece), pieces_text_tokens(rest))

# The barrier tags contributed by one piece: none for PlainText, its tag otherwise.
def piece_barrier_tags(+piece: Piece) -> +List<Nat>:
  match piece:
    case PlainText{_}:
      Nil{}
    case AccessDotText{_}:
      1n <> Nil{}
    case Other{_}:
      2n <> Nil{}
    case Child{_, _}:
      3n <> Nil{}

# The tags of every non-PlainText piece of `pieces`, in piece order.
def pieces_barrier_tags(+pieces: +List<Piece>) -> +List<Nat>:
  match pieces:
    case Nil{}:
      Nil{}
    case (+piece) <> (+rest):
      concat_tokens(piece_barrier_tags(piece), pieces_barrier_tags(rest))

# The barrier id contributed by one piece: none for PlainText, its host handle
# otherwise (0n for an AccessDotText piece).
def piece_barrier_ids(+piece: Piece) -> +List<Nat>:
  match piece:
    case PlainText{_}:
      Nil{}
    case AccessDotText{_}:
      0n <> Nil{}
    case Other{+id}:
      id <> Nil{}
    case Child{+id, _}:
      id <> Nil{}

# The host handles of every non-PlainText piece of `pieces`, in piece order (0n for
# an AccessDotText piece).
def pieces_barrier_ids(+pieces: +List<Piece>) -> +List<Nat>:
  match pieces:
    case Nil{}:
      Nil{}
    case (+piece) <> (+rest):
      concat_tokens(piece_barrier_ids(piece), pieces_barrier_ids(rest))

# The tag of the first piece, or 4n when `pieces` is empty.
def pieces_first_tag(+pieces: +List<Piece>) -> Nat:
  match pieces:
    case Nil{}:
      4n
    case (+piece) <> _:
      piece_tag(piece)

# The text tokens of the first piece, or the empty list when `pieces` is empty.
def pieces_first_tokens(+pieces: +List<Piece>) -> +List<Nat>:
  match pieces:
    case Nil{}:
      Nil{}
    case (+piece) <> _:
      piece_text_tokens(piece)

# The tag of the last piece, or 4n when `pieces` is empty.
def pieces_last_tag(+pieces: +List<Piece>) -> Nat:
  match pieces:
    case Nil{}:
      4n
    case (+piece) <> (+rest):
      match rest:
        case Nil{}:
          piece_tag(piece)
        case (+next) <> (+more):
          pieces_last_tag(rest)

# The text tokens of the last piece, or the empty list when `pieces` is empty.
def pieces_last_tokens(+pieces: +List<Piece>) -> +List<Nat>:
  match pieces:
    case Nil{}:
      Nil{}
    case (+piece) <> (+rest):
      match rest:
        case Nil{}:
          piece_text_tokens(piece)
        case (+next) <> (+more):
          pieces_last_tokens(rest)

# Finish a non-empty gap at the last piece: extend a Child separator or append a
# new PlainText piece.
def append_gap_last(+last: Piece, +gap: +List<Nat>) -> +List<Piece>:
  match last:
    case Child{+id, +separator}:
      Child{id, concat_tokens(separator, gap)} <> Nil{}
    case PlainText{+tokens}:
      PlainText{tokens} <> (PlainText{gap} <> Nil{})
    case AccessDotText{+tokens}:
      AccessDotText{tokens} <> (PlainText{gap} <> Nil{})
    case Other{+id}:
      Other{id} <> (PlainText{gap} <> Nil{})

# Append a non-empty gap at the end of `pieces`.
def append_gap_nonempty(+pieces: +List<Piece>, +gap: +List<Nat>) -> +List<Piece>:
  match pieces:
    case Nil{}:
      PlainText{gap} <> Nil{}
    case (+piece) <> (+rest):
      match rest:
        case Nil{}:
          append_gap_last(piece, gap)
        case (+next) <> (+more):
          piece <> append_gap_nonempty(rest, gap)

# Append `gap` tokens to `pieces`: when `gap` is empty, return `pieces` unchanged;
# when `pieces` is non-empty and its last piece is a Child, append the gap tokens to
# that child's separator; otherwise append a new PlainText piece holding the gap
# tokens at the end without coalescing it into a preceding text piece.
def append_gap(+pieces: +List<Piece>, +gap: +List<Nat>) -> +List<Piece>:
  match gap:
    case Nil{}:
      pieces
    case (+head) <> (+tail):
      append_gap_nonempty(pieces, head <> tail)

# Append one piece at the very end of `pieces` without coalescing.
def append_piece_end(+pieces: +List<Piece>, +piece: Piece) -> +List<Piece>:
  match pieces:
    case Nil{}:
      piece <> Nil{}
    case (+head) <> (+rest):
      head <> append_piece_end(rest, piece)

# Finish plain tokens at the last piece, coalescing into PlainText.
def append_plain_last(+last: Piece, +tokens: +List<Nat>) -> +List<Piece>:
  match last:
    case PlainText{+existing}:
      PlainText{concat_tokens(existing, tokens)} <> Nil{}
    case AccessDotText{+ts}:
      AccessDotText{ts} <> (PlainText{tokens} <> Nil{})
    case Other{+id}:
      Other{id} <> (PlainText{tokens} <> Nil{})
    case Child{+id, +separator}:
      Child{id, separator} <> (PlainText{tokens} <> Nil{})

# Append plain text tokens at the end, coalescing into a last PlainText piece.
def append_plain_end(+pieces: +List<Piece>, +tokens: +List<Nat>) -> +List<Piece>:
  match pieces:
    case Nil{}:
      PlainText{tokens} <> Nil{}
    case (+head) <> (+rest):
      match rest:
        case Nil{}:
          append_plain_last(head, tokens)
        case (+next) <> (+more):
          head <> append_plain_end(rest, tokens)

# Append one piece to `pieces`, coalescing adjacent plain text pieces.
def append_one_piece(+pieces: +List<Piece>, +piece: Piece) -> +List<Piece>:
  match piece:
    case PlainText{+tokens}:
      append_plain_end(pieces, tokens)
    case AccessDotText{+tokens}:
      append_piece_end(pieces, AccessDotText{tokens})
    case Other{+id}:
      append_piece_end(pieces, Other{id})
    case Child{+id, +separator}:
      append_piece_end(pieces, Child{id, separator})

# Append each piece of `next` in order, threading the accumulated list.
def append_pieces_loop(+next: +List<Piece>, +pieces: +List<Piece>) -> +List<Piece>:
  match next:
    case Nil{}:
      pieces
    case (+piece) <> (+rest):
      append_pieces_loop(rest, append_one_piece(pieces, piece))

# Append every piece of `next` in order to `pieces`. A PlainText piece is coalesced
# into the current last piece only when that last piece is also PlainText, replacing
# the last piece with the concatenation of the two token lists in order; every other
# piece (including AccessDotText) is appended as a new piece.
def append_pieces(+pieces: +List<Piece>, +next: +List<Piece>) -> +List<Piece>:
  append_pieces_loop(next, pieces)

# ---------- Child walk plan and piece assembly ----------

# One child event of a node's flatten walk, in AST child order. `SkipJSDoc` is a
# JSDoc child with its end offset. `PlaceChild` is a non-JSDoc child with its start
# and end offsets, whether its flattened result omits the gap after it, and the host
# handle of the anonymous name reference piece appended after the child (0n when
# none).
# EXTERNAL_INPUT
type CutEvent is Data:
  SkipJSDoc{end: Nat}
  PlaceChild{start: Nat, end: Nat, skip_gap_after: Bool, anonymous_piece: Nat}

# One action of a cut plan. `ChildGap` is a gap range [start, end) emitted before a
# placed child (the host slices the range and strips a doc comment from it).
# `PlaceChildAction` names the placed event by its 0-based event index and carries
# its anonymous-piece handle (0n when none). `TrailingGap` is a raw gap range
# [start, end) emitted after the last child.
# EXTERNAL_INPUT
type CutAction is Data:
  ChildGap{start: Nat, end: Nat}
  PlaceChildAction{event_index: Nat, anonymous_piece: Nat}
  TrailingGap{start: Nat, end: Nat}

# The result of walking a node's children: the ordered actions, the node result's
# skip-gap-after flag, and the final cursor and omit-next-gap state.
# EXTERNAL_INPUT
type CutPlan is Data:
  CutPlan{actions: +List<CutAction>, skip_gap_after: Bool, final_cursor: Nat, final_omit: Bool}

# One item fed to piece assembly, in plan action order. `GapItem` appends its gap
# tokens; `PiecesItem` appends its pieces; `AnonymousItem` appends a PlainText piece
# whose token list is exactly [space_token] followed by an Other piece holding
# `piece_id`, without coalescing (host uses this for the anonymous-name space and
# reference).
# EXTERNAL_INPUT
type CutItem is Data:
  GapItem{tokens: +List<Nat>}
  PiecesItem{pieces: +List<Piece>}
  AnonymousItem{space_token: Nat, piece_id: Nat}

# 0 for SkipJSDoc, 1 for PlaceChild.
def event_tag(+event: CutEvent) -> Nat:
  match event:
    case SkipJSDoc{_}:
      0n
    case PlaceChild{_, _, _, _}:
      1n

# The start offset of a PlaceChild event; 0n for SkipJSDoc.
def event_start(+event: CutEvent) -> Nat:
  match event:
    case SkipJSDoc{_}:
      0n
    case PlaceChild{+start, _, _, _}:
      start

# The end offset of the event.
def event_end(+event: CutEvent) -> Nat:
  match event:
    case SkipJSDoc{+end}:
      end
    case PlaceChild{_, +end, _, _}:
      end

# Whether a PlaceChild event's flattened result omits the gap after it; false for
# SkipJSDoc.
def event_skip_gap_after(+event: CutEvent) -> Bool:
  match event:
    case SkipJSDoc{_}:
      False{}
    case PlaceChild{_, _, +skip, _}:
      skip

# The anonymous-piece handle of a PlaceChild event; 0n for SkipJSDoc.
def event_anonymous_piece(+event: CutEvent) -> Nat:
  match event:
    case SkipJSDoc{_}:
      0n
    case PlaceChild{_, _, _, +anonymous}:
      anonymous

# How many events `events` holds.
def events_count(+events: +List<CutEvent>) -> Nat:
  match events:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, events_count(rest))

# The event at 0-based index; SkipJSDoc{0n} when the index is past the end.
def event_at(+events: +List<CutEvent>, +index: Nat) -> CutEvent:
  match events index:
    case Nil{} _:
      SkipJSDoc{0n}
    case (+event) <> (+rest) 0n:
      event
    case (_) <> (+rest) 1n+p:
      event_at(rest, p)

# The cursor after a PlaceChild event is processed.
def cursor_after_place(+cursor: Nat, +start: Nat, +end: Nat) -> Nat:
  select_nat(
    u => cursor,
    u => cutting_nat_max(cursor, end),
    Nat.is_lt(start, cursor),
  )

# The omit-next-gap flag after a PlaceChild event is processed.
def omit_after_place(+omit: Bool, +skip: Bool, +cursor: Nat, +start: Nat) -> Bool:
  select_bool(
    u => omit,
    u => skip,
    Nat.is_lt(start, cursor),
  )

# The cursor after one event is processed, starting from `cursor`.
def cursor_after_event(+cursor: Nat, +event: CutEvent) -> Nat:
  match event:
    case SkipJSDoc{+end}:
      cutting_nat_max(cursor, end)
    case PlaceChild{+start, +end, _, _}:
      cursor_after_place(cursor, start, end)

# The omit-next-gap flag after one event is processed, starting from `cursor` and
# `omit`.
def omit_after_event(+cursor: Nat, +omit: Bool, +event: CutEvent) -> Bool:
  match event:
    case SkipJSDoc{_}:
      True{}
    case PlaceChild{+start, _, +skip, _}:
      omit_after_place(omit, skip, cursor, start)

# Process `remaining` events from the front of `events`, returning the cursor after
# them.
def cursor_before_loop(+remaining: Nat, +cursor: Nat, +events: +List<CutEvent>) -> Nat:
  match remaining:
    case 0n:
      cursor
    case 1n+p:
      match events:
        case Nil{}:
          cursor
        case (+event) <> (+rest):
          cursor_before_loop(p, cursor_after_event(cursor, event), rest)

# Process `remaining` events from the front of `events`, returning the omit-next-gap
# flag after them.
def omit_before_loop(
  +remaining: Nat,
  +cursor: Nat,
  +omit: Bool,
  +events: +List<CutEvent>,
) -> Bool:
  match remaining:
    case 0n:
      omit
    case 1n+p:
      match events:
        case Nil{}:
          omit
        case (+event) <> (+rest):
          omit_before_loop(
            p,
            cursor_after_event(cursor, event),
            omit_after_event(cursor, omit, event),
            rest,
          )

# The cursor before processing event `index`, starting at `node_start`. SkipJSDoc
# sets cursor to max(cursor, event end); an accepted PlaceChild sets cursor to
# max(cursor, event end); a PlaceChild with start below cursor is ignored. An index
# at or past the end of the event list returns the final cursor after all events.
def cursor_before_event(+node_start: Nat, +events: +List<CutEvent>, +index: Nat) -> Nat:
  cursor_before_loop(index, node_start, events)

# The omit-next-gap flag before processing event `index`, initially false.
# SkipJSDoc sets it true; an accepted PlaceChild sets it to the event's
# skip_gap_after flag; an ignored PlaceChild leaves it unchanged. An index at or
# past the end of the event list returns the final omit-next-gap flag.
def omit_before_event(+node_start: Nat, +events: +List<CutEvent>, +index: Nat) -> Bool:
  omit_before_loop(index, node_start, False{}, events)

# Whether an event at `index` is a PlaceChild event whose start is at or above the
# cursor before it.
def child_placed_event(
  +node_start: Nat,
  +events: +List<CutEvent>,
  +index: Nat,
  +event: CutEvent,
) -> Bool:
  match event:
    case SkipJSDoc{_}:
      False{}
    case PlaceChild{+start, _, _, _}:
      select_bool(
        u => False{},
        u => True{},
        Nat.is_lt(start, cursor_before_event(node_start, events, index)),
      )

# Whether event `index` is a PlaceChild event whose start is at or above the cursor
# before it (so the child is placed).
def child_placed_at(+node_start: Nat, +events: +List<CutEvent>, +index: Nat) -> Bool:
  child_placed_event(node_start, events, index, event_at(events, index))

# Whether an event at `index` is a placed child that emits a ChildGap.
def child_gap_event(
  +node_start: Nat,
  +events: +List<CutEvent>,
  +index: Nat,
  +event: CutEvent,
) -> Bool:
  match event:
    case SkipJSDoc{_}:
      False{}
    case PlaceChild{+start, _, _, _}:
      Bool.and(
        Bool.not(omit_before_event(node_start, events, index)),
        Nat.is_lt(cursor_before_event(node_start, events, index), start),
      )

# Whether event `index` is a placed child that emits a ChildGap: omit-next-gap is
# false and the event start is above the cursor before it.
def child_gap_at(+node_start: Nat, +events: +List<CutEvent>, +index: Nat) -> Bool:
  child_gap_event(node_start, events, index, event_at(events, index))

# The suffix actions after a child placement and the final cursor and omit state.
type WalkResult is Data:
  WalkResult{actions: +List<CutAction>, cursor: Nat, omit: Bool}

# Choose between two deferred walk results from a computed boolean.
def select_walk(t: Unit -> WalkResult, f: Unit -> WalkResult, which: Bool) -> WalkResult:
  match which:
    case True{}:
      t(Unit{})
    case False{}:
      f(Unit{})

# Finish a walk at the end of the event list, optionally emitting a trailing gap.
def finish_walk(+cursor: Nat, +omit: Bool, +node_end: Nat, trailing: Bool) -> WalkResult:
  match trailing:
    case True{}:
      WalkResult{TrailingGap{cursor, node_end} <> Nil{}, cursor, omit}
    case False{}:
      WalkResult{Nil{}, cursor, omit}

# Prepend a placed child's optional gap and child action to the suffix walk result.
def prepend_walk(
  +cursor: Nat,
  +start: Nat,
  +index: Nat,
  +anonymous: Nat,
  +tail: WalkResult,
  has_gap: Bool,
) -> WalkResult:
  match tail:
    case WalkResult{+tail_actions, +final_cursor, +final_omit}:
      match has_gap:
        case True{}:
          WalkResult{
            ChildGap{cursor, start} <> (PlaceChildAction{index, anonymous} <> tail_actions),
            final_cursor,
            final_omit,
          }
        case False{}:
          WalkResult{PlaceChildAction{index, anonymous} <> tail_actions, final_cursor, final_omit}

# Walk events from the front, carrying index, cursor and omit-next-gap.
def cut_walk(
  +events: +List<CutEvent>,
  +index: Nat,
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
) -> WalkResult:
  match events:
    case Nil{}:
      finish_walk(
        cursor,
        omit,
        node_end,
        Bool.and(Bool.not(omit), Nat.is_lt(cursor, node_end)),
      )
    case (+event) <> (+rest):
      match event:
        case SkipJSDoc{+end}:
          cut_walk(rest, Nat.add(1n, index), cutting_nat_max(cursor, end), True{}, node_end)
        case PlaceChild{+start, +end, +skip, +anonymous}:
          select_walk(
            u => cut_walk(rest, Nat.add(1n, index), cursor, omit, node_end),
            u => prepend_walk(
              cursor,
              start,
              index,
              anonymous,
              cut_walk(
                rest,
                Nat.add(1n, index),
                cursor_after_place(cursor, start, end),
                omit_after_place(omit, skip, cursor, start),
                node_end,
              ),
              Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
            ),
            Nat.is_lt(start, cursor),
          )

# Build a plan from a finished walk.
def plan_from_walk(+walk: WalkResult, +node_end: Nat) -> CutPlan:
  match walk:
    case WalkResult{+actions, +cursor, +omit}:
      CutPlan{actions, Bool.and(omit, Nat.is_eq(cursor, node_end)), cursor, omit}

# Walk the node's children with cursor starting at `node_start` and omit-next-gap
# starting false, emitting ordered actions: for each event in order, SkipJSDoc sets
# omit-next-gap true and advances the cursor to max(cursor, event end); a PlaceChild
# with start below cursor is ignored; otherwise, when omit-next-gap is false and
# start > cursor emit ChildGap{cursor, start}, reset omit-next-gap false, emit
# PlaceChildAction{event index, anonymous piece}, set omit-next-gap to the event's
# skip_gap_after and advance cursor to max(cursor, event end). After the last event,
# when omit-next-gap is false and `node_end` > cursor emit TrailingGap{cursor,
# node_end}. Return those actions, plus skip_gap_after = final omit-next-gap and
# final cursor == node_end, the final cursor after the last event (not advanced by
# the trailing gap), and the final omit-next-gap state.
def cut_plan(+node_start: Nat, +node_end: Nat, +events: +List<CutEvent>) -> CutPlan:
  plan_from_walk(cut_walk(events, 0n, node_start, False{}, node_end), node_end)

# 0 for ChildGap, 1 for PlaceChildAction, 2 for TrailingGap.
def action_tag(+action: CutAction) -> Nat:
  match action:
    case ChildGap{_, _}:
      0n
    case PlaceChildAction{_, _}:
      1n
    case TrailingGap{_, _}:
      2n

# The start offset of a ChildGap or TrailingGap; 0n for PlaceChildAction.
def action_start(+action: CutAction) -> Nat:
  match action:
    case ChildGap{+start, _}:
      start
    case PlaceChildAction{_, _}:
      0n
    case TrailingGap{+start, _}:
      start

# The end offset of a ChildGap or TrailingGap; 0n for PlaceChildAction.
def action_end(+action: CutAction) -> Nat:
  match action:
    case ChildGap{_, +end}:
      end
    case PlaceChildAction{_, _}:
      0n
    case TrailingGap{_, +end}:
      end

# The event index of a PlaceChildAction; 0n for other actions.
def action_event_index(+action: CutAction) -> Nat:
  match action:
    case ChildGap{_, _}:
      0n
    case PlaceChildAction{+event_index, _}:
      event_index
    case TrailingGap{_, _}:
      0n

# The anonymous-piece handle of a PlaceChildAction; 0n for other actions.
def action_anonymous_piece(+action: CutAction) -> Nat:
  match action:
    case ChildGap{_, _}:
      0n
    case PlaceChildAction{_, +anonymous}:
      anonymous
    case TrailingGap{_, _}:
      0n

# How many actions `actions` holds.
def actions_count(+actions: +List<CutAction>) -> Nat:
  match actions:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, actions_count(rest))

# How many actions the plan holds.
def plan_actions_count(+plan: CutPlan) -> Nat:
  match plan:
    case CutPlan{+actions, _, _, _}:
      actions_count(actions)

# The action at a 0-based index, or TrailingGap{0n, 0n} when past the end.
def action_at_list(+actions: +List<CutAction>, +index: Nat) -> CutAction:
  match actions index:
    case Nil{} _:
      TrailingGap{0n, 0n}
    case (+action) <> (+rest) 0n:
      action
    case (_) <> (+rest) 1n+p:
      action_at_list(rest, p)

# The action at 0-based index; TrailingGap{0n, 0n} when past the end.
def plan_action_at(+plan: CutPlan, +index: Nat) -> CutAction:
  match plan:
    case CutPlan{+actions, _, _, _}:
      action_at_list(actions, index)

# The placed event indices of an action list, in action order.
def placed_events_of(+actions: +List<CutAction>) -> +List<Nat>:
  match actions:
    case Nil{}:
      Nil{}
    case PlaceChildAction{+event_index, _} <> (+rest):
      event_index <> placed_events_of(rest)
    case (_) <> (+rest):
      placed_events_of(rest)

# The event indices of PlaceChildAction entries, in plan order.
def plan_placed_events(+plan: CutPlan) -> +List<Nat>:
  match plan:
    case CutPlan{+actions, _, _, _}:
      placed_events_of(actions)

# Whether `value` occurs in `items`, counting every value including 0n.
def nat_in_list(+items: +List<Nat>, +value: Nat) -> Bool:
  match items:
    case Nil{}:
      False{}
    case (+head) <> (+rest):
      Bool.or(Nat.is_eq(head, value), nat_in_list(rest, value))

# Whether the plan has a PlaceChildAction for event index `event_index`.
def plan_has_placed_event(+plan: CutPlan, +event_index: Nat) -> Bool:
  nat_in_list(plan_placed_events(plan), event_index)

# Find the action index of a PlaceChildAction for `event_index`.
def placed_position_loop(
  +actions: +List<CutAction>,
  +index: Nat,
  +event_index: Nat,
) -> Nat:
  match actions:
    case Nil{}:
      index
    case PlaceChildAction{+event, _} <> (+rest):
      select_nat(
        u => index,
        u => placed_position_loop(rest, Nat.add(1n, index), event_index),
        Nat.is_eq(event, event_index),
      )
    case (_) <> (+rest):
      placed_position_loop(rest, Nat.add(1n, index), event_index)

# The plan action index of the PlaceChildAction for `event_index`, or the plan's
# action count when absent.
def plan_placed_position(+plan: CutPlan, +event_index: Nat) -> Nat:
  match plan:
    case CutPlan{+actions, _, _, _}:
      placed_position_loop(actions, 0n, event_index)

# Count ChildGap actions.
def count_child_gaps(+actions: +List<CutAction>) -> Nat:
  match actions:
    case Nil{}:
      0n
    case ChildGap{_, _} <> (+rest):
      Nat.add(1n, count_child_gaps(rest))
    case (_) <> (+rest):
      count_child_gaps(rest)

# How many ChildGap actions the plan holds.
def plan_child_gap_count(+plan: CutPlan) -> Nat:
  match plan:
    case CutPlan{+actions, _, _, _}:
      count_child_gaps(actions)

# Count TrailingGap actions.
def count_trailing_gaps(+actions: +List<CutAction>) -> Nat:
  match actions:
    case Nil{}:
      0n
    case TrailingGap{_, _} <> (+rest):
      Nat.add(1n, count_trailing_gaps(rest))
    case (_) <> (+rest):
      count_trailing_gaps(rest)

# How many TrailingGap actions the plan holds.
def plan_trailing_gap_count(+plan: CutPlan) -> Nat:
  match plan:
    case CutPlan{+actions, _, _, _}:
      count_trailing_gaps(actions)

# The plan's skip-gap-after flag.
def plan_skip_gap_after(+plan: CutPlan) -> Bool:
  match plan:
    case CutPlan{_, +skip, _, _}:
      skip

# The plan's final cursor.
def plan_final_cursor(+plan: CutPlan) -> Nat:
  match plan:
    case CutPlan{_, _, +cursor, _}:
      cursor

# The plan's final omit-next-gap flag.
def plan_final_omit(+plan: CutPlan) -> Bool:
  match plan:
    case CutPlan{_, _, _, +omit}:
      omit

# Append items in order to `pieces`.
def assemble_cut_items_loop(
  +items: +List<CutItem>,
  +pieces: +List<Piece>,
) -> +List<Piece>:
  match items:
    case Nil{}:
      pieces
    case GapItem{+tokens} <> (+rest):
      assemble_cut_items_loop(rest, append_gap(pieces, tokens))
    case PiecesItem{+next} <> (+rest):
      assemble_cut_items_loop(rest, append_pieces(pieces, next))
    case AnonymousItem{+space_token, +piece_id} <> (+rest):
      +with_space = append_piece_end(pieces, PlainText{space_token <> Nil{}})
      +with_other = append_piece_end(with_space, Other{piece_id})
      assemble_cut_items_loop(rest, with_other)

# Append the items in order to an initially empty piece list: GapItem appends its
# tokens through `append_gap`; PiecesItem appends its pieces through
# `append_pieces`; AnonymousItem appends a PlainText piece whose token list is
# exactly [space_token] and then an Other piece holding `piece_id`, without
# coalescing.
def assemble_cut_items(+items: +List<CutItem>) -> +List<Piece>:
  assemble_cut_items_loop(items, Nil{})

# 0 for GapItem, 1 for PiecesItem, 2 for AnonymousItem.
def item_tag(+item: CutItem) -> Nat:
  match item:
    case GapItem{_}:
      0n
    case PiecesItem{_}:
      1n
    case AnonymousItem{_, _}:
      2n

# The text tokens an item contributes: its gap tokens for GapItem, the flattened
# piece tokens for PiecesItem, and the single space token for AnonymousItem.
def item_text_tokens(+item: CutItem) -> +List<Nat>:
  match item:
    case GapItem{+tokens}:
      tokens
    case PiecesItem{+pieces}:
      pieces_text_tokens(pieces)
    case AnonymousItem{+space_token, _}:
      space_token <> Nil{}

# The barrier tags an item contributes: none for GapItem, the pieces' barrier tags
# for PiecesItem, and 2n (Other) for AnonymousItem.
def item_barrier_tags(+item: CutItem) -> +List<Nat>:
  match item:
    case GapItem{_}:
      Nil{}
    case PiecesItem{+pieces}:
      pieces_barrier_tags(pieces)
    case AnonymousItem{_, _}:
      2n <> Nil{}

# The barrier ids an item contributes: none for GapItem, the pieces' barrier ids
# for PiecesItem, and the piece_id for AnonymousItem.
def item_barrier_ids(+item: CutItem) -> +List<Nat>:
  match item:
    case GapItem{_}:
      Nil{}
    case PiecesItem{+pieces}:
      pieces_barrier_ids(pieces)
    case AnonymousItem{_, +piece_id}:
      piece_id <> Nil{}

# The concatenation of every item's text tokens, in item order.
def items_text_tokens(+items: +List<CutItem>) -> +List<Nat>:
  match items:
    case Nil{}:
      Nil{}
    case (+item) <> (+rest):
      concat_tokens(item_text_tokens(item), items_text_tokens(rest))

# The concatenation of every item's barrier tags, in item order.
def items_barrier_tags(+items: +List<CutItem>) -> +List<Nat>:
  match items:
    case Nil{}:
      Nil{}
    case (+item) <> (+rest):
      concat_tokens(item_barrier_tags(item), items_barrier_tags(rest))

# The concatenation of every item's barrier ids, in item order.
def items_barrier_ids(+items: +List<CutItem>) -> +List<Nat>:
  match items:
    case Nil{}:
      Nil{}
    case (+item) <> (+rest):
      concat_tokens(item_barrier_ids(item), items_barrier_ids(rest))
