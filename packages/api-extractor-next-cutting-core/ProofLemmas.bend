import Base
import ./Core.bend as Core

# Proof helpers for the cutting core laws.

def with_bool(
  P: Type,
  b: Bool,
  f: ({b == True{} : Bool}) -> P,
  g: ({b == False{} : Bool}) -> P,
) -> P:
  match b:
    case True{}:
      f({==})
    case False{}:
      g({==})

def FalseType(b: Bool) -> Type:
  match b:
    case True{}:
      Empty
    case False{}:
      Unit

def no_false_true(e: {False{} == True{} : Bool}) -> Empty:
  %e : FalseType(_)
  Unit{}

def no_true_false(e: {True{} == False{} : Bool}) -> Empty:
  no_false_true(Equal.sym(Bool, True{}, False{}, e))

# The one-element list of a Nat token.
def single_token(+x: Nat) -> +List<Nat>:
  ([x] : +List<Nat>)

# Bool.and of two true booleans is true.
def bool_and_true_intro(
  a: Bool,
  b: Bool,
  ha: {a == True{} : Bool},
  hb: {b == True{} : Bool},
) -> {Bool.and(a, b) == True{} : Bool}:
  match a:
    case True{}:
      hb
    case False{}:
      Empty.absurd({Bool.and(False{}, b) == True{} : Bool}, no_false_true(ha))

# Eliminate a true conjunction on the left.
def bool_and_true_elim_left(
  a: Bool,
  b: Bool,
  +h: {Bool.and(a, b) == True{} : Bool},
) -> {a == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      h

# Eliminate a true conjunction on the right.
def bool_and_true_elim_right(
  a: Bool,
  b: Bool,
  +h: {Bool.and(a, b) == True{} : Bool},
) -> {b == True{} : Bool}:
  match a:
    case True{}:
      h
    case False{}:
      Empty.absurd({b == True{} : Bool}, no_false_true(h))

# Bool.or of a true left operand is true.
def bool_or_true_left(
  a: Bool,
  b: Bool,
  ha: {a == True{} : Bool},
) -> {Bool.or(a, b) == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Bool.or(False{}, b) == True{} : Bool}, no_false_true(ha))

# Bool.or with a false left operand and a true right operand is true.
def bool_or_true_right(
  a: Bool,
  b: Bool,
  ha: {a == False{} : Bool},
  hb: {b == True{} : Bool},
) -> {Bool.or(a, b) == True{} : Bool}:
  match a:
    case False{}:
      hb
    case True{}:
      Empty.absurd({Bool.or(True{}, b) == True{} : Bool}, no_true_false(ha))

# Bool.or is false only when both operands are false.
def bool_or_false_both(
  a: Bool,
  b: Bool,
  ha: {a == False{} : Bool},
  hb: {b == False{} : Bool},
) -> {Bool.or(a, b) == False{} : Bool}:
  match a:
    case False{}:
      hb
    case True{}:
      Empty.absurd({Bool.or(True{}, b) == False{} : Bool}, no_true_false(ha))

# If the left operand is false, a true Bool.or forces the right operand true.
def bool_or_true_elim_left_false(
  a: Bool,
  b: Bool,
  ha: {a == False{} : Bool},
  h: {Bool.or(a, b) == True{} : Bool},
) -> {b == True{} : Bool}:
  match a:
    case False{}:
      h
    case True{}:
      Empty.absurd({b == True{} : Bool}, no_true_false(ha))

# Negating a true Bool gives false.
def bool_not_true_false(
  b: Bool,
  h: {b == True{} : Bool},
) -> {Bool.not(b) == False{} : Bool}:
  Equal.cong(Bool, Bool, x => Bool.not(x), b, True{}, h)

# Negating a false Bool gives true.
def bool_not_false_true(
  b: Bool,
  h: {b == False{} : Bool},
) -> {Bool.not(b) == True{} : Bool}:
  Equal.cong(Bool, Bool, x => Bool.not(x), b, False{}, h)

# An implication is true when its conclusion is true.
def bool_implies_true(
  p: Bool,
  q: Bool,
  hq: {q == True{} : Bool},
) -> {Bool.or(Bool.not(p), q) == True{} : Bool}:
  match p:
    case False{}:
      {==}
    case True{}:
      hq

# Nat.is_eq of a Nat with itself is true.
def nat_is_eq_refl(+n: Nat) -> {Nat.is_eq(n, n) == True{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      nat_is_eq_refl(p)

# Nat equality is symmetric.
def nat_is_eq_comm(+a: Nat, +b: Nat) -> {Nat.is_eq(a, b) == Nat.is_eq(b, a) : Bool}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      {==}
    case 1n+p 0n:
      {==}
    case 1n+p 1n+q:
      nat_is_eq_comm(p, q)

# A strict less-than excludes natural equality.
def nat_is_eq_false_of_lt(
  +a: Nat,
  +b: Nat,
  h: {Nat.is_lt(a, b) == True{} : Bool},
) -> {Nat.is_eq(a, b) == False{} : Bool}:
  match a b:
    case 0n 0n:
      Empty.absurd({Nat.is_eq(0n, 0n) == False{} : Bool}, no_false_true(h))
    case 0n 1n+q:
      {==}
    case 1n+p 0n:
      Empty.absurd({Nat.is_eq(1n+p, 0n) == False{} : Bool}, no_false_true(h))
    case 1n+p 1n+q:
      nat_is_eq_false_of_lt(p, q, h)

# A strict less-than excludes equality in the other order.
def nat_is_eq_false_of_lt_right(
  +a: Nat,
  +b: Nat,
  h: {Nat.is_lt(a, b) == True{} : Bool},
) -> {Nat.is_eq(b, a) == False{} : Bool}:
  +forward = nat_is_eq_false_of_lt(a, b, h)
  Equal.trans(
    Bool,
    Nat.is_eq(b, a),
    Nat.is_eq(a, b),
    False{},
    nat_is_eq_comm(b, a),
    forward,
  )

# n + 0 = n.
def nat_add_zero(+n: Nat) -> {Nat.add(n, 0n) == n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(p, 0n), p, nat_add_zero(p))

# (1 + p) + start = p + (1 + start).
def nat_add_succ_shift(
  +p: Nat,
  +start: Nat,
) -> {Nat.add(Nat.add(1n, p), start) == Nat.add(p, Nat.add(1n, start)) : Nat}:
  match p:
    case 0n:
      {==}
    case 1n+q:
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        Nat.add(Nat.add(1n, q), start),
        Nat.add(q, Nat.add(1n, start)),
        nat_add_succ_shift(q, start),
      )

# a + (1 + b) = 1 + (a + b).
def nat_add_succ_right(
  +a: Nat,
  +b: Nat,
) -> {Nat.add(a, Nat.add(1n, b)) == Nat.add(1n, Nat.add(a, b)) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        Nat.add(p, Nat.add(1n, b)),
        Nat.add(1n, Nat.add(p, b)),
        nat_add_succ_right(p, b),
      )

# n < 1 + n.
def nat_lt_succ(+n: Nat) -> {Nat.is_lt(n, Nat.add(1n, n)) == True{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      nat_lt_succ(p)

# a < b implies a < 1 + b.
def nat_lt_succ_right(
  +a: Nat,
  +b: Nat,
  h: {Nat.is_lt(a, b) == True{} : Bool},
) -> {Nat.is_lt(a, Nat.add(1n, b)) == True{} : Bool}:
  match a b:
    case 0n 0n:
      Empty.absurd(
        {Nat.is_lt(0n, Nat.add(1n, 0n)) == True{} : Bool},
        no_false_true(h),
      )
    case 0n 1n+q:
      {==}
    case 1n+p 0n:
      Empty.absurd(
        {Nat.is_lt(1n+p, Nat.add(1n, 0n)) == True{} : Bool},
        no_false_true(h),
      )
    case 1n+p 1n+q:
      nat_lt_succ_right(p, q, h)

# No Nat is below zero.
def nat_not_lt_zero(+n: Nat) -> {Nat.is_lt(n, 0n) == False{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      {==}

# A Nat below zero is impossible.
def nat_lt_zero_absurd(
  +n: Nat,
  h: {Nat.is_lt(n, 0n) == True{} : Bool},
) -> Empty:
  +f = nat_not_lt_zero(n)
  no_true_false(
    Equal.trans(
      Bool,
      True{},
      Nat.is_lt(n, 0n),
      False{},
      Equal.sym(Bool, Nat.is_lt(n, 0n), True{}, h),
      f,
    ),
  )

# ---------- Token-list concatenation ----------

# Concatenating the empty token list on the right is identity.
def concat_tokens_nil_right(+xs: +List<Nat>) -> {Core.concat_tokens(xs, Nil{}) == xs : +List<Nat>}:
  match xs:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => head <> tail,
        Core.concat_tokens(rest, Nil{}),
        rest,
        concat_tokens_nil_right(rest),
      )

# Token-list concatenation is associative.
def concat_tokens_assoc(
  +a: +List<Nat>,
  +b: +List<Nat>,
  +c: +List<Nat>,
) -> {Core.concat_tokens(Core.concat_tokens(a, b), c) == Core.concat_tokens(a, Core.concat_tokens(b, c)) : +List<Nat>}:
  match a:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => head <> tail,
        Core.concat_tokens(Core.concat_tokens(rest, b), c),
        Core.concat_tokens(rest, Core.concat_tokens(b, c)),
        concat_tokens_assoc(rest, b, c),
      )
# Appending one piece at the end conserves text tokens in order.
def append_piece_end_text(
  +pieces: +List<Core.Piece>,
  +piece: Core.Piece,
) -> {Core.pieces_text_tokens(Core.append_piece_end(pieces, piece)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    Core.piece_text_tokens(piece),
  ) : +List<Nat>}:
  match pieces:
    case Nil{}:
      concat_tokens_nil_right(Core.piece_text_tokens(piece))
    case (+head) <> (+rest):
      +ih = append_piece_end_text(rest, piece)
      +p = Core.piece_text_tokens(head)
      +r = Core.pieces_text_tokens(rest)
      +q = Core.piece_text_tokens(piece)
      +cong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(p, tail),
        Core.pieces_text_tokens(Core.append_piece_end(rest, piece)),
        Core.concat_tokens(r, q),
        ih,
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(p, Core.pieces_text_tokens(Core.append_piece_end(rest, piece))),
        Core.concat_tokens(p, Core.concat_tokens(r, q)),
        Core.concat_tokens(Core.concat_tokens(p, r), q),
        cong,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(p, r), q),
          Core.concat_tokens(p, Core.concat_tokens(r, q)),
          concat_tokens_assoc(p, r, q),
        ),
      )

# Appending one piece at the end conserves barrier tags in order.
def append_piece_end_barrier_tags(
  +pieces: +List<Core.Piece>,
  +piece: Core.Piece,
) -> {Core.pieces_barrier_tags(Core.append_piece_end(pieces, piece)) == Core.concat_tokens(
    Core.pieces_barrier_tags(pieces),
    Core.piece_barrier_tags(piece),
  ) : +List<Nat>}:
  match pieces:
    case Nil{}:
      concat_tokens_nil_right(Core.piece_barrier_tags(piece))
    case (+head) <> (+rest):
      +ih = append_piece_end_barrier_tags(rest, piece)
      +p = Core.piece_barrier_tags(head)
      +r = Core.pieces_barrier_tags(rest)
      +q = Core.piece_barrier_tags(piece)
      +cong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(p, tail),
        Core.pieces_barrier_tags(Core.append_piece_end(rest, piece)),
        Core.concat_tokens(r, q),
        ih,
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(p, Core.pieces_barrier_tags(Core.append_piece_end(rest, piece))),
        Core.concat_tokens(p, Core.concat_tokens(r, q)),
        Core.concat_tokens(Core.concat_tokens(p, r), q),
        cong,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(p, r), q),
          Core.concat_tokens(p, Core.concat_tokens(r, q)),
          concat_tokens_assoc(p, r, q),
        ),
      )

# Appending one piece at the end conserves barrier ids in order.
def append_piece_end_barrier_ids(
  +pieces: +List<Core.Piece>,
  +piece: Core.Piece,
) -> {Core.pieces_barrier_ids(Core.append_piece_end(pieces, piece)) == Core.concat_tokens(
    Core.pieces_barrier_ids(pieces),
    Core.piece_barrier_ids(piece),
  ) : +List<Nat>}:
  match pieces:
    case Nil{}:
      concat_tokens_nil_right(Core.piece_barrier_ids(piece))
    case (+head) <> (+rest):
      +ih = append_piece_end_barrier_ids(rest, piece)
      +p = Core.piece_barrier_ids(head)
      +r = Core.pieces_barrier_ids(rest)
      +q = Core.piece_barrier_ids(piece)
      +cong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(p, tail),
        Core.pieces_barrier_ids(Core.append_piece_end(rest, piece)),
        Core.concat_tokens(r, q),
        ih,
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(p, Core.pieces_barrier_ids(Core.append_piece_end(rest, piece))),
        Core.concat_tokens(p, Core.concat_tokens(r, q)),
        Core.concat_tokens(Core.concat_tokens(p, r), q),
        cong,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(p, r), q),
          Core.concat_tokens(p, Core.concat_tokens(r, q)),
          concat_tokens_assoc(p, r, q),
        ),
      )

# Finish plain tokens at the last piece: text tokens are the last piece's text
# followed by `tokens`, with one trailing empty piece list.
def append_plain_last_text(
  +last: Core.Piece,
  +tokens: +List<Nat>,
) -> {Core.pieces_text_tokens(Core.append_plain_last(last, tokens)) == Core.concat_tokens(
    Core.concat_tokens(Core.piece_text_tokens(last), Nil{}),
    tokens,
  ) : +List<Nat>}:
  match last:
    case Core.PlainText{+existing}:
      +hA = concat_tokens_nil_right(Core.concat_tokens(existing, tokens))
      +hC = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        x => Core.concat_tokens(x, tokens),
        Core.concat_tokens(existing, Nil{}),
        existing,
        concat_tokens_nil_right(existing),
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(Core.concat_tokens(existing, tokens), Nil{}),
        Core.concat_tokens(existing, tokens),
        Core.concat_tokens(Core.concat_tokens(existing, Nil{}), tokens),
        hA,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(existing, Nil{}), tokens),
          Core.concat_tokens(existing, tokens),
          hC,
        ),
      )
    case Core.AccessDotText{+ts}:
      +hA = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(ts, tail),
        Core.concat_tokens(tokens, Nil{}),
        tokens,
        concat_tokens_nil_right(tokens),
      )
      +hC = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        x => Core.concat_tokens(x, tokens),
        Core.concat_tokens(ts, Nil{}),
        ts,
        concat_tokens_nil_right(ts),
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(ts, Core.concat_tokens(tokens, Nil{})),
        Core.concat_tokens(ts, tokens),
        Core.concat_tokens(Core.concat_tokens(ts, Nil{}), tokens),
        hA,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(ts, Nil{}), tokens),
          Core.concat_tokens(ts, tokens),
          hC,
        ),
      )
    case Core.Other{+id}:
      concat_tokens_nil_right(tokens)
    case Core.Child{+id, +separator}:
      +hA = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(separator, tail),
        Core.concat_tokens(tokens, Nil{}),
        tokens,
        concat_tokens_nil_right(tokens),
      )
      +hC = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        x => Core.concat_tokens(x, tokens),
        Core.concat_tokens(separator, Nil{}),
        separator,
        concat_tokens_nil_right(separator),
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(separator, Core.concat_tokens(tokens, Nil{})),
        Core.concat_tokens(separator, tokens),
        Core.concat_tokens(Core.concat_tokens(separator, Nil{}), tokens),
        hA,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(separator, Nil{}), tokens),
          Core.concat_tokens(separator, tokens),
          hC,
        ),
      )

# Append plain tokens at the end: text tokens are the old text followed by `tokens`.
def append_plain_end_text(
  +pieces: +List<Core.Piece>,
  +tokens: +List<Nat>,
) -> {Core.pieces_text_tokens(Core.append_plain_end(pieces, tokens)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    tokens,
  ) : +List<Nat>}:
  match pieces:
    case Nil{}:
      concat_tokens_nil_right(tokens)
    case (+head) <> (+rest):
      match rest:
        case Nil{}:
          append_plain_last_text(head, tokens)
        case (+next) <> (+more):
          +ih = append_plain_end_text(rest, tokens)
          +p = Core.piece_text_tokens(head)
          +r = Core.pieces_text_tokens(rest)
          +cong = Equal.cong(
            +List<Nat>,
            +List<Nat>,
            tail => Core.concat_tokens(p, tail),
            Core.pieces_text_tokens(Core.append_plain_end(rest, tokens)),
            Core.concat_tokens(r, tokens),
            ih,
          )
          Equal.trans(
            +List<Nat>,
            Core.concat_tokens(p, Core.pieces_text_tokens(Core.append_plain_end(rest, tokens))),
            Core.concat_tokens(p, Core.concat_tokens(r, tokens)),
            Core.concat_tokens(Core.concat_tokens(p, r), tokens),
            cong,
            Equal.sym(
              +List<Nat>,
              Core.concat_tokens(Core.concat_tokens(p, r), tokens),
              Core.concat_tokens(p, Core.concat_tokens(r, tokens)),
              concat_tokens_assoc(p, r, tokens),
            ),
          )

# Finish plain tokens at the last piece: barrier tags are those of the single-piece list.
def append_plain_last_barrier_tags(
  +last: Core.Piece,
  +tokens: +List<Nat>,
) -> {Core.pieces_barrier_tags(Core.append_plain_last(last, tokens)) == Core.pieces_barrier_tags(last <> Nil{}) : +List<Nat>}:
  match last:
    case Core.PlainText{+existing}:
      {==}
    case Core.AccessDotText{+ts}:
      {==}
    case Core.Other{+id}:
      {==}
    case Core.Child{+id, +separator}:
      {==}

# Append plain tokens at the end preserves barrier tags.
def append_plain_end_barrier_tags(
  +pieces: +List<Core.Piece>,
  +tokens: +List<Nat>,
) -> {Core.pieces_barrier_tags(Core.append_plain_end(pieces, tokens)) == Core.pieces_barrier_tags(pieces) : +List<Nat>}:
  match pieces:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      match rest:
        case Nil{}:
          append_plain_last_barrier_tags(head, tokens)
        case (+next) <> (+more):
          +ih = append_plain_end_barrier_tags(rest, tokens)
          +p = Core.piece_barrier_tags(head)
          Equal.cong(
            +List<Nat>,
            +List<Nat>,
            tail => Core.concat_tokens(p, tail),
            Core.pieces_barrier_tags(Core.append_plain_end(rest, tokens)),
            Core.pieces_barrier_tags(rest),
            ih,
          )

# Finish plain tokens at the last piece: barrier ids are those of the single-piece list.
def append_plain_last_barrier_ids(
  +last: Core.Piece,
  +tokens: +List<Nat>,
) -> {Core.pieces_barrier_ids(Core.append_plain_last(last, tokens)) == Core.pieces_barrier_ids(last <> Nil{}) : +List<Nat>}:
  match last:
    case Core.PlainText{+existing}:
      {==}
    case Core.AccessDotText{+ts}:
      {==}
    case Core.Other{+id}:
      {==}
    case Core.Child{+id, +separator}:
      {==}

# Append plain tokens at the end preserves barrier ids.
def append_plain_end_barrier_ids(
  +pieces: +List<Core.Piece>,
  +tokens: +List<Nat>,
) -> {Core.pieces_barrier_ids(Core.append_plain_end(pieces, tokens)) == Core.pieces_barrier_ids(pieces) : +List<Nat>}:
  match pieces:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      match rest:
        case Nil{}:
          append_plain_last_barrier_ids(head, tokens)
        case (+next) <> (+more):
          +ih = append_plain_end_barrier_ids(rest, tokens)
          +p = Core.piece_barrier_ids(head)
          Equal.cong(
            +List<Nat>,
            +List<Nat>,
            tail => Core.concat_tokens(p, tail),
            Core.pieces_barrier_ids(Core.append_plain_end(rest, tokens)),
            Core.pieces_barrier_ids(rest),
            ih,
          )

# Appending one piece conserves text tokens in order.
def append_one_piece_text(
  +pieces: +List<Core.Piece>,
  +piece: Core.Piece,
) -> {Core.pieces_text_tokens(Core.append_one_piece(pieces, piece)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    Core.piece_text_tokens(piece),
  ) : +List<Nat>}:
  match piece:
    case Core.PlainText{+tokens}:
      append_plain_end_text(pieces, tokens)
    case Core.AccessDotText{+tokens}:
      append_piece_end_text(pieces, Core.AccessDotText{tokens})
    case Core.Other{+id}:
      append_piece_end_text(pieces, Core.Other{id})
    case Core.Child{+id, +separator}:
      append_piece_end_text(pieces, Core.Child{id, separator})

# Appending one piece conserves barrier tags in order.
def append_one_piece_barrier_tags(
  +pieces: +List<Core.Piece>,
  +piece: Core.Piece,
) -> {Core.pieces_barrier_tags(Core.append_one_piece(pieces, piece)) == Core.concat_tokens(
    Core.pieces_barrier_tags(pieces),
    Core.piece_barrier_tags(piece),
  ) : +List<Nat>}:
  match piece:
    case Core.PlainText{+tokens}:
      +hPreserve = append_plain_end_barrier_tags(pieces, tokens)
      +hNil = concat_tokens_nil_right(Core.pieces_barrier_tags(pieces))
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_tags(Core.append_plain_end(pieces, tokens)),
        Core.pieces_barrier_tags(pieces),
        Core.concat_tokens(Core.pieces_barrier_tags(pieces), Nil{}),
        hPreserve,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.pieces_barrier_tags(pieces), Nil{}),
          Core.pieces_barrier_tags(pieces),
          hNil,
        ),
      )
    case Core.AccessDotText{+tokens}:
      append_piece_end_barrier_tags(pieces, Core.AccessDotText{tokens})
    case Core.Other{+id}:
      append_piece_end_barrier_tags(pieces, Core.Other{id})
    case Core.Child{+id, +separator}:
      append_piece_end_barrier_tags(pieces, Core.Child{id, separator})

# Appending one piece conserves barrier ids in order.
def append_one_piece_barrier_ids(
  +pieces: +List<Core.Piece>,
  +piece: Core.Piece,
) -> {Core.pieces_barrier_ids(Core.append_one_piece(pieces, piece)) == Core.concat_tokens(
    Core.pieces_barrier_ids(pieces),
    Core.piece_barrier_ids(piece),
  ) : +List<Nat>}:
  match piece:
    case Core.PlainText{+tokens}:
      +hPreserve = append_plain_end_barrier_ids(pieces, tokens)
      +hNil = concat_tokens_nil_right(Core.pieces_barrier_ids(pieces))
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.append_plain_end(pieces, tokens)),
        Core.pieces_barrier_ids(pieces),
        Core.concat_tokens(Core.pieces_barrier_ids(pieces), Nil{}),
        hPreserve,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.pieces_barrier_ids(pieces), Nil{}),
          Core.pieces_barrier_ids(pieces),
          hNil,
        ),
      )
    case Core.AccessDotText{+tokens}:
      append_piece_end_barrier_ids(pieces, Core.AccessDotText{tokens})
    case Core.Other{+id}:
      append_piece_end_barrier_ids(pieces, Core.Other{id})
    case Core.Child{+id, +separator}:
      append_piece_end_barrier_ids(pieces, Core.Child{id, separator})

# Appending a list of pieces conserves text tokens in order.
def append_pieces_loop_text(
  +next: +List<Core.Piece>,
  +pieces: +List<Core.Piece>,
) -> {Core.pieces_text_tokens(Core.append_pieces_loop(next, pieces)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    Core.pieces_text_tokens(next),
  ) : +List<Nat>}:
  match next:
    case Nil{}:
      Equal.sym(
        +List<Nat>,
        Core.concat_tokens(Core.pieces_text_tokens(pieces), Nil{}),
        Core.pieces_text_tokens(pieces),
        concat_tokens_nil_right(Core.pieces_text_tokens(pieces)),
      )
    case (+piece) <> (+rest):
      +hRec = append_pieces_loop_text(rest, Core.append_one_piece(pieces, piece))
      +hOne = append_one_piece_text(pieces, piece)
      +left = Core.pieces_text_tokens(pieces)
      +p = Core.piece_text_tokens(piece)
      +restTokens = Core.pieces_text_tokens(rest)
      +hMid = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restTokens),
        Core.pieces_text_tokens(Core.append_one_piece(pieces, piece)),
        Core.concat_tokens(left, p),
        hOne,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.append_pieces_loop(rest, Core.append_one_piece(pieces, piece))),
        Core.concat_tokens(Core.pieces_text_tokens(Core.append_one_piece(pieces, piece)), restTokens),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        hRec,
        hMid,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.append_pieces_loop(rest, Core.append_one_piece(pieces, piece))),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        Core.concat_tokens(left, Core.concat_tokens(p, restTokens)),
        hLeft,
        concat_tokens_assoc(left, p, restTokens),
      )

# Appending a list of pieces conserves barrier tags in order.
def append_pieces_loop_barrier_tags(
  +next: +List<Core.Piece>,
  +pieces: +List<Core.Piece>,
) -> {Core.pieces_barrier_tags(Core.append_pieces_loop(next, pieces)) == Core.concat_tokens(
    Core.pieces_barrier_tags(pieces),
    Core.pieces_barrier_tags(next),
  ) : +List<Nat>}:
  match next:
    case Nil{}:
      Equal.sym(
        +List<Nat>,
        Core.concat_tokens(Core.pieces_barrier_tags(pieces), Nil{}),
        Core.pieces_barrier_tags(pieces),
        concat_tokens_nil_right(Core.pieces_barrier_tags(pieces)),
      )
    case (+piece) <> (+rest):
      +hRec = append_pieces_loop_barrier_tags(rest, Core.append_one_piece(pieces, piece))
      +hOne = append_one_piece_barrier_tags(pieces, piece)
      +left = Core.pieces_barrier_tags(pieces)
      +p = Core.piece_barrier_tags(piece)
      +restTokens = Core.pieces_barrier_tags(rest)
      +hMid = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restTokens),
        Core.pieces_barrier_tags(Core.append_one_piece(pieces, piece)),
        Core.concat_tokens(left, p),
        hOne,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_tags(Core.append_pieces_loop(rest, Core.append_one_piece(pieces, piece))),
        Core.concat_tokens(Core.pieces_barrier_tags(Core.append_one_piece(pieces, piece)), restTokens),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        hRec,
        hMid,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_tags(Core.append_pieces_loop(rest, Core.append_one_piece(pieces, piece))),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        Core.concat_tokens(left, Core.concat_tokens(p, restTokens)),
        hLeft,
        concat_tokens_assoc(left, p, restTokens),
      )

# Appending a list of pieces conserves barrier ids in order.
def append_pieces_loop_barrier_ids(
  +next: +List<Core.Piece>,
  +pieces: +List<Core.Piece>,
) -> {Core.pieces_barrier_ids(Core.append_pieces_loop(next, pieces)) == Core.concat_tokens(
    Core.pieces_barrier_ids(pieces),
    Core.pieces_barrier_ids(next),
  ) : +List<Nat>}:
  match next:
    case Nil{}:
      Equal.sym(
        +List<Nat>,
        Core.concat_tokens(Core.pieces_barrier_ids(pieces), Nil{}),
        Core.pieces_barrier_ids(pieces),
        concat_tokens_nil_right(Core.pieces_barrier_ids(pieces)),
      )
    case (+piece) <> (+rest):
      +hRec = append_pieces_loop_barrier_ids(rest, Core.append_one_piece(pieces, piece))
      +hOne = append_one_piece_barrier_ids(pieces, piece)
      +left = Core.pieces_barrier_ids(pieces)
      +p = Core.piece_barrier_ids(piece)
      +restTokens = Core.pieces_barrier_ids(rest)
      +hMid = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restTokens),
        Core.pieces_barrier_ids(Core.append_one_piece(pieces, piece)),
        Core.concat_tokens(left, p),
        hOne,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.append_pieces_loop(rest, Core.append_one_piece(pieces, piece))),
        Core.concat_tokens(Core.pieces_barrier_ids(Core.append_one_piece(pieces, piece)), restTokens),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        hRec,
        hMid,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.append_pieces_loop(rest, Core.append_one_piece(pieces, piece))),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        Core.concat_tokens(left, Core.concat_tokens(p, restTokens)),
        hLeft,
        concat_tokens_assoc(left, p, restTokens),
      )

# A non-empty gap at the last piece: text tokens are the last piece's text followed
# by the gap.
def append_gap_last_text(
  +last: Core.Piece,
  +gap: +List<Nat>,
) -> {Core.pieces_text_tokens(Core.append_gap_last(last, gap)) == Core.concat_tokens(
    Core.concat_tokens(Core.piece_text_tokens(last), Nil{}),
    gap,
  ) : +List<Nat>}:
  match last:
    case Core.Child{+id, +separator}:
      +hA = concat_tokens_nil_right(Core.concat_tokens(separator, gap))
      +hC = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        x => Core.concat_tokens(x, gap),
        Core.concat_tokens(separator, Nil{}),
        separator,
        concat_tokens_nil_right(separator),
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(Core.concat_tokens(separator, gap), Nil{}),
        Core.concat_tokens(separator, gap),
        Core.concat_tokens(Core.concat_tokens(separator, Nil{}), gap),
        hA,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(separator, Nil{}), gap),
          Core.concat_tokens(separator, gap),
          hC,
        ),
      )
    case Core.PlainText{+tokens}:
      +hA = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(tokens, tail),
        Core.concat_tokens(gap, Nil{}),
        gap,
        concat_tokens_nil_right(gap),
      )
      +hC = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        x => Core.concat_tokens(x, gap),
        Core.concat_tokens(tokens, Nil{}),
        tokens,
        concat_tokens_nil_right(tokens),
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(tokens, Core.concat_tokens(gap, Nil{})),
        Core.concat_tokens(tokens, gap),
        Core.concat_tokens(Core.concat_tokens(tokens, Nil{}), gap),
        hA,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(tokens, Nil{}), gap),
          Core.concat_tokens(tokens, gap),
          hC,
        ),
      )
    case Core.AccessDotText{+ts}:
      +hA = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        tail => Core.concat_tokens(ts, tail),
        Core.concat_tokens(gap, Nil{}),
        gap,
        concat_tokens_nil_right(gap),
      )
      +hC = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        x => Core.concat_tokens(x, gap),
        Core.concat_tokens(ts, Nil{}),
        ts,
        concat_tokens_nil_right(ts),
      )
      Equal.trans(
        +List<Nat>,
        Core.concat_tokens(ts, Core.concat_tokens(gap, Nil{})),
        Core.concat_tokens(ts, gap),
        Core.concat_tokens(Core.concat_tokens(ts, Nil{}), gap),
        hA,
        Equal.sym(
          +List<Nat>,
          Core.concat_tokens(Core.concat_tokens(ts, Nil{}), gap),
          Core.concat_tokens(ts, gap),
          hC,
        ),
      )
    case Core.Other{+id}:
      concat_tokens_nil_right(gap)

# A non-empty gap conserves text tokens in order.
def append_gap_nonempty_text(
  +pieces: +List<Core.Piece>,
  +gap: +List<Nat>,
) -> {Core.pieces_text_tokens(Core.append_gap_nonempty(pieces, gap)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    gap,
  ) : +List<Nat>}:
  match pieces:
    case Nil{}:
      concat_tokens_nil_right(gap)
    case (+piece) <> (+rest):
      match rest:
        case Nil{}:
          append_gap_last_text(piece, gap)
        case (+next) <> (+more):
          +ih = append_gap_nonempty_text(rest, gap)
          +p = Core.piece_text_tokens(piece)
          +r = Core.pieces_text_tokens(rest)
          +cong = Equal.cong(
            +List<Nat>,
            +List<Nat>,
            tail => Core.concat_tokens(p, tail),
            Core.pieces_text_tokens(Core.append_gap_nonempty(rest, gap)),
            Core.concat_tokens(r, gap),
            ih,
          )
          Equal.trans(
            +List<Nat>,
            Core.concat_tokens(p, Core.pieces_text_tokens(Core.append_gap_nonempty(rest, gap))),
            Core.concat_tokens(p, Core.concat_tokens(r, gap)),
            Core.concat_tokens(Core.concat_tokens(p, r), gap),
            cong,
            Equal.sym(
              +List<Nat>,
              Core.concat_tokens(Core.concat_tokens(p, r), gap),
              Core.concat_tokens(p, Core.concat_tokens(r, gap)),
              concat_tokens_assoc(p, r, gap),
            ),
          )

# Appending any gap conserves text tokens in order.
def append_gap_text(
  +pieces: +List<Core.Piece>,
  +gap: +List<Nat>,
) -> {Core.pieces_text_tokens(Core.append_gap(pieces, gap)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    gap,
  ) : +List<Nat>}:
  match gap:
    case Nil{}:
      Equal.sym(
        +List<Nat>,
        Core.concat_tokens(Core.pieces_text_tokens(pieces), Nil{}),
        Core.pieces_text_tokens(pieces),
        concat_tokens_nil_right(Core.pieces_text_tokens(pieces)),
      )
    case (+head) <> (+tail):
      append_gap_nonempty_text(pieces, head <> tail)

# A non-empty gap at the last piece preserves barrier ids.
def append_gap_last_barrier_ids(
  +last: Core.Piece,
  +gap: +List<Nat>,
) -> {Core.pieces_barrier_ids(Core.append_gap_last(last, gap)) == Core.pieces_barrier_ids(last <> Nil{}) : +List<Nat>}:
  match last:
    case Core.Child{+id, +separator}:
      {==}
    case Core.PlainText{+tokens}:
      {==}
    case Core.AccessDotText{+ts}:
      {==}
    case Core.Other{+id}:
      {==}

# A non-empty gap conserves barrier ids.
def append_gap_nonempty_barrier_ids(
  +pieces: +List<Core.Piece>,
  +gap: +List<Nat>,
) -> {Core.pieces_barrier_ids(Core.append_gap_nonempty(pieces, gap)) == Core.pieces_barrier_ids(pieces) : +List<Nat>}:
  match pieces:
    case Nil{}:
      {==}
    case (+piece) <> (+rest):
      match rest:
        case Nil{}:
          append_gap_last_barrier_ids(piece, gap)
        case (+next) <> (+more):
          +ih = append_gap_nonempty_barrier_ids(rest, gap)
          +p = Core.piece_barrier_ids(piece)
          Equal.cong(
            +List<Nat>,
            +List<Nat>,
            tail => Core.concat_tokens(p, tail),
            Core.pieces_barrier_ids(Core.append_gap_nonempty(rest, gap)),
            Core.pieces_barrier_ids(rest),
            ih,
          )

# Appending any gap preserves barrier ids.
def append_gap_barrier_ids(
  +pieces: +List<Core.Piece>,
  +gap: +List<Nat>,
) -> {Core.pieces_barrier_ids(Core.append_gap(pieces, gap)) == Core.pieces_barrier_ids(pieces) : +List<Nat>}:
  match gap:
    case Nil{}:
      {==}
    case (+head) <> (+tail):
      append_gap_nonempty_barrier_ids(pieces, head <> tail)

# Assembling cut items conserves text tokens in order.
def assemble_cut_items_loop_text(
  +items: +List<Core.CutItem>,
  +pieces: +List<Core.Piece>,
) -> {Core.pieces_text_tokens(Core.assemble_cut_items_loop(items, pieces)) == Core.concat_tokens(
    Core.pieces_text_tokens(pieces),
    Core.items_text_tokens(items),
  ) : +List<Nat>}:
  match items:
    case Nil{}:
      Equal.sym(
        +List<Nat>,
        Core.concat_tokens(Core.pieces_text_tokens(pieces), Nil{}),
        Core.pieces_text_tokens(pieces),
        concat_tokens_nil_right(Core.pieces_text_tokens(pieces)),
      )
    case Core.GapItem{+tokens} <> (+rest):
      +after = Core.append_gap(pieces, tokens)
      +ih = assemble_cut_items_loop_text(rest, after)
      +hGap = append_gap_text(pieces, tokens)
      +left = Core.pieces_text_tokens(pieces)
      +restTokens = Core.items_text_tokens(rest)
      +hCong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restTokens),
        Core.pieces_text_tokens(after),
        Core.concat_tokens(left, tokens),
        hGap,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.pieces_text_tokens(after), restTokens),
        Core.concat_tokens(Core.concat_tokens(left, tokens), restTokens),
        ih,
        hCong,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.concat_tokens(left, tokens), restTokens),
        Core.concat_tokens(left, Core.concat_tokens(tokens, restTokens)),
        hLeft,
        concat_tokens_assoc(left, tokens, restTokens),
      )
    case Core.PiecesItem{+next} <> (+rest):
      +after = Core.append_pieces(pieces, next)
      +ih = assemble_cut_items_loop_text(rest, after)
      +hPieces = append_pieces_loop_text(next, pieces)
      +left = Core.pieces_text_tokens(pieces)
      +p = Core.pieces_text_tokens(next)
      +restTokens = Core.items_text_tokens(rest)
      +hCong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restTokens),
        Core.pieces_text_tokens(after),
        Core.concat_tokens(left, p),
        hPieces,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.pieces_text_tokens(after), restTokens),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        ih,
        hCong,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        Core.concat_tokens(left, Core.concat_tokens(p, restTokens)),
        hLeft,
        concat_tokens_assoc(left, p, restTokens),
      )
    case Core.AnonymousItem{+spaceToken, +pieceId} <> (+rest):
      +after1 = Core.append_piece_end(pieces, Core.PlainText{single_token(spaceToken)})
      +after2 = Core.append_piece_end(after1, Core.Other{pieceId})
      +ih = assemble_cut_items_loop_text(rest, after2)
      +hFirst = append_piece_end_text(pieces, Core.PlainText{single_token(spaceToken)})
      +hSecond = append_piece_end_text(after1, Core.Other{pieceId})
      +hSecondDone = Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(after2),
        Core.concat_tokens(Core.pieces_text_tokens(after1), Nil{}),
        Core.pieces_text_tokens(after1),
        hSecond,
        concat_tokens_nil_right(Core.pieces_text_tokens(after1)),
      )
      +hPieces = Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(after2),
        Core.pieces_text_tokens(after1),
        Core.concat_tokens(Core.pieces_text_tokens(pieces), spaceToken <> Nil{}),
        hSecondDone,
        hFirst,
      )
      +left = Core.pieces_text_tokens(pieces)
      +p = single_token(spaceToken)
      +restTokens = Core.items_text_tokens(rest)
      +hCong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restTokens),
        Core.pieces_text_tokens(after2),
        Core.concat_tokens(left, p),
        hPieces,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.assemble_cut_items_loop(rest, after2)),
        Core.concat_tokens(Core.pieces_text_tokens(after2), restTokens),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        ih,
        hCong,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_text_tokens(Core.assemble_cut_items_loop(rest, after2)),
        Core.concat_tokens(Core.concat_tokens(left, p), restTokens),
        Core.concat_tokens(left, Core.concat_tokens(p, restTokens)),
        hLeft,
        concat_tokens_assoc(left, p, restTokens),
      )

# Token 0n never occurs in any token list.
def token_in_list_zero(+tokens: +List<Nat>) -> {Core.token_in_list(tokens, 0n) == False{} : Bool}:
  {==}

# A blocked head steps the scan; the resulting token is absent from the blocked list.
def first_free_scan_absent_step(
  +blocked: +List<Nat>,
  +head: Nat,
  +rest: +List<Nat>,
  +headBlocked: Bool,
  +next: Nat,
  heq: {headBlocked == Core.token_in_list(blocked, head) : Bool},
  hnext: {Core.token_in_list(blocked, Core.nat_at_list(rest, next)) == False{} : Bool},
) -> {Core.token_in_list(
    blocked,
    Core.nat_at_list(head <> rest, Core.first_free_step(headBlocked, next)),
  ) == False{} : Bool}:
  match headBlocked:
    case True{}:
      hnext
    case False{}:
      Equal.sym(Bool, False{}, Core.token_in_list(blocked, head), heq)

# Scanning candidates from the head yields a token absent from the blocked list.
def first_free_scan_absent(
  +candidates: +List<Nat>,
  +blocked: +List<Nat>,
) -> {Core.token_in_list(blocked, Core.nat_at_list(candidates, Core.first_free_scan(candidates, blocked))) == False{} : Bool}:
  match candidates:
    case Nil{}:
      token_in_list_zero(blocked)
    case (+head) <> (+rest):
      +hnext = first_free_scan_absent(rest, blocked)
      first_free_scan_absent_step(
        blocked,
        head,
        rest,
        Core.token_in_list(blocked, head),
        Core.first_free_scan(rest, blocked),
        {==},
        hnext,
      )

# The first free token is absent from the blocked list.
def first_free_token_absent(
  +candidates: +List<Nat>,
  +blocked: +List<Nat>,
) -> {Core.token_in_list(blocked, Core.first_free_token(candidates, blocked)) == False{} : Bool}:
  match candidates:
    case Nil{}:
      token_in_list_zero(blocked)
    case (+head) <> (+rest):
      first_free_scan_absent(head <> rest, blocked)

# Nat_at_list is zero at or past the end of a token list.
def nat_at_list_past_length(
  +tokens: +List<Nat>,
  +offset: Nat,
) -> {Core.nat_at_list(tokens, Nat.add(Core.tokens_length(tokens), offset)) == 0n : Nat}:
  match tokens:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      nat_at_list_past_length(rest, offset)

# Binding assignments return one token per binding parameter.
def binding_assignments_length(
  +candidates: +List<Nat>,
  +parameters: +List<Core.Parameter>,
  +blocked: +List<Nat>,
) -> {Core.tokens_length(Core.binding_assignments(candidates, parameters, blocked)) == Core.binding_count_from(parameters) : Nat}:
  match parameters:
    case Nil{}:
      {==}
    case Core.NamedParameter{_} <> (+rest):
      binding_assignments_length(candidates, rest, blocked)
    case Core.BindingParameter{} <> (+rest):
      +ih = binding_assignments_length(candidates, rest, Core.append_token_end(blocked, Core.first_free_token(candidates, blocked)))
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        Core.tokens_length(Core.binding_assignments(candidates, rest, Core.append_token_end(blocked, Core.first_free_token(candidates, blocked)))),
        Core.binding_count_from(rest),
        ih,
      )

# A natural number is not less than itself.
def nat_not_lt_self(+n: Nat) -> {Nat.is_lt(n, n) == False{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      nat_not_lt_self(p)

# The rename token list agrees with binding_param_count.
def binding_rename_length(
  +request: Core.RenameRequest,
) -> {Core.tokens_length(Core.binding_rename_tokens(request)) == Core.binding_param_count(request) : Nat}:
  match request:
    case Core.RenameRequest{+parameters, +candidates}:
      binding_assignments_length(candidates, parameters, Core.named_tokens_from(parameters))

# Renaming at or past the binding count is zero.
def binding_rename_at_past_end(
  +request: Core.RenameRequest,
  +offset: Nat,
) -> {Core.binding_rename_at(request, Nat.add(Core.binding_param_count(request), offset)) == 0n : Nat}:
  +tokens = Core.binding_rename_tokens(request)
  +hlen = binding_rename_length(request)
  +hIndex = Equal.cong(
    Nat,
    Nat,
    x => Nat.add(x, offset),
    Core.tokens_length(tokens),
    Core.binding_param_count(request),
    hlen,
  )
  +hLists = Equal.cong(
    Nat,
    Nat,
    i => Core.nat_at_list(tokens, i),
    Nat.add(Core.tokens_length(tokens), offset),
    Nat.add(Core.binding_param_count(request), offset),
    hIndex,
  )
  Equal.trans(
    Nat,
    Core.nat_at_list(tokens, Nat.add(Core.binding_param_count(request), offset)),
    Core.nat_at_list(tokens, Nat.add(Core.tokens_length(tokens), offset)),
    0n,
    Equal.sym(
      Nat,
      Core.nat_at_list(tokens, Nat.add(Core.tokens_length(tokens), offset)),
      Core.nat_at_list(tokens, Nat.add(Core.binding_param_count(request), offset)),
      hLists,
    ),
    nat_at_list_past_length(tokens, offset),
  )

# With no candidates, the first assignment (if any) is zero.
def binding_assignments_nil_first(
  +parameters: +List<Core.Parameter>,
  +blocked: +List<Nat>,
) -> {Core.nat_at_list(Core.binding_assignments(Nil{}, parameters, blocked), 0n) == 0n : Nat}:
  match parameters:
    case Nil{}:
      {==}
    case Core.NamedParameter{_} <> (+rest):
      binding_assignments_nil_first(rest, blocked)
    case Core.BindingParameter{} <> (+rest):
      {==}

# No candidate list yields the zero token for binding index zero.
def binding_rename_refusal(
  +parameters: +List<Core.Parameter>,
) -> {Core.binding_rename_at(Core.RenameRequest{parameters, Nil{}}, 0n) == 0n : Nat}:
  binding_assignments_nil_first(parameters, Core.named_tokens_from(parameters))

# A finished nil-event walk has no actions when no trailing gap is emitted.
def finish_walk_false(
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
  +trailing: Bool,
  h: {trailing == False{} : Bool},
) -> {Core.plan_actions_count(Core.plan_from_walk(Core.finish_walk(cursor, omit, node_end, trailing), node_end)) == 0n : Nat}:
  match trailing:
    case True{}:
      Empty.absurd(
        {Core.plan_actions_count(Core.plan_from_walk(Core.finish_walk(cursor, omit, node_end, True{}), node_end)) == 0n : Nat},
        no_true_false(h),
      )
    case False{}:
      {==}

# A node with no children and no room after the cursor needs no actions.
def cut_plan_empty_no_trailing(
  +pos: Nat,
) -> {Core.plan_actions_count(Core.cut_plan(pos, pos, Nil{})) == 0n : Nat}:
  finish_walk_false(pos, False{}, pos, Nat.is_lt(pos, pos), nat_not_lt_self(pos))

# Assembling cut items conserves barrier ids in order.
def assemble_cut_items_loop_barrier_ids(
  +items: +List<Core.CutItem>,
  +pieces: +List<Core.Piece>,
) -> {Core.pieces_barrier_ids(Core.assemble_cut_items_loop(items, pieces)) == Core.concat_tokens(
    Core.pieces_barrier_ids(pieces),
    Core.items_barrier_ids(items),
  ) : +List<Nat>}:
  match items:
    case Nil{}:
      Equal.sym(
        +List<Nat>,
        Core.concat_tokens(Core.pieces_barrier_ids(pieces), Nil{}),
        Core.pieces_barrier_ids(pieces),
        concat_tokens_nil_right(Core.pieces_barrier_ids(pieces)),
      )
    case Core.GapItem{+tokens} <> (+rest):
      +after = Core.append_gap(pieces, tokens)
      +ih = assemble_cut_items_loop_barrier_ids(rest, after)
      +hGap = append_gap_barrier_ids(pieces, tokens)
      +left = Core.pieces_barrier_ids(pieces)
      +restIds = Core.items_barrier_ids(rest)
      +hCong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restIds),
        Core.pieces_barrier_ids(after),
        left,
        hGap,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.pieces_barrier_ids(after), restIds),
        Core.concat_tokens(left, restIds),
        ih,
        hCong,
      )
    case Core.PiecesItem{+next} <> (+rest):
      +after = Core.append_pieces(pieces, next)
      +ih = assemble_cut_items_loop_barrier_ids(rest, after)
      +hPieces = append_pieces_loop_barrier_ids(next, pieces)
      +left = Core.pieces_barrier_ids(pieces)
      +p = Core.pieces_barrier_ids(next)
      +restIds = Core.items_barrier_ids(rest)
      +hCong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restIds),
        Core.pieces_barrier_ids(after),
        Core.concat_tokens(left, p),
        hPieces,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.pieces_barrier_ids(after), restIds),
        Core.concat_tokens(Core.concat_tokens(left, p), restIds),
        ih,
        hCong,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.assemble_cut_items_loop(rest, after)),
        Core.concat_tokens(Core.concat_tokens(left, p), restIds),
        Core.concat_tokens(left, Core.concat_tokens(p, restIds)),
        hLeft,
        concat_tokens_assoc(left, p, restIds),
      )
    case Core.AnonymousItem{+spaceToken, +pieceId} <> (+rest):
      +after1 = Core.append_piece_end(pieces, Core.PlainText{single_token(spaceToken)})
      +after2 = Core.append_piece_end(after1, Core.Other{pieceId})
      +ih = assemble_cut_items_loop_barrier_ids(rest, after2)
      +hFirst = append_piece_end_barrier_ids(pieces, Core.PlainText{single_token(spaceToken)})
      +hFirstDone = Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(after1),
        Core.concat_tokens(Core.pieces_barrier_ids(pieces), Nil{}),
        Core.pieces_barrier_ids(pieces),
        hFirst,
        concat_tokens_nil_right(Core.pieces_barrier_ids(pieces)),
      )
      +hSecond = append_piece_end_barrier_ids(after1, Core.Other{pieceId})
      +p = single_token(pieceId)
      +hSecondDone = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, p),
        Core.pieces_barrier_ids(after1),
        Core.pieces_barrier_ids(pieces),
        hFirstDone,
      )
      +hPieces = Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(after2),
        Core.concat_tokens(Core.pieces_barrier_ids(after1), p),
        Core.concat_tokens(Core.pieces_barrier_ids(pieces), p),
        hSecond,
        hSecondDone,
      )
      +left = Core.pieces_barrier_ids(pieces)
      +restIds = Core.items_barrier_ids(rest)
      +hCong = Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.concat_tokens(xs, restIds),
        Core.pieces_barrier_ids(after2),
        Core.concat_tokens(left, p),
        hPieces,
      )
      +hLeft = Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.assemble_cut_items_loop(rest, after2)),
        Core.concat_tokens(Core.pieces_barrier_ids(after2), restIds),
        Core.concat_tokens(Core.concat_tokens(left, p), restIds),
        ih,
        hCong,
      )
      Equal.trans(
        +List<Nat>,
        Core.pieces_barrier_ids(Core.assemble_cut_items_loop(rest, after2)),
        Core.concat_tokens(Core.concat_tokens(left, p), restIds),
        Core.concat_tokens(left, Core.concat_tokens(p, restIds)),
        hLeft,
        concat_tokens_assoc(left, p, restIds),
      )

# Bool.or is associative.
def bool_or_assoc(a: Bool, b: Bool, c: Bool) -> {Bool.or(a, Bool.or(b, c)) == Bool.or(Bool.or(a, b), c) : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      {==}

# Negation true means the value is false.
def bool_false_of_not_true(b: Bool, h: {Bool.not(b) == True{} : Bool}) -> {b == False{} : Bool}:
  match b:
    case True{}:
      Empty.absurd({True{} == False{} : Bool}, no_false_true(h))
    case False{}:
      {==}

# A false disjunction has a false left operand.
def bool_or_false_elim_left(a: Bool, b: Bool, h: {Bool.or(a, b) == False{} : Bool}) -> {a == False{} : Bool}:
  match a:
    case True{}:
      Empty.absurd({True{} == False{} : Bool}, no_true_false(h))
    case False{}:
      {==}

# A true right operand makes a disjunction true.
def bool_or_true_right_any(a: Bool, b: Bool, hb: {b == True{} : Bool}) -> {Bool.or(a, b) == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      hb

# Token 0n never occurs in any list.
def token_in_list_nil_false(+token: Nat) -> {Core.token_in_list(Nil{}, token) == False{} : Bool}:
  match token:
    case 0n:
      token_in_list_zero(Nil{})
    case 1n+p:
      {==}

# Nonzero membership distributes over token-list concatenation.
def token_in_list_nonzero_concat(
  +token: Nat,
  +left: +List<Nat>,
  +right: +List<Nat>,
) -> {Core.token_in_list_nonzero(Core.concat_tokens(left, right), token) == Bool.or(
    Core.token_in_list_nonzero(left, token),
    Core.token_in_list_nonzero(right, token),
  ) : Bool}:
  match left:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      +ih = token_in_list_nonzero_concat(token, rest, right)
      +r = Core.token_in_list_nonzero(rest, token)
      +b = Core.token_in_list_nonzero(right, token)
      +eq = Nat.is_eq(head, token)
      +hMid = Equal.cong(
        Bool,
        Bool,
        tail => Bool.or(eq, tail),
        Core.token_in_list_nonzero(Core.concat_tokens(rest, right), token),
        Bool.or(r, b),
        ih,
      )
      Equal.trans(
        Bool,
        Bool.or(eq, Core.token_in_list_nonzero(Core.concat_tokens(rest, right), token)),
        Bool.or(eq, Bool.or(r, b)),
        Bool.or(Bool.or(eq, r), b),
        hMid,
        bool_or_assoc(eq, r, b),
      )

# Membership distributes over token-list concatenation.
def token_in_list_concat(
  +token: Nat,
  +left: +List<Nat>,
  +right: +List<Nat>,
) -> {Core.token_in_list(Core.concat_tokens(left, right), token) == Bool.or(
    Core.token_in_list(left, token),
    Core.token_in_list(right, token),
  ) : Bool}:
  match token:
    case 0n:
      +hLeft = token_in_list_zero(Core.concat_tokens(left, right))
      +hRight = bool_or_false_both(
        Core.token_in_list(left, 0n),
        Core.token_in_list(right, 0n),
        token_in_list_zero(left),
        token_in_list_zero(right),
      )
      Equal.trans(
        Bool,
        Core.token_in_list(Core.concat_tokens(left, right), 0n),
        False{},
        Bool.or(Core.token_in_list(left, 0n), Core.token_in_list(right, 0n)),
        hLeft,
        Equal.sym(
          Bool,
          Bool.or(Core.token_in_list(left, 0n), Core.token_in_list(right, 0n)),
          False{},
          hRight,
        ),
      )
    case 1n+p:
      token_in_list_nonzero_concat(1n+p, left, right)

# Membership after concatenation implies membership on the left part is false when
# the concatenation has no membership.
def token_in_list_concat_false_left(
  +token: Nat,
  +left: +List<Nat>,
  +right: +List<Nat>,
  h: {Core.token_in_list(Core.concat_tokens(left, right), token) == False{} : Bool},
) -> {Core.token_in_list(left, token) == False{} : Bool}:
  +heq = token_in_list_concat(token, left, right)
  +hOr = Equal.trans(
    Bool,
    Bool.or(Core.token_in_list(left, token), Core.token_in_list(right, token)),
    Core.token_in_list(Core.concat_tokens(left, right), token),
    False{},
    Equal.sym(
      Bool,
      Core.token_in_list(Core.concat_tokens(left, right), token),
      Bool.or(Core.token_in_list(left, token), Core.token_in_list(right, token)),
      heq,
    ),
    h,
  )
  bool_or_false_elim_left(Core.token_in_list(left, token), Core.token_in_list(right, token), hOr)

# A list disjoint from a superset is disjoint from its part.
def tokens_disjoint_of_superset(
  +left: +List<Nat>,
  +small: +List<Nat>,
  +extra: +List<Nat>,
  +h: {Core.tokens_disjoint(left, Core.concat_tokens(small, extra)) == True{} : Bool},
) -> {Core.tokens_disjoint(left, small) == True{} : Bool}:
  match left:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      +hNot = bool_and_true_elim_left(
        Bool.not(Core.token_in_list(Core.concat_tokens(small, extra), head)),
        Core.tokens_disjoint(rest, Core.concat_tokens(small, extra)),
        h,
      )
      +hRest = bool_and_true_elim_right(
        Bool.not(Core.token_in_list(Core.concat_tokens(small, extra), head)),
        Core.tokens_disjoint(rest, Core.concat_tokens(small, extra)),
        h,
      )
      +hHeadBigFalse = bool_false_of_not_true(Core.token_in_list(Core.concat_tokens(small, extra), head), hNot)
      +hHeadSmallFalse = token_in_list_concat_false_left(head, small, extra, hHeadBigFalse)
      +hRestSmall = tokens_disjoint_of_superset(rest, small, extra, hRest)
      bool_and_true_intro(
        Bool.not(Core.token_in_list(small, head)),
        Core.tokens_disjoint(rest, small),
        bool_not_false_true(Core.token_in_list(small, head), hHeadSmallFalse),
        hRestSmall,
      )

# Nat.is_eq true implies equal natural numbers.
def nat_eq_of_is_eq(
  +a: Nat,
  +b: Nat,
  h: {Nat.is_eq(a, b) == True{} : Bool},
) -> {a == b : Nat}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      Empty.absurd({0n == Nat.add(1n, q) : Nat}, no_false_true(h))
    case 1n+p 0n:
      Empty.absurd({Nat.add(1n, p) == 0n : Nat}, no_false_true(h))
    case 1n+p 1n+q:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), p, q, nat_eq_of_is_eq(p, q, h))

# Stack a successor token test with its rest membership.
def token_in_list_cons_succ(
  +head: Nat,
  +rest: +List<Nat>,
  +p: Nat,
) -> {Core.token_in_list(head <> rest, Nat.add(1n, p)) == Bool.or(
    Nat.is_eq(head, Nat.add(1n, p)),
    Core.token_in_list(rest, Nat.add(1n, p)),
  ) : Bool}:
  {==}

# The appended token occurs in the token list.
def token_in_list_append_end_succ(
  +p: Nat,
  +tokens: +List<Nat>,
) -> {Core.token_in_list(Core.append_token_end(tokens, Nat.add(1n, p)), Nat.add(1n, p)) == True{} : Bool}:
  match tokens:
    case Nil{}:
      bool_or_true_left(
        Nat.is_eq(Nat.add(1n, p), Nat.add(1n, p)),
        Core.token_in_list(Nil{}, Nat.add(1n, p)),
        nat_is_eq_refl(Nat.add(1n, p)),
      )
    case (+head) <> (+rest):
      +ih = token_in_list_append_end_succ(p, rest)
      bool_or_true_right_any(
        Nat.is_eq(head, Nat.add(1n, p)),
        Core.token_in_list(Core.append_token_end(rest, Nat.add(1n, p)), Nat.add(1n, p)),
        ih,
      )

# A token on the right of a disjoint pair is absent from the left list.
def token_in_list_false_of_disjoint_member(
  +token: Nat,
  +left: +List<Nat>,
  +right: +List<Nat>,
  +hDisjoint: {Core.tokens_disjoint(left, right) == True{} : Bool},
  +hInRight: {Core.token_in_list(right, token) == True{} : Bool},
) -> {Core.token_in_list(left, token) == False{} : Bool}:
  match token:
    case 0n:
      token_in_list_zero(left)
    case 1n+p:
      match left:
        case Nil{}:
          token_in_list_nil_false(1n+p)
        case (+head) <> (+rest):
          +hNotRightHead = bool_and_true_elim_left(
            Bool.not(Core.token_in_list(right, head)),
            Core.tokens_disjoint(rest, right),
            hDisjoint,
          )
          +hRestD = bool_and_true_elim_right(
            Bool.not(Core.token_in_list(right, head)),
            Core.tokens_disjoint(rest, right),
            hDisjoint,
          )
          +hRightHeadFalse = bool_false_of_not_true(Core.token_in_list(right, head), hNotRightHead)
          +hCons = token_in_list_cons_succ(head, rest, p)
          with_bool(
            {Core.token_in_list(head <> rest, 1n+p) == False{} : Bool},
            Nat.is_eq(head, 1n+p),
            +hEqTrue =>
              +eqHead = nat_eq_of_is_eq(head, 1n+p, hEqTrue)
              +hInHead = Equal.trans(
                Bool,
                Core.token_in_list(right, head),
                Core.token_in_list(right, 1n+p),
                True{},
                Equal.cong(Nat, Bool, x => Core.token_in_list(right, x), head, 1n+p, eqHead),
                hInRight,
              )
              +hClash = Equal.trans(
                Bool,
                True{},
                Core.token_in_list(right, head),
                False{},
                Equal.sym(Bool, Core.token_in_list(right, head), True{}, hInHead),
                hRightHeadFalse,
              )
              Empty.absurd(
                {Core.token_in_list(head <> rest, 1n+p) == False{} : Bool},
                no_true_false(hClash),
              ),
            +hEqFalse =>
              +hRestFalse = token_in_list_false_of_disjoint_member(1n+p, rest, right, hRestD, hInRight)
              +hOrFalse = bool_or_false_both(
                Nat.is_eq(head, 1n+p),
                Core.token_in_list(rest, 1n+p),
                hEqFalse,
                hRestFalse,
              )
              Equal.trans(
                Bool,
                Core.token_in_list(head <> rest, 1n+p),
                Bool.or(Nat.is_eq(head, 1n+p), Core.token_in_list(rest, 1n+p)),
                False{},
                hCons,
                hOrFalse,
              ),
          )

# Binding assignments avoid the tokens already blocked.
def binding_assignments_disjoint(
  +candidates: +List<Nat>,
  +parameters: +List<Core.Parameter>,
  +blocked: +List<Nat>,
) -> {Core.tokens_disjoint(Core.binding_assignments(candidates, parameters, blocked), blocked) == True{} : Bool}:
  match parameters:
    case Nil{}:
      {==}
    case Core.NamedParameter{_} <> (+rest):
      binding_assignments_disjoint(candidates, rest, blocked)
    case Core.BindingParameter{} <> (+rest):
      +chosen = Core.first_free_token(candidates, blocked)
      +blockedNext = Core.append_token_end(blocked, chosen)
      +ih = binding_assignments_disjoint(candidates, rest, blockedNext)
      +hRest = tokens_disjoint_of_superset(
        Core.binding_assignments(candidates, rest, blockedNext),
        blocked,
        single_token(chosen),
        ih,
      )
      +hAbsent = first_free_token_absent(candidates, blocked)
      +hNot = bool_not_false_true(Core.token_in_list(blocked, chosen), hAbsent)
      bool_and_true_intro(
        Bool.not(Core.token_in_list(blocked, chosen)),
        Core.tokens_disjoint(Core.binding_assignments(candidates, rest, blockedNext), blocked),
        hNot,
        hRest,
      )

# A nonzero chosen token steps the distinctness invariant.
def binding_assignments_distinct_step(
  +chosen: Nat,
  +blocked: +List<Nat>,
  +restList: +List<Nat>,
  +hDist: {Core.tokens_distinct(restList) == True{} : Bool},
  +hDisj: {Core.tokens_disjoint(restList, Core.append_token_end(blocked, chosen)) == True{} : Bool},
) -> {Core.tokens_distinct(chosen <> restList) == True{} : Bool}:
  match chosen:
    case 0n:
      +hZero = token_in_list_zero(restList)
      bool_and_true_intro(
        Bool.not(Core.token_in_list(restList, 0n)),
        Core.tokens_distinct(restList),
        bool_not_false_true(Core.token_in_list(restList, 0n), hZero),
        hDist,
      )
    case 1n+p:
      +hInBlocked = token_in_list_append_end_succ(p, blocked)
      +hRestFalse = token_in_list_false_of_disjoint_member(
        Nat.add(1n, p),
        restList,
        Core.append_token_end(blocked, Nat.add(1n, p)),
        hDisj,
        hInBlocked,
      )
      bool_and_true_intro(
        Bool.not(Core.token_in_list(restList, Nat.add(1n, p))),
        Core.tokens_distinct(restList),
        bool_not_false_true(Core.token_in_list(restList, Nat.add(1n, p)), hRestFalse),
        hDist,
      )

# Binding assignments are pairwise distinct.
def binding_assignments_distinct(
  +candidates: +List<Nat>,
  +parameters: +List<Core.Parameter>,
  +blocked: +List<Nat>,
) -> {Core.tokens_distinct(Core.binding_assignments(candidates, parameters, blocked)) == True{} : Bool}:
  match parameters:
    case Nil{}:
      {==}
    case Core.NamedParameter{_} <> (+rest):
      binding_assignments_distinct(candidates, rest, blocked)
    case Core.BindingParameter{} <> (+rest):
      +chosen = Core.first_free_token(candidates, blocked)
      +blockedNext = Core.append_token_end(blocked, chosen)
      +hDist = binding_assignments_distinct(candidates, rest, blockedNext)
      +hDisj = binding_assignments_disjoint(candidates, rest, blockedNext)
      binding_assignments_distinct_step(
        chosen,
        blocked,
        Core.binding_assignments(candidates, rest, blockedNext),
        hDist,
        hDisj,
      )

# The token at a binding index is absent from the blocked tokens before it.
def binding_assignments_absent(
  +parameters: +List<Core.Parameter>,
  +index: Nat,
  +candidates: +List<Nat>,
  +blocked: +List<Nat>,
) -> {Core.token_in_list(
    Core.concat_tokens(blocked, Core.take_tokens(index, Core.binding_assignments(candidates, parameters, blocked))),
    Core.nat_at_list(Core.binding_assignments(candidates, parameters, blocked), index),
  ) == False{} : Bool}:
  match parameters:
    case Nil{}:
      token_in_list_zero(
        Core.concat_tokens(blocked, Core.take_tokens(index, Core.binding_assignments(candidates, Nil{}, blocked))),
      )
    case Core.NamedParameter{_} <> (+rest):
      binding_assignments_absent(rest, index, candidates, blocked)
    case Core.BindingParameter{} <> (+rest):
      match index:
        case 0n:
          +chosen = Core.first_free_token(candidates, blocked)
          +hAbsent = first_free_token_absent(candidates, blocked)
          +hNil = concat_tokens_nil_right(blocked)
          +hCong = Equal.cong(
            +List<Nat>,
            Bool,
            xs => Core.token_in_list(xs, chosen),
            Core.concat_tokens(blocked, Nil{}),
            blocked,
            hNil,
          )
          Equal.trans(
            Bool,
            Core.token_in_list(Core.concat_tokens(blocked, Nil{}), chosen),
            Core.token_in_list(blocked, chosen),
            False{},
            hCong,
            hAbsent,
          )
        case 1n+p:
          +chosen = Core.first_free_token(candidates, blocked)
          +blockedNext = Core.append_token_end(blocked, chosen)
          +restA = Core.binding_assignments(candidates, rest, blockedNext)
          +takeP = Core.take_tokens(p, restA)
          +ih = binding_assignments_absent(rest, p, candidates, blockedNext)
          +hAssoc = concat_tokens_assoc(blocked, single_token(chosen), takeP)
          +hToken = Core.nat_at_list(restA, p)
          +hCong = Equal.cong(
            +List<Nat>,
            Bool,
            xs => Core.token_in_list(xs, hToken),
            Core.concat_tokens(blockedNext, takeP),
            Core.concat_tokens(blocked, chosen <> takeP),
            hAssoc,
          )
          Equal.trans(
            Bool,
            Core.token_in_list(Core.concat_tokens(blocked, chosen <> takeP), hToken),
            Core.token_in_list(Core.concat_tokens(blockedNext, takeP), hToken),
            False{},
            Equal.sym(
              Bool,
              Core.token_in_list(Core.concat_tokens(blockedNext, takeP), hToken),
              Core.token_in_list(Core.concat_tokens(blocked, chosen <> takeP), hToken),
              hCong,
            ),
            ih,
          )

# Candidate token at any index is absent from the tokens blocked before it.
def binding_rename_candidate_absent(
  +request: Core.RenameRequest,
  +index: Nat,
) -> {Core.token_in_list(
    Core.blocked_tokens_before(request, index),
    Core.binding_rename_at(request, index),
  ) == False{} : Bool}:
  match request:
    case Core.RenameRequest{+parameters, +candidates}:
      +named = Core.named_tokens_from(parameters)
      binding_assignments_absent(parameters, index, candidates, named)

# Rename tokens are disjoint from the named parameter tokens.
def binding_rename_disjoint_named(
  +request: Core.RenameRequest,
) -> {Core.tokens_disjoint(Core.binding_rename_tokens(request), Core.named_tokens(request)) == True{} : Bool}:
  match request:
    case Core.RenameRequest{+parameters, +candidates}:
      +named = Core.named_tokens_from(parameters)
      binding_assignments_disjoint(candidates, parameters, named)

# Rename tokens are pairwise distinct.
def binding_rename_distinct(
  +request: Core.RenameRequest,
) -> {Core.tokens_distinct(Core.binding_rename_tokens(request)) == True{} : Bool}:
  match request:
    case Core.RenameRequest{+parameters, +candidates}:
      +named = Core.named_tokens_from(parameters)
      binding_assignments_distinct(candidates, parameters, named)

# Extract the action list from a walk result.
def walk_actions(+walk: Core.WalkResult) -> +List<Core.CutAction>:
  match walk:
    case Core.WalkResult{+actions, _, _}:
      actions

# Extract the final cursor from a walk result.
def walk_cursor(walk: Core.WalkResult) -> Nat:
  match walk:
    case Core.WalkResult{_, +cursor, _}:
      cursor

# Extract the final omit-next-gap flag from a walk result.
def walk_omit(walk: Core.WalkResult) -> Bool:
  match walk:
    case Core.WalkResult{_, _, +omit}:
      omit

# Selecting the true branch of a deferred Bool.
def select_bool_eq_true(
  t: Unit -> Bool,
  f: Unit -> Bool,
  which: Bool,
  h: {which == True{} : Bool},
) -> {Core.select_bool(t, f, which) == t(Unit{}) : Bool}:
  match which:
    case True{}:
      {==}
    case False{}:
      Empty.absurd(
        {Core.select_bool(t, f, False{}) == t(Unit{}) : Bool},
        no_false_true(h),
      )

# Selecting the true branch of a deferred Nat.
def select_nat_eq_true(
  t: Unit -> Nat,
  f: Unit -> Nat,
  which: Bool,
  h: {which == True{} : Bool},
) -> {Core.select_nat(t, f, which) == t(Unit{}) : Nat}:
  match which:
    case True{}:
      {==}
    case False{}:
      Empty.absurd(
        {Core.select_nat(t, f, False{}) == t(Unit{}) : Nat},
        no_false_true(h),
      )

# Eliminate a deferred WalkResult selection into a Nat property.
def select_walk_nat_elim(
  R: Core.WalkResult -> Nat,
  t: Unit -> Core.WalkResult,
  f: Unit -> Core.WalkResult,
  which: Bool,
  expected: Nat,
  ht: ({which == True{} : Bool}) -> {R(t(Unit{})) == expected : Nat},
  hf: ({which == False{} : Bool}) -> {R(f(Unit{})) == expected : Nat},
) -> {R(Core.select_walk(t, f, which)) == expected : Nat}:
  match which:
    case True{}:
      ht({==})
    case False{}:
      hf({==})

# Eliminate a deferred WalkResult selection into a Bool property.
def select_walk_bool_elim(
  R: Core.WalkResult -> Bool,
  t: Unit -> Core.WalkResult,
  f: Unit -> Core.WalkResult,
  which: Bool,
  expected: Bool,
  ht: ({which == True{} : Bool}) -> {R(t(Unit{})) == expected : Bool},
  hf: ({which == False{} : Bool}) -> {R(f(Unit{})) == expected : Bool},
) -> {R(Core.select_walk(t, f, which)) == expected : Bool}:
  match which:
    case True{}:
      ht({==})
    case False{}:
      hf({==})

# A child start below the cursor leaves the cursor unchanged.
def cursor_after_place_true(
  +cursor: Nat,
  +start: Nat,
  +end: Nat,
  h: {Nat.is_lt(start, cursor) == True{} : Bool},
) -> {Core.cursor_after_place(cursor, start, end) == cursor : Nat}:
  select_nat_eq_true(u => cursor, u => Core.cutting_nat_max(cursor, end), Nat.is_lt(start, cursor), h)

# A child start below the cursor leaves omit-next-gap unchanged.
def omit_after_place_true(
  +omit: Bool,
  +skip: Bool,
  +cursor: Nat,
  +start: Nat,
  h: {Nat.is_lt(start, cursor) == True{} : Bool},
) -> {Core.omit_after_place(omit, skip, cursor, start) == omit : Bool}:
  select_bool_eq_true(u => omit, u => skip, Nat.is_lt(start, cursor), h)

# Prepending a child action keeps the suffix cursor.
def prepend_walk_cursor(
  +cursor: Nat,
  +start: Nat,
  +index: Nat,
  +anonymous: Nat,
  +tail: Core.WalkResult,
  has_gap: Bool,
) -> {walk_cursor(Core.prepend_walk(cursor, start, index, anonymous, tail, has_gap)) == walk_cursor(tail) : Nat}:
  match tail:
    case Core.WalkResult{+tailActions, +finalCursor, +finalOmit}:
      match has_gap:
        case True{}:
          {==}
        case False{}:
          {==}

# Prepending a child action keeps the suffix omit flag.
def prepend_walk_omit(
  +cursor: Nat,
  +start: Nat,
  +index: Nat,
  +anonymous: Nat,
  +tail: Core.WalkResult,
  has_gap: Bool,
) -> {walk_omit(Core.prepend_walk(cursor, start, index, anonymous, tail, has_gap)) == walk_omit(tail) : Bool}:
  match tail:
    case Core.WalkResult{+tailActions, +finalCursor, +finalOmit}:
      match has_gap:
        case True{}:
          {==}
        case False{}:
          {==}

# Finishing a walk keeps the cursor.
def finish_walk_cursor(
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
  trailing: Bool,
) -> {walk_cursor(Core.finish_walk(cursor, omit, node_end, trailing)) == cursor : Nat}:
  match trailing:
    case True{}:
      {==}
    case False{}:
      {==}

# Finishing a walk keeps the omit flag.
def finish_walk_omit(
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
  trailing: Bool,
) -> {walk_omit(Core.finish_walk(cursor, omit, node_end, trailing)) == omit : Bool}:
  match trailing:
    case True{}:
      {==}
    case False{}:
      {==}

# The final cursor of a plan is the walk's cursor.
def plan_final_cursor_of_walk(
  +walk: Core.WalkResult,
  +node_end: Nat,
) -> {Core.plan_final_cursor(Core.plan_from_walk(walk, node_end)) == walk_cursor(walk) : Nat}:
  match walk:
    case Core.WalkResult{+actions, +cursor, +omit}:
      {==}

# The final omit flag of a plan is the walk's omit flag.
def plan_final_omit_of_walk(
  +walk: Core.WalkResult,
  +node_end: Nat,
) -> {Core.plan_final_omit(Core.plan_from_walk(walk, node_end)) == walk_omit(walk) : Bool}:
  match walk:
    case Core.WalkResult{+actions, +cursor, +omit}:
      {==}

# The cut walk's final cursor matches the cursor helper over all events.
def cut_walk_cursor_matches(
  +events: +List<Core.CutEvent>,
  +index: Nat,
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
) -> {walk_cursor(Core.cut_walk(events, index, cursor, omit, node_end)) == Core.cursor_before_loop(
    Core.events_count(events),
    cursor,
    events,
  ) : Nat}:
  match events:
    case Nil{}:
      finish_walk_cursor(
        cursor,
        omit,
        node_end,
        Bool.and(Bool.not(omit), Nat.is_lt(cursor, node_end)),
      )
    case (+event) <> (+rest):
      match event:
        case Core.SkipJSDoc{+end}:
          cut_walk_cursor_matches(rest, Nat.add(1n, index), Core.cutting_nat_max(cursor, end), True{}, node_end)
        case Core.PlaceChild{+start, +end, +skip, +anonymous}:
          +restCount = Core.events_count(rest)
          +nextIndex = Nat.add(1n, index)
          +nextCursor = Core.cursor_after_place(cursor, start, end)
          +nextOmit = Core.omit_after_place(omit, skip, cursor, start)
          +expected = Core.cursor_before_loop(restCount, nextCursor, rest)
          select_walk_nat_elim(
            walk_cursor,
            u => Core.cut_walk(rest, nextIndex, cursor, omit, node_end),
            u => Core.prepend_walk(
              cursor,
              start,
              index,
              anonymous,
              Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
              Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
            ),
            Nat.is_lt(start, cursor),
            expected,
            +hTrue =>
              +ih = cut_walk_cursor_matches(rest, nextIndex, cursor, omit, node_end)
              +hCur = cursor_after_place_true(cursor, start, end, hTrue)
              +hLoop = Equal.cong(
                Nat,
                Nat,
                x => Core.cursor_before_loop(restCount, x, rest),
                nextCursor,
                cursor,
                hCur,
              )
              Equal.trans(
                Nat,
                walk_cursor(Core.cut_walk(rest, nextIndex, cursor, omit, node_end)),
                Core.cursor_before_loop(restCount, cursor, rest),
                expected,
                ih,
                Equal.sym(
                  Nat,
                  expected,
                  Core.cursor_before_loop(restCount, cursor, rest),
                  hLoop,
                ),
              ),
            hFalse =>
              +ih = cut_walk_cursor_matches(rest, nextIndex, nextCursor, nextOmit, node_end)
              +hPre = prepend_walk_cursor(
                cursor,
                start,
                index,
                anonymous,
                Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
                Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
              )
              Equal.trans(
                Nat,
                walk_cursor(Core.prepend_walk(
                  cursor,
                  start,
                  index,
                  anonymous,
                  Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
                  Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
                )),
                walk_cursor(Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end)),
                expected,
                hPre,
                ih,
              ),
          )

# The cut walk's final omit flag matches the omit helper over all events.
def cut_walk_omit_matches(
  +events: +List<Core.CutEvent>,
  +index: Nat,
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
) -> {walk_omit(Core.cut_walk(events, index, cursor, omit, node_end)) == Core.omit_before_loop(
    Core.events_count(events),
    cursor,
    omit,
    events,
  ) : Bool}:
  match events:
    case Nil{}:
      finish_walk_omit(
        cursor,
        omit,
        node_end,
        Bool.and(Bool.not(omit), Nat.is_lt(cursor, node_end)),
      )
    case (+event) <> (+rest):
      match event:
        case Core.SkipJSDoc{+end}:
          cut_walk_omit_matches(rest, Nat.add(1n, index), Core.cutting_nat_max(cursor, end), True{}, node_end)
        case Core.PlaceChild{+start, +end, +skip, +anonymous}:
          +restCount = Core.events_count(rest)
          +nextIndex = Nat.add(1n, index)
          +nextCursor = Core.cursor_after_place(cursor, start, end)
          +nextOmit = Core.omit_after_place(omit, skip, cursor, start)
          +expected = Core.omit_before_loop(restCount, nextCursor, nextOmit, rest)
          select_walk_bool_elim(
            walk_omit,
            u => Core.cut_walk(rest, nextIndex, cursor, omit, node_end),
            u => Core.prepend_walk(
              cursor,
              start,
              index,
              anonymous,
              Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
              Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
            ),
            Nat.is_lt(start, cursor),
            expected,
            +hTrue =>
              +ih = cut_walk_omit_matches(rest, nextIndex, cursor, omit, node_end)
              +hCur = cursor_after_place_true(cursor, start, end, hTrue)
              +hOmit = omit_after_place_true(omit, skip, cursor, start, hTrue)
              +hCurLoop = Equal.cong(
                Nat,
                Bool,
                x => Core.omit_before_loop(restCount, x, nextOmit, rest),
                nextCursor,
                cursor,
                hCur,
              )
              +hOmitLoop = Equal.cong(
                Bool,
                Bool,
                y => Core.omit_before_loop(restCount, cursor, y, rest),
                nextOmit,
                omit,
                hOmit,
              )
              +hExpected = Equal.trans(
                Bool,
                expected,
                Core.omit_before_loop(restCount, cursor, nextOmit, rest),
                Core.omit_before_loop(restCount, cursor, omit, rest),
                hCurLoop,
                hOmitLoop,
              )
              Equal.trans(
                Bool,
                walk_omit(Core.cut_walk(rest, nextIndex, cursor, omit, node_end)),
                Core.omit_before_loop(restCount, cursor, omit, rest),
                expected,
                ih,
                Equal.sym(
                  Bool,
                  expected,
                  Core.omit_before_loop(restCount, cursor, omit, rest),
                  hExpected,
                ),
              ),
            hFalse =>
              +ih = cut_walk_omit_matches(rest, nextIndex, nextCursor, nextOmit, node_end)
              +hPre = prepend_walk_omit(
                cursor,
                start,
                index,
                anonymous,
                Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
                Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
              )
              Equal.trans(
                Bool,
                walk_omit(Core.prepend_walk(
                  cursor,
                  start,
                  index,
                  anonymous,
                  Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
                  Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
                )),
                walk_omit(Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end)),
                expected,
                hPre,
                ih,
              ),
          )

# Plan final cursor matches cursor_before_event at the end.
def cut_plan_final_cursor_matches(
  +start: Nat,
  +end: Nat,
  +events: +List<Core.CutEvent>,
) -> {Core.plan_final_cursor(Core.cut_plan(start, end, events)) == Core.cursor_before_event(
    start,
    events,
    Core.events_count(events),
  ) : Nat}:
  +hPlan = plan_final_cursor_of_walk(Core.cut_walk(events, 0n, start, False{}, end), end)
  +hWalk = cut_walk_cursor_matches(events, 0n, start, False{}, end)
  Equal.trans(
    Nat,
    Core.plan_final_cursor(Core.cut_plan(start, end, events)),
    walk_cursor(Core.cut_walk(events, 0n, start, False{}, end)),
    Core.cursor_before_loop(Core.events_count(events), start, events),
    hPlan,
    hWalk,
  )

# Plan final omit flag matches omit_before_event at the end.
def cut_plan_final_omit_matches(
  +start: Nat,
  +end: Nat,
  +events: +List<Core.CutEvent>,
) -> {Core.plan_final_omit(Core.cut_plan(start, end, events)) == Core.omit_before_event(
    start,
    events,
    Core.events_count(events),
  ) : Bool}:
  +hPlan = plan_final_omit_of_walk(Core.cut_walk(events, 0n, start, False{}, end), end)
  +hWalk = cut_walk_omit_matches(events, 0n, start, False{}, end)
  Equal.trans(
    Bool,
    Core.plan_final_omit(Core.cut_plan(start, end, events)),
    walk_omit(Core.cut_walk(events, 0n, start, False{}, end)),
    Core.omit_before_loop(Core.events_count(events), start, False{}, events),
    hPlan,
    hWalk,
  )

# A plan's placed events are its walk's placed events.
def plan_placed_events_of_walk(
  +walk: Core.WalkResult,
  +node_end: Nat,
) -> {Core.plan_placed_events(Core.plan_from_walk(walk, node_end)) == Core.placed_events_of(walk_actions(walk)) : +List<Nat>}:
  match walk:
    case Core.WalkResult{+actions, +cursor, +omit}:
      {==}

# Prepending a child action places the current index before the suffix events.
def prepend_walk_placed_events(
  +cursor: Nat,
  +start: Nat,
  +index: Nat,
  +anonymous: Nat,
  +tail: Core.WalkResult,
  has_gap: Bool,
) -> {Core.placed_events_of(walk_actions(Core.prepend_walk(cursor, start, index, anonymous, tail, has_gap))) == index <> Core.placed_events_of(
    walk_actions(tail),
  ) : +List<Nat>}:
  match tail:
    case Core.WalkResult{+tailActions, +finalCursor, +finalOmit}:
      match has_gap:
        case True{}:
          {==}
        case False{}:
          {==}

# A finished walk has no placed events.
def finish_walk_placed_ordered_from(
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
  +trailing: Bool,
  +previous: Nat,
) -> {Core.tokens_ordered_from(
    Core.placed_events_of(walk_actions(Core.finish_walk(cursor, omit, node_end, trailing))),
    previous,
  ) == True{} : Bool}:
  match trailing:
    case True{}:
      {==}
    case False{}:
      {==}

# A finished walk has no placed events.
def finish_walk_placed_ordered(
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
  +trailing: Bool,
) -> {Core.tokens_ordered(
    Core.placed_events_of(walk_actions(Core.finish_walk(cursor, omit, node_end, trailing))),
  ) == True{} : Bool}:
  match trailing:
    case True{}:
      {==}
    case False{}:
      {==}

# Placed event indices of a walk are strictly ascending beyond `previous`.
def cut_walk_placed_ordered_from(
  +events: +List<Core.CutEvent>,
  +index: Nat,
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
  +previous: Nat,
  +hPrev: {Nat.is_lt(previous, index) == True{} : Bool},
) -> {Core.tokens_ordered_from(
    Core.placed_events_of(walk_actions(Core.cut_walk(events, index, cursor, omit, node_end))),
    previous,
  ) == True{} : Bool}:
  match events:
    case Nil{}:
      finish_walk_placed_ordered_from(
        cursor,
        omit,
        node_end,
        Bool.and(Bool.not(omit), Nat.is_lt(cursor, node_end)),
        previous,
      )
    case (+event) <> (+rest):
      match event:
        case Core.SkipJSDoc{+end}:
          cut_walk_placed_ordered_from(
            rest,
            Nat.add(1n, index),
            Core.cutting_nat_max(cursor, end),
            True{},
            node_end,
            previous,
            nat_lt_succ_right(previous, index, hPrev),
          )
        case Core.PlaceChild{+start, +end, +skip, +anonymous}:
          +restCount = Core.events_count(rest)
          +nextIndex = Nat.add(1n, index)
          +nextCursor = Core.cursor_after_place(cursor, start, end)
          +nextOmit = Core.omit_after_place(omit, skip, cursor, start)
          select_walk_bool_elim(
            w => Core.tokens_ordered_from(Core.placed_events_of(walk_actions(w)), previous),
            u => Core.cut_walk(rest, nextIndex, cursor, omit, node_end),
            u => Core.prepend_walk(
              cursor,
              start,
              index,
              anonymous,
              Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
              Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
            ),
            Nat.is_lt(start, cursor),
            True{},
            hTrue =>
              cut_walk_placed_ordered_from(
                rest,
                nextIndex,
                cursor,
                omit,
                node_end,
                previous,
                nat_lt_succ_right(previous, index, hPrev),
              ),
            hFalse =>
              +tail = Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end)
              +hPrepend = prepend_walk_placed_events(
                cursor,
                start,
                index,
                anonymous,
                tail,
                Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
              )
              +hTail = cut_walk_placed_ordered_from(
                rest,
                nextIndex,
                nextCursor,
                nextOmit,
                node_end,
                index,
                nat_lt_succ(index),
              )
              +hAnd = bool_and_true_intro(
                Nat.is_lt(previous, index),
                Core.tokens_ordered_from(Core.placed_events_of(walk_actions(tail)), index),
                hPrev,
                hTail,
              )
              +hCong = Equal.cong(
                +List<Nat>,
                Bool,
                xs => Core.tokens_ordered_from(xs, previous),
                Core.placed_events_of(walk_actions(Core.prepend_walk(
                  cursor,
                  start,
                  index,
                  anonymous,
                  tail,
                  Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
                ))),
                index <> Core.placed_events_of(walk_actions(tail)),
                hPrepend,
              )
              Equal.trans(
                Bool,
                Core.tokens_ordered_from(
                  Core.placed_events_of(walk_actions(Core.prepend_walk(
                    cursor,
                    start,
                    index,
                    anonymous,
                    tail,
                    Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
                  ))),
                  previous,
                ),
                Core.tokens_ordered_from(
                  index <> Core.placed_events_of(walk_actions(tail)),
                  previous,
                ),
                True{},
                hCong,
                hAnd,
              ),
          )

# Placed event indices of a walk are strictly ascending.
def cut_walk_placed_ordered(
  +events: +List<Core.CutEvent>,
  +index: Nat,
  +cursor: Nat,
  +omit: Bool,
  +node_end: Nat,
) -> {Core.tokens_ordered(
    Core.placed_events_of(walk_actions(Core.cut_walk(events, index, cursor, omit, node_end))),
  ) == True{} : Bool}:
  match events:
    case Nil{}:
      finish_walk_placed_ordered(
        cursor,
        omit,
        node_end,
        Bool.and(Bool.not(omit), Nat.is_lt(cursor, node_end)),
      )
    case (+event) <> (+rest):
      match event:
        case Core.SkipJSDoc{+end}:
          cut_walk_placed_ordered(
            rest,
            Nat.add(1n, index),
            Core.cutting_nat_max(cursor, end),
            True{},
            node_end,
          )
        case Core.PlaceChild{+start, +end, +skip, +anonymous}:
          +nextIndex = Nat.add(1n, index)
          +nextCursor = Core.cursor_after_place(cursor, start, end)
          +nextOmit = Core.omit_after_place(omit, skip, cursor, start)
          select_walk_bool_elim(
            w => Core.tokens_ordered(Core.placed_events_of(walk_actions(w))),
            u => Core.cut_walk(rest, nextIndex, cursor, omit, node_end),
            u => Core.prepend_walk(
              cursor,
              start,
              index,
              anonymous,
              Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end),
              Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
            ),
            Nat.is_lt(start, cursor),
            True{},
            hTrue =>
              cut_walk_placed_ordered(rest, nextIndex, cursor, omit, node_end),
            hFalse =>
              +tail = Core.cut_walk(rest, nextIndex, nextCursor, nextOmit, node_end)
              +hPrepend = prepend_walk_placed_events(
                cursor,
                start,
                index,
                anonymous,
                tail,
                Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
              )
              +hBound = cut_walk_placed_ordered_from(
                rest,
                nextIndex,
                nextCursor,
                nextOmit,
                node_end,
                index,
                nat_lt_succ(index),
              )
              +hCong = Equal.cong(
                +List<Nat>,
                Bool,
                xs => Core.tokens_ordered(xs),
                Core.placed_events_of(walk_actions(Core.prepend_walk(
                  cursor,
                  start,
                  index,
                  anonymous,
                  tail,
                  Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
                ))),
                index <> Core.placed_events_of(walk_actions(tail)),
                hPrepend,
              )
              Equal.trans(
                Bool,
                Core.tokens_ordered(Core.placed_events_of(walk_actions(Core.prepend_walk(
                  cursor,
                  start,
                  index,
                  anonymous,
                  tail,
                  Bool.and(Bool.not(omit), Nat.is_lt(cursor, start)),
                )))),
                Core.tokens_ordered(index <> Core.placed_events_of(walk_actions(tail))),
                True{},
                hCong,
                hBound,
              ),
          )

# The cut plan's placed event indices are strictly ascending.
def cut_plan_placed_ordered(
  +start: Nat,
  +end: Nat,
  +events: +List<Core.CutEvent>,
) -> {Core.tokens_ordered(Core.plan_placed_events(Core.cut_plan(start, end, events))) == True{} : Bool}:
  +hPlan = plan_placed_events_of_walk(Core.cut_walk(events, 0n, start, False{}, end), end)
  +hWalk = cut_walk_placed_ordered(events, 0n, start, False{}, end)
  +hCong = Equal.cong(
    +List<Nat>,
    Bool,
    xs => Core.tokens_ordered(xs),
    Core.plan_placed_events(Core.cut_plan(start, end, events)),
    Core.placed_events_of(walk_actions(Core.cut_walk(events, 0n, start, False{}, end))),
    hPlan,
  )
  Equal.trans(
    Bool,
    Core.tokens_ordered(Core.plan_placed_events(Core.cut_plan(start, end, events))),
    Core.tokens_ordered(Core.placed_events_of(walk_actions(Core.cut_walk(events, 0n, start, False{}, end)))),
    True{},
    hCong,
    hWalk,
  )
