import Base
import Core.bend as Core

# Proof helpers independent of the frozen law draft.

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

# Bool.or is true when the right operand is true, whatever the left is.
def bool_or_true_right_any(
  a: Bool,
  b: Bool,
  hb: {b == True{} : Bool},
) -> {Bool.or(a, b) == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      hb

# If the left operand is false, a true Bool.or forces the right operand true.
def bool_or_true_elim_left_false2(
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

# If p implies q, then (not p or q) is true.
def bool_imp_or(
  p: Bool,
  q: Bool,
  imp: {p == True{} : Bool} -> {q == True{} : Bool},
) -> {Bool.or(Bool.not(p), q) == True{} : Bool}:
  match p:
    case False{}:
      {==}
    case True{}:
      imp({==})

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

# a < 1 + (b + a).
def nat_lt_succ_add(
  +a: Nat,
  +b: Nat,
) -> {Nat.is_lt(a, Nat.add(1n, Nat.add(b, a))) == True{} : Bool}:
  match b:
    case 0n:
      nat_lt_succ(a)
    case 1n+q:
      nat_lt_succ_right(a, Nat.add(1n, Nat.add(q, a)), nat_lt_succ_add(a, q))

# The kept indices of any flag list are strictly ascending from `start`.
def kept_ordered_from(
  +flags: +List<Bool>,
  +previous: Nat,
  +start: Nat,
  h: {Nat.is_lt(previous, start) == True{} : Bool},
) -> {Core.indices_ordered_from(Core.kept_indices_from_flags(flags, start), previous) == True{} : Bool}:
  match flags:
    case Nil{}:
      {==}
    case True{} <> (+rest):
      +next = nat_lt_succ(start)
      bool_and_true_intro(
        Nat.is_lt(previous, start),
        Core.indices_ordered_from(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), start),
        h,
        kept_ordered_from(rest, start, Nat.add(1n, start), next),
      )
    case False{} <> (+rest):
      +next = nat_lt_succ_right(previous, start, h)
      kept_ordered_from(rest, previous, Nat.add(1n, start), next)

# A true flag at `offset` puts `start + offset` in the kept indices.
def kept_contains_of_flag(
  +flags: +List<Bool>,
  +start: Nat,
  +offset: Nat,
  h: {Core.bool_list_at(flags, offset) == True{} : Bool},
) -> {Core.contains_index(Core.kept_indices_from_flags(flags, start), Nat.add(offset, start)) == True{} : Bool}:
  match flags offset:
    case Nil{} _:
      Empty.absurd(
        {Core.contains_index(Core.kept_indices_from_flags(Nil{}, start), Nat.add(offset, start)) == True{} : Bool},
        no_false_true(h),
      )
    case True{} <> (+rest) 0n:
      bool_or_true_left(
        Nat.is_eq(start, start),
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), start),
        nat_is_eq_refl(start),
      )
    case False{} <> (+rest) 0n:
      Empty.absurd(
        {Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), start) == True{} : Bool},
        no_false_true(h),
      )
    case True{} <> (+rest) 1n+p:
      +rec = kept_contains_of_flag(rest, Nat.add(1n, start), p, h)
      +shift = nat_add_succ_shift(p, start)
      +cong = Equal.cong(
        Nat,
        Bool,
        x => Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), x),
        Nat.add(Nat.add(1n, p), start),
        Nat.add(p, Nat.add(1n, start)),
        shift,
      )
      +hTail = Equal.trans(
        Bool,
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), Nat.add(Nat.add(1n, p), start)),
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), Nat.add(p, Nat.add(1n, start))),
        True{},
        cong,
        rec,
      )
      +eqFalse = nat_is_eq_false_of_lt(start, Nat.add(Nat.add(1n, p), start), nat_lt_succ_add(start, p))
      bool_or_true_right(
        Nat.is_eq(start, Nat.add(Nat.add(1n, p), start)),
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), Nat.add(Nat.add(1n, p), start)),
        eqFalse,
        hTail,
      )
    case False{} <> (+rest) 1n+p:
      +rec = kept_contains_of_flag(rest, Nat.add(1n, start), p, h)
      +shift = nat_add_succ_shift(p, start)
      +cong = Equal.cong(
        Nat,
        Bool,
        x => Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), x),
        Nat.add(Nat.add(1n, p), start),
        Nat.add(p, Nat.add(1n, start)),
        shift,
      )
      Equal.trans(
        Bool,
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), Nat.add(Nat.add(1n, p), start)),
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), Nat.add(p, Nat.add(1n, start))),
        True{},
        cong,
        rec,
      )

# No Nat is below zero.
def nat_not_lt_zero(+n: Nat) -> {Nat.is_lt(n, 0n) == False{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      {==}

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

# The seed flag at a position equals whether the seed list contains that position's index.
def seed_flags_at(
  +remaining: Nat,
  +seeds: +List<Nat>,
  +start: Nat,
  +offset: Nat,
  +hbound: {Nat.is_lt(offset, remaining) == True{} : Bool},
) -> {Core.bool_list_at(Core.seed_flags(remaining, seeds, start), offset) == Core.contains_index(seeds, Nat.add(offset, start)) : Bool}:
  match remaining offset:
    case 0n _:
      Empty.absurd(
        {Core.bool_list_at(Core.seed_flags(0n, seeds, start), offset) == Core.contains_index(seeds, Nat.add(offset, start)) : Bool},
        nat_lt_zero_absurd(offset, hbound),
      )
    case 1n+q 0n:
      {==}
    case 1n+q 1n+p:
      +rec = seed_flags_at(q, seeds, Nat.add(1n, start), p, hbound)
      +cong = Equal.cong(
        Nat,
        Bool,
        x => Core.contains_index(seeds, x),
        Nat.add(Nat.add(1n, p), start),
        Nat.add(p, Nat.add(1n, start)),
        nat_add_succ_shift(p, start),
      )
      Equal.trans(
        Bool,
        Core.bool_list_at(Core.seed_flags(q, seeds, Nat.add(1n, start)), p),
        Core.contains_index(seeds, Nat.add(p, Nat.add(1n, start))),
        Core.contains_index(seeds, Nat.add(Nat.add(1n, p), start)),
        rec,
        Equal.sym(
          Bool,
          Core.contains_index(seeds, Nat.add(Nat.add(1n, p), start)),
          Core.contains_index(seeds, Nat.add(p, Nat.add(1n, start))),
          cong,
        ),
      )

# A seed index in range has its initial seed flag set.
def seed_flags_contains(
  +remaining: Nat,
  +seeds: +List<Nat>,
  +offset: Nat,
  +hbound: {Nat.is_lt(offset, remaining) == True{} : Bool},
  +hcontains: {Core.contains_index(seeds, offset) == True{} : Bool},
) -> {Core.bool_list_at(Core.seed_flags(remaining, seeds, 0n), offset) == True{} : Bool}:
  +eqAt = seed_flags_at(remaining, seeds, 0n, offset, hbound)
  +zero = nat_add_zero(offset)
  +cong = Equal.cong(
    Nat,
    Bool,
    x => Core.contains_index(seeds, x),
    Nat.add(offset, 0n),
    offset,
    zero,
  )
  +atOffset = Equal.trans(
    Bool,
    Core.contains_index(seeds, Nat.add(offset, 0n)),
    Core.contains_index(seeds, offset),
    True{},
    cong,
    hcontains,
  )
  Equal.trans(
    Bool,
    Core.bool_list_at(Core.seed_flags(remaining, seeds, 0n), offset),
    Core.contains_index(seeds, Nat.add(offset, 0n)),
    True{},
    eqAt,
    atOffset,
  )

# A false and a true proof for the same Bool contradict.
def absurd_false_true(
  -A: Type,
  +x: Bool,
  +hf: {x == False{} : Bool},
  +ht: {x == True{} : Bool},
) -> A:
  Empty.absurd(
    A,
    no_false_true(
      Equal.trans(
        Bool,
        False{},
        x,
        True{},
        Equal.sym(Bool, x, False{}, hf),
        ht,
      ),
    ),
  )

# A kept list contains no index below its start.
def kept_contains_false_below_start(
  +flags: +List<Bool>,
  +start: Nat,
  +index: Nat,
  +hlt: {Nat.is_lt(index, start) == True{} : Bool},
) -> {Core.contains_index(Core.kept_indices_from_flags(flags, start), index) == False{} : Bool}:
  match flags:
    case Nil{}:
      {==}
    case True{} <> (+rest):
      +eqFalse = Equal.trans(
        Bool,
        Nat.is_eq(start, index),
        Nat.is_eq(index, start),
        False{},
        nat_is_eq_comm(start, index),
        nat_is_eq_false_of_lt(index, start, hlt),
      )
      +hltNext = nat_lt_succ_right(index, start, hlt)
      bool_or_false_both(
        Nat.is_eq(start, index),
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), index),
        eqFalse,
        kept_contains_false_below_start(rest, Nat.add(1n, start), index, hltNext),
      )
    case False{} <> (+rest):
      +hltNext = nat_lt_succ_right(index, start, hlt)
      kept_contains_false_below_start(rest, Nat.add(1n, start), index, hltNext)

# Rewrite a true containment from (1 + p) + start to p + (1 + start).
def contains_shift_true(
  +tail: +List<Nat>,
  +p: Nat,
  +start: Nat,
  h: {Core.contains_index(tail, Nat.add(Nat.add(1n, p), start)) == True{} : Bool},
) -> {Core.contains_index(tail, Nat.add(p, Nat.add(1n, start))) == True{} : Bool}:
  +cong = Equal.cong(
    Nat,
    Bool,
    x => Core.contains_index(tail, x),
    Nat.add(Nat.add(1n, p), start),
    Nat.add(p, Nat.add(1n, start)),
    nat_add_succ_shift(p, start),
  )
  Equal.trans(
    Bool,
    Core.contains_index(tail, Nat.add(p, Nat.add(1n, start))),
    Core.contains_index(tail, Nat.add(Nat.add(1n, p), start)),
    True{},
    Equal.sym(
      Bool,
      Core.contains_index(tail, Nat.add(Nat.add(1n, p), start)),
      Core.contains_index(tail, Nat.add(p, Nat.add(1n, start))),
      cong,
    ),
    h,
  )

# A kept-list entry has its flag set in the flag list.
def kept_contains_flag_of_contains(
  +flags: +List<Bool>,
  +start: Nat,
  +offset: Nat,
  h: {Core.contains_index(Core.kept_indices_from_flags(flags, start), Nat.add(offset, start)) == True{} : Bool},
) -> {Core.bool_list_at(flags, offset) == True{} : Bool}:
  match flags offset:
    case Nil{} _:
      Empty.absurd(
        {Core.bool_list_at(Nil{}, offset) == True{} : Bool},
        no_false_true(h),
      )
    case True{} <> (+rest) 0n:
      {==}
    case False{} <> (+rest) 0n:
      +f = kept_contains_false_below_start(rest, Nat.add(1n, start), start, nat_lt_succ(start))
      +conflict = Equal.trans(
        Bool,
        True{},
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), start),
        False{},
        Equal.sym(
          Bool,
          Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), start),
          True{},
          h,
        ),
        f,
      )
      Empty.absurd({Core.bool_list_at(False{} <> rest, 0n) == True{} : Bool}, no_true_false(conflict))
    case True{} <> (+rest) 1n+p:
      +eqFalse = nat_is_eq_false_of_lt(
        start,
        Nat.add(Nat.add(1n, p), start),
        nat_lt_succ_add(start, p),
      )
      +hTailLeft = bool_or_true_elim_left_false(
        Nat.is_eq(start, Nat.add(Nat.add(1n, p), start)),
        Core.contains_index(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), Nat.add(Nat.add(1n, p), start)),
        eqFalse,
        h,
      )
      +hTail = contains_shift_true(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), p, start, hTailLeft)
      kept_contains_flag_of_contains(rest, Nat.add(1n, start), p, hTail)
    case False{} <> (+rest) 1n+p:
      +hTail = contains_shift_true(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), p, start, h)
      kept_contains_flag_of_contains(rest, Nat.add(1n, start), p, hTail)

# The flags and queue inside a closure work state.
def closure_state_flags(+state: Core.ClosureState) -> +List<Bool>:
  match state:
    case Core.ClosureState{+flags, _}:
      flags

# Setting one flag true keeps every other true flag true.
def bool_list_set_true_keeps_true(
  +flags: +List<Bool>,
  +setIndex: Nat,
  +watchIndex: Nat,
  h: {Core.bool_list_at(flags, watchIndex) == True{} : Bool},
) -> {Core.bool_list_at(Core.bool_list_set_true(flags, setIndex), watchIndex) == True{} : Bool}:
  match flags setIndex watchIndex:
    case Nil{} _ _:
      h
    case _ <> (+rest) 0n 0n:
      {==}
    case _ <> (+rest) 0n 1n+q:
      h
    case _ <> (+rest) 1n+s 0n:
      h
    case _ <> (+rest) 1n+s 1n+q:
      bool_list_set_true_keeps_true(rest, s, q, h)

# Adding one target keeps every other true flag true.
def add_target_step_preserves(
  +eligible: Bool,
  +target: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  h: {Core.bool_list_at(closure_state_flags(state), watchIndex) == True{} : Bool},
) -> {Core.bool_list_at(closure_state_flags(Core.add_target_step(eligible, target, state)), watchIndex) == True{} : Bool}:
  match eligible:
    case True{}:
      match state:
        case Core.ClosureState{+flags, +queue}:
          bool_list_set_true_keeps_true(flags, target, watchIndex, h)
    case False{}:
      h

# Adding all mentions of one node keeps every true flag true.
def add_targets_preserves(
  +targets: +List<Nat>,
  +n: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  h: {Core.bool_list_at(closure_state_flags(state), watchIndex) == True{} : Bool},
) -> {Core.bool_list_at(closure_state_flags(Core.add_targets(targets, n, state)), watchIndex) == True{} : Bool}:
  match targets:
    case Nil{}:
      h
    case (+target) <> (+rest):
      match state:
        case Core.ClosureState{+flags, +queue}:
          +eligible = Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(flags, target)))
          +nextState = Core.add_target_step(eligible, target, Core.ClosureState{flags, queue})
          +nextH = add_target_step_preserves(
            eligible,
            target,
            Core.ClosureState{flags, queue},
            watchIndex,
            h,
          )
          add_targets_preserves(rest, n, nextState, watchIndex, nextH)

# Every valid position of all_true_flags is true.
def all_true_flags_at_bound(
  +remaining: Nat,
  +offset: Nat,
  +hbound: {Nat.is_lt(offset, remaining) == True{} : Bool},
) -> {Core.bool_list_at(Core.all_true_flags(remaining), offset) == True{} : Bool}:
  match remaining offset:
    case 0n _:
      Empty.absurd(
        {Core.bool_list_at(Core.all_true_flags(0n), offset) == True{} : Bool},
        nat_lt_zero_absurd(offset, hbound),
      )
    case 1n+p 0n:
      {==}
    case 1n+p 1n+q:
      all_true_flags_at_bound(p, q, hbound)

# Processing the queue keeps every initially true flag true.
def process_queue_preserves(
  +fuel: Nat,
  +n: Nat,
  +table: +List<+List<Nat>>,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  +hbound: {Nat.is_lt(watchIndex, n) == True{} : Bool},
  h: {Core.bool_list_at(closure_state_flags(state), watchIndex) == True{} : Bool},
) -> {Core.bool_list_at(Core.process_queue(fuel, n, table, state), watchIndex) == True{} : Bool}:
  match fuel:
    case 0n:
      all_true_flags_at_bound(n, watchIndex, hbound)
    case 1n+p:
      match state:
        case Core.ClosureState{+flags, +queue}:
          match queue:
            case Nil{}:
              h
            case (+index) <> (+rest):
              +nextState = Core.add_targets(
                Core.mention_table_at(table, index),
                n,
                Core.ClosureState{flags, rest},
              )
              +nextH = add_targets_preserves(
                Core.mention_table_at(table, index),
                n,
                Core.ClosureState{flags, rest},
                watchIndex,
                h,
              )
              process_queue_preserves(p, n, table, nextState, watchIndex, hbound, nextH)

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

# Whether every target in the list has its flag true.
def mentions_true_in_flags(+targets: +List<Nat>, +flags: +List<Bool>) -> Bool:
  match targets:
    case Nil{}:
      True{}
    case (+target) <> (+rest):
      Bool.and(Core.bool_list_at(flags, target), mentions_true_in_flags(rest, flags))

# True mention flags put every target into the kept index list.
def all_mentions_contained_of_flags_true(
  +targets: +List<Nat>,
  +flags: +List<Bool>,
  +h: {mentions_true_in_flags(targets, flags) == True{} : Bool},
) -> {Core.all_mentions_contained(targets, Core.kept_indices_from_flags(flags, 0n)) == True{} : Bool}:
  match targets:
    case Nil{}:
      {==}
    case (+target) <> (+rest):
      +hLeft = bool_and_true_elim_left(
        Core.bool_list_at(flags, target),
        mentions_true_in_flags(rest, flags),
        h,
      )
      +hRest = bool_and_true_elim_right(
        Core.bool_list_at(flags, target),
        mentions_true_in_flags(rest, flags),
        h,
      )
      +containsAt = kept_contains_of_flag(flags, 0n, target, hLeft)
      +cong = Equal.cong(
        Nat,
        Bool,
        x => Core.contains_index(Core.kept_indices_from_flags(flags, 0n), x),
        Nat.add(target, 0n),
        target,
        nat_add_zero(target),
      )
      +containsTarget = Equal.trans(
        Bool,
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), target),
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), Nat.add(target, 0n)),
        True{},
        Equal.sym(
          Bool,
          Core.contains_index(Core.kept_indices_from_flags(flags, 0n), Nat.add(target, 0n)),
          Core.contains_index(Core.kept_indices_from_flags(flags, 0n), target),
          cong,
        ),
        containsAt,
      )
      bool_and_true_intro(
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), target),
        Core.all_mentions_contained(rest, Core.kept_indices_from_flags(flags, 0n)),
        containsTarget,
        all_mentions_contained_of_flags_true(rest, flags, hRest),
      )

# The queue inside a closure work state.
def closure_state_queue(+state: Core.ClosureState) -> +List<Nat>:
  match state:
    case Core.ClosureState{_, +queue}:
      queue

# A true flag at `offset` puts `offset` in the kept indices from zero.
def kept_contains_of_flag_zero(
  +flags: +List<Bool>,
  +offset: Nat,
  h: {Core.bool_list_at(flags, offset) == True{} : Bool},
) -> {Core.contains_index(Core.kept_indices_from_flags(flags, 0n), offset) == True{} : Bool}:
  +hAt = kept_contains_of_flag(flags, 0n, offset, h)
  +cong = Equal.cong(
    Nat,
    Bool,
    x => Core.contains_index(Core.kept_indices_from_flags(flags, 0n), x),
    Nat.add(offset, 0n),
    offset,
    nat_add_zero(offset),
  )
  Equal.trans(
    Bool,
    Core.contains_index(Core.kept_indices_from_flags(flags, 0n), offset),
    Core.contains_index(Core.kept_indices_from_flags(flags, 0n), Nat.add(offset, 0n)),
    True{},
    Equal.sym(
      Bool,
      Core.contains_index(Core.kept_indices_from_flags(flags, 0n), Nat.add(offset, 0n)),
      Core.contains_index(Core.kept_indices_from_flags(flags, 0n), offset),
      cong,
    ),
    hAt,
  )

# Prepending a target keeps existing queue membership.
def contains_index_cons_right(
  +head: Nat,
  +tail: +List<Nat>,
  +index: Nat,
  h: {Core.contains_index(tail, index) == True{} : Bool},
) -> {Core.contains_index(head <> tail, index) == True{} : Bool}:
  bool_or_true_right_any(Nat.is_eq(head, index), Core.contains_index(tail, index), h)

# Setting one flag true changes a false flag only at the set index.
def bool_list_set_true_changed_index(
  +flags: +List<Bool>,
  +setIndex: Nat,
  +watchIndex: Nat,
  +hOldFalse: {Core.bool_list_at(flags, watchIndex) == False{} : Bool},
  +hNewTrue: {Core.bool_list_at(Core.bool_list_set_true(flags, setIndex), watchIndex) == True{} : Bool},
) -> {Nat.is_eq(watchIndex, setIndex) == True{} : Bool}:
  match flags setIndex watchIndex:
    case Nil{} _ _:
      absurd_false_true(
        {Nat.is_eq(watchIndex, setIndex) == True{} : Bool},
        Core.bool_list_at(Nil{}, watchIndex),
        hOldFalse,
        hNewTrue,
      )
    case _ <> (+rest) 0n 0n:
      {==}
    case _ <> (+rest) 0n 1n+q:
      absurd_false_true(
        {Nat.is_eq(1n+q, 0n) == True{} : Bool},
        Core.bool_list_at(rest, q),
        hOldFalse,
        hNewTrue,
      )
    case (+flag) <> (+rest) 1n+s 0n:
      absurd_false_true(
        {Nat.is_eq(0n, 1n+s) == True{} : Bool},
        flag,
        hOldFalse,
        hNewTrue,
      )
    case _ <> (+rest) 1n+s 1n+q:
      bool_list_set_true_changed_index(
        rest,
        s,
        q,
        hOldFalse,
        hNewTrue,
      )

# One processed target keeps existing queue membership.
def add_target_step_queue_contains(
  +eligible: Bool,
  +target: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  h: {Core.contains_index(closure_state_queue(state), watchIndex) == True{} : Bool},
) -> {Core.contains_index(closure_state_queue(Core.add_target_step(eligible, target, state)), watchIndex) == True{} : Bool}:
  match eligible state:
    case True{} Core.ClosureState{+flags, +queue}:
      contains_index_cons_right(target, queue, watchIndex, h)
    case False{} Core.ClosureState{+flags, +queue}:
      h

# Processing targets keeps existing queue membership.
def add_targets_queue_contains(
  +targets: +List<Nat>,
  +n: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  h: {Core.contains_index(closure_state_queue(state), watchIndex) == True{} : Bool},
) -> {Core.contains_index(closure_state_queue(Core.add_targets(targets, n, state)), watchIndex) == True{} : Bool}:
  match targets:
    case Nil{}:
      h
    case (+target) <> (+rest):
      match state:
        case Core.ClosureState{+flags, +queue}:
          +eligible = Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(flags, target)))
          +nextState = Core.add_target_step(eligible, target, Core.ClosureState{flags, queue})
          +nextH = add_target_step_queue_contains(
            eligible,
            target,
            Core.ClosureState{flags, queue},
            watchIndex,
            h,
          )
          add_targets_queue_contains(rest, n, nextState, watchIndex, nextH)

# One processed target that newly sets a flag puts that index in the queue.
def add_target_step_added_queue(
  +eligible: Bool,
  +target: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  +hOldFalse: {Core.bool_list_at(closure_state_flags(state), watchIndex) == False{} : Bool},
  +hNewTrue: {Core.bool_list_at(closure_state_flags(Core.add_target_step(eligible, target, state)), watchIndex) == True{} : Bool},
) -> {Core.contains_index(closure_state_queue(Core.add_target_step(eligible, target, state)), watchIndex) == True{} : Bool}:
  match eligible state:
    case True{} Core.ClosureState{+flags, +queue}:
      +hEq = bool_list_set_true_changed_index(
        flags,
        target,
        watchIndex,
        hOldFalse,
        hNewTrue,
      )
      +hEqSym = Equal.trans(
        Bool,
        Nat.is_eq(target, watchIndex),
        Nat.is_eq(watchIndex, target),
        True{},
        nat_is_eq_comm(target, watchIndex),
        hEq,
      )
      bool_or_true_left(
        Nat.is_eq(target, watchIndex),
        Core.contains_index(queue, watchIndex),
        hEqSym,
      )
    case False{} Core.ClosureState{+flags, +queue}:
      absurd_false_true(
        {Core.contains_index(queue, watchIndex) == True{} : Bool},
        Core.bool_list_at(flags, watchIndex),
        hOldFalse,
        hNewTrue,
      )

# Every flag set by add_targets was true before or is now in the queue.
def add_targets_sets_only_queued(
  +targets: +List<Nat>,
  +n: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  +hNew: {Core.bool_list_at(closure_state_flags(Core.add_targets(targets, n, state)), watchIndex) == True{} : Bool},
) -> {Bool.or(Core.bool_list_at(closure_state_flags(state), watchIndex), Core.contains_index(closure_state_queue(Core.add_targets(targets, n, state)), watchIndex)) == True{} : Bool}:
  match targets:
    case Nil{}:
      bool_or_true_left(
        Core.bool_list_at(closure_state_flags(state), watchIndex),
        Core.contains_index(closure_state_queue(state), watchIndex),
        hNew,
      )
    case (+target) <> (+rest):
      match state:
        case Core.ClosureState{+flags, +queue}:
          +eligible = Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(flags, target)))
          +nextState = Core.add_target_step(eligible, target, Core.ClosureState{flags, queue})
          +hInd = add_targets_sets_only_queued(rest, n, nextState, watchIndex, hNew)
          with_bool(
            {Bool.or(Core.bool_list_at(flags, watchIndex), Core.contains_index(closure_state_queue(Core.add_targets(rest, n, nextState)), watchIndex)) == True{} : Bool},
            Core.bool_list_at(closure_state_flags(nextState), watchIndex),
            +hNextTrue =>
              with_bool(
                {Bool.or(Core.bool_list_at(flags, watchIndex), Core.contains_index(closure_state_queue(Core.add_targets(rest, n, nextState)), watchIndex)) == True{} : Bool},
                Core.bool_list_at(flags, watchIndex),
                +hOldTrue =>
                  bool_or_true_left(
                    Core.bool_list_at(flags, watchIndex),
                    Core.contains_index(closure_state_queue(Core.add_targets(rest, n, nextState)), watchIndex),
                    hOldTrue,
                  ),
                +hOldFalse =>
                  +hNextContains = add_target_step_added_queue(
                    eligible,
                    target,
                    Core.ClosureState{flags, queue},
                    watchIndex,
                    hOldFalse,
                    hNextTrue,
                  )
                  +hFinalContains = add_targets_queue_contains(
                    rest,
                    n,
                    nextState,
                    watchIndex,
                    hNextContains,
                  )
                  bool_or_true_right_any(
                    Core.bool_list_at(flags, watchIndex),
                    Core.contains_index(closure_state_queue(Core.add_targets(rest, n, nextState)), watchIndex),
                    hFinalContains,
                  ),
              ),
            +hNextFalse =>
              +hFinalContains = bool_or_true_elim_left_false2(
                Core.bool_list_at(closure_state_flags(nextState), watchIndex),
                Core.contains_index(closure_state_queue(Core.add_targets(rest, n, nextState)), watchIndex),
                hNextFalse,
                hInd,
              )
              bool_or_true_right_any(
                Core.bool_list_at(flags, watchIndex),
                Core.contains_index(closure_state_queue(Core.add_targets(rest, n, nextState)), watchIndex),
                hFinalContains,
              ),
          )

# The number of flags in a flag list.
def bool_list_length(+flags: +List<Bool>) -> Nat:
  match flags:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, bool_list_length(rest))

# Setting a flag keeps the flag-list length.
def bool_list_set_true_length(
  +flags: +List<Bool>,
  +index: Nat,
) -> {bool_list_length(Core.bool_list_set_true(flags, index)) == bool_list_length(flags) : Nat}:
  match flags index:
    case Nil{} _:
      {==}
    case _ <> (+rest) 0n:
      {==}
    case (+flag) <> (+rest) 1n+p:
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        bool_list_length(Core.bool_list_set_true(rest, p)),
        bool_list_length(rest),
        bool_list_set_true_length(rest, p),
      )

# Setting an in-range flag makes that position true.
def bool_list_set_true_inrange(
  +flags: +List<Bool>,
  +index: Nat,
  +hbound: {Nat.is_lt(index, bool_list_length(flags)) == True{} : Bool},
) -> {Core.bool_list_at(Core.bool_list_set_true(flags, index), index) == True{} : Bool}:
  match flags index:
    case Nil{} _:
      Empty.absurd(
        {Core.bool_list_at(Core.bool_list_set_true(Nil{}, index), index) == True{} : Bool},
        nat_lt_zero_absurd(index, hbound),
      )
    case _ <> (+rest) 0n:
      {==}
    case (+flag) <> (+rest) 1n+p:
      bool_list_set_true_inrange(rest, p, hbound)

# One processed target keeps the flag-list length.
def add_target_step_length(
  +eligible: Bool,
  +target: Nat,
  +state: Core.ClosureState,
) -> {bool_list_length(closure_state_flags(Core.add_target_step(eligible, target, state))) == bool_list_length(closure_state_flags(state)) : Nat}:
  match eligible state:
    case True{} Core.ClosureState{+flags, +queue}:
      bool_list_set_true_length(flags, target)
    case False{} Core.ClosureState{+flags, +queue}:
      {==}

# Processing targets keeps the flag-list length.
def add_targets_length(
  +targets: +List<Nat>,
  +n: Nat,
  +state: Core.ClosureState,
) -> {bool_list_length(closure_state_flags(Core.add_targets(targets, n, state))) == bool_list_length(closure_state_flags(state)) : Nat}:
  match targets:
    case Nil{}:
      {==}
    case (+target) <> (+rest):
      match state:
        case Core.ClosureState{+flags, +queue}:
          +eligible = Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(flags, target)))
          +nextState = Core.add_target_step(eligible, target, Core.ClosureState{flags, queue})
          Equal.trans(
            Nat,
            bool_list_length(closure_state_flags(Core.add_targets(rest, n, nextState))),
            bool_list_length(closure_state_flags(nextState)),
            bool_list_length(flags),
            add_targets_length(rest, n, nextState),
            add_target_step_length(eligible, target, Core.ClosureState{flags, queue}),
          )

# Nat.is_eq is sound.
def nat_is_eq_sound(
  +a: Nat,
  +b: Nat,
  +h: {Nat.is_eq(a, b) == True{} : Bool},
) -> {a == b : Nat}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      Empty.absurd({0n == 1n+q : Nat}, no_false_true(h))
    case 1n+p 0n:
      Empty.absurd({1n+p == 0n : Nat}, no_false_true(h))
    case 1n+p 1n+q:
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        p,
        q,
        nat_is_eq_sound(p, q, h),
      )

# Equal Nats have Nat.is_eq true.
def nat_is_eq_of_eq(
  +a: Nat,
  +b: Nat,
  +h: {a == b : Nat},
) -> {Nat.is_eq(a, b) == True{} : Bool}:
  Equal.trans(
    Bool,
    Nat.is_eq(a, b),
    Nat.is_eq(a, a),
    True{},
    Equal.sym(
      Bool,
      Nat.is_eq(a, a),
      Nat.is_eq(a, b),
      Equal.cong(Nat, Bool, x => Nat.is_eq(a, x), a, b, h),
    ),
    nat_is_eq_refl(a),
  )

# A false conjunction with a true left operand makes the right false.
def bool_and_false_right_given_left(
  +a: Bool,
  +b: Bool,
  +hA: {a == True{} : Bool},
  +hAndFalse: {Bool.and(a, b) == False{} : Bool},
) -> {b == False{} : Bool}:
  match a:
    case True{}:
      hAndFalse
    case False{}:
      Empty.absurd({b == False{} : Bool}, no_false_true(hA))

# A false negation means the Bool is true.
def bool_true_of_not_false(
  +b: Bool,
  +h: {Bool.not(b) == False{} : Bool},
) -> {b == True{} : Bool}:
  with_bool(
    {b == True{} : Bool},
    b,
    +hbTrue => hbTrue,
    +hbFalse =>
      Empty.absurd(
        {b == True{} : Bool},
        no_false_true(
          Equal.trans(
            Bool,
            False{},
            Bool.not(b),
            True{},
            Equal.sym(Bool, Bool.not(b), False{}, h),
            bool_not_false_true(b, hbFalse),
          ),
        ),
      ),
  )

# A processed target below the node count ends with its flag true.
def add_target_step_target_true_when_lt(
  +eligible: Bool,
  +target: Nat,
  +n: Nat,
  +state: Core.ClosureState,
  +hEligible: {eligible == Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(closure_state_flags(state), target))) : Bool},
  +hLt: {Nat.is_lt(target, n) == True{} : Bool},
  +hlen: {bool_list_length(closure_state_flags(state)) == n : Nat},
) -> {Core.bool_list_at(closure_state_flags(Core.add_target_step(eligible, target, state)), target) == True{} : Bool}:
  match eligible state:
    case True{} Core.ClosureState{+flags, +queue}:
      +hBound = Equal.trans(
        Bool,
        Nat.is_lt(target, bool_list_length(flags)),
        Nat.is_lt(target, n),
        True{},
        Equal.cong(Nat, Bool, x => Nat.is_lt(target, x), bool_list_length(flags), n, hlen),
        hLt,
      )
      bool_list_set_true_inrange(flags, target, hBound)
    case False{} Core.ClosureState{+flags, +queue}:
      +hAndFalse = Equal.sym(
        Bool,
        False{},
        Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(flags, target))),
        hEligible,
      )
      +hNotFalse = bool_and_false_right_given_left(
        Nat.is_lt(target, n),
        Bool.not(Core.bool_list_at(flags, target)),
        hLt,
        hAndFalse,
      )
      bool_true_of_not_false(Core.bool_list_at(flags, target), hNotFalse)

# True mention flags stay true after processing another row.
def mentions_true_after_add_targets(
  +targets: +List<Nat>,
  +row: +List<Nat>,
  +n: Nat,
  +state: Core.ClosureState,
  +h: {mentions_true_in_flags(targets, closure_state_flags(state)) == True{} : Bool},
) -> {mentions_true_in_flags(targets, closure_state_flags(Core.add_targets(row, n, state))) == True{} : Bool}:
  match targets:
    case Nil{}:
      {==}
    case (+target) <> (+rest):
      +hFlag = bool_and_true_elim_left(
        Core.bool_list_at(closure_state_flags(state), target),
        mentions_true_in_flags(rest, closure_state_flags(state)),
        h,
      )
      +hRest = bool_and_true_elim_right(
        Core.bool_list_at(closure_state_flags(state), target),
        mentions_true_in_flags(rest, closure_state_flags(state)),
        h,
      )
      +hFlagAfter = add_targets_preserves(row, n, state, target, hFlag)
      +hRestAfter = mentions_true_after_add_targets(rest, row, n, state, hRest)
      bool_and_true_intro(
        Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), target),
        mentions_true_in_flags(rest, closure_state_flags(Core.add_targets(row, n, state))),
        hFlagAfter,
        hRestAfter,
      )

# Processing a row makes every valid target of that row true.
def add_targets_valid_targets_true(
  +targets: +List<Nat>,
  +n: Nat,
  +state: Core.ClosureState,
  +hlen: {bool_list_length(closure_state_flags(state)) == n : Nat},
) -> {mentions_true_in_flags(Core.valid_targets(targets, n), closure_state_flags(Core.add_targets(targets, n, state))) == True{} : Bool}:
  match targets:
    case Nil{}:
      {==}
    case (+target) <> (+rest):
      match state:
        case Core.ClosureState{+flags, +queue}:
          +eligible = Bool.and(Nat.is_lt(target, n), Bool.not(Core.bool_list_at(flags, target)))
          +nextState = Core.add_target_step(eligible, target, Core.ClosureState{flags, queue})
          +finalState = Core.add_targets(rest, n, nextState)
          +hlenNext = Equal.trans(
            Nat,
            bool_list_length(closure_state_flags(nextState)),
            bool_list_length(flags),
            n,
            add_target_step_length(eligible, target, Core.ClosureState{flags, queue}),
            hlen,
          )
          +hRest = add_targets_valid_targets_true(rest, n, nextState, hlenNext)
          with_bool(
            {mentions_true_in_flags(Core.valid_targets(target <> rest, n), closure_state_flags(finalState)) == True{} : Bool},
            Nat.is_lt(target, n),
            +hLt =>
              +hNextFlag = add_target_step_target_true_when_lt(
                eligible,
                target,
                n,
                Core.ClosureState{flags, queue},
                {==},
                hLt,
                hlen,
              )
              +hFinalFlag = add_targets_preserves(rest, n, nextState, target, hNextFlag)
              +hMentions = bool_and_true_intro(
                Core.bool_list_at(closure_state_flags(finalState), target),
                mentions_true_in_flags(Core.valid_targets(rest, n), closure_state_flags(finalState)),
                hFinalFlag,
                hRest,
              )
              +hListEq = Equal.cong(
                Bool,
                +List<Nat>,
                keep => Core.valid_target_step(keep, target, Core.valid_targets(rest, n)),
                Nat.is_lt(target, n),
                True{},
                hLt,
              )
              +hMentionsEq = Equal.cong(
                +List<Nat>,
                Bool,
                xs => mentions_true_in_flags(xs, closure_state_flags(finalState)),
                Core.valid_targets(target <> rest, n),
                target <> Core.valid_targets(rest, n),
                hListEq,
              )
              Equal.trans(
                Bool,
                mentions_true_in_flags(Core.valid_targets(target <> rest, n), closure_state_flags(finalState)),
                mentions_true_in_flags(target <> Core.valid_targets(rest, n), closure_state_flags(finalState)),
                True{},
                hMentionsEq,
                hMentions,
              ),
            +hLtFalse =>
              +hListEq = Equal.cong(
                Bool,
                +List<Nat>,
                keep => Core.valid_target_step(keep, target, Core.valid_targets(rest, n)),
                Nat.is_lt(target, n),
                False{},
                hLtFalse,
              )
              +hMentionsEq = Equal.cong(
                +List<Nat>,
                Bool,
                xs => mentions_true_in_flags(xs, closure_state_flags(finalState)),
                Core.valid_targets(target <> rest, n),
                Core.valid_targets(rest, n),
                hListEq,
              )
              Equal.trans(
                Bool,
                mentions_true_in_flags(Core.valid_targets(target <> rest, n), closure_state_flags(finalState)),
                mentions_true_in_flags(Core.valid_targets(rest, n), closure_state_flags(finalState)),
                True{},
                hMentionsEq,
                hRest,
              ),
          )

# Whether a closure state handles a watch index: its flag is false, or the index is
# still queued, or its valid mentions are already all true.
def state_invariant(
  +table: +List<+List<Nat>>,
  +n: Nat,
  +state: Core.ClosureState,
  +watchIndex: Nat,
) -> Bool:
  Bool.or(
    Bool.not(Core.bool_list_at(closure_state_flags(state), watchIndex)),
    Bool.or(
      Core.contains_index(closure_state_queue(state), watchIndex),
      mentions_true_in_flags(
        Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
        closure_state_flags(state),
      ),
    ),
  )

# The initial closure state satisfies the invariant.
def initial_state_invariant(
  +table: +List<+List<Nat>>,
  +n: Nat,
  +flags: +List<Bool>,
  +watchIndex: Nat,
) -> {state_invariant(table, n, Core.ClosureState{flags, Core.queue_from_flags(flags, 0n)}, watchIndex) == True{} : Bool}:
  with_bool(
    {state_invariant(table, n, Core.ClosureState{flags, Core.queue_from_flags(flags, 0n)}, watchIndex) == True{} : Bool},
    Core.bool_list_at(flags, watchIndex),
    +hTrue =>
      +hContains = kept_contains_of_flag_zero(flags, watchIndex, hTrue)
      +hInner = bool_or_true_left(
        Core.contains_index(Core.queue_from_flags(flags, 0n), watchIndex),
        mentions_true_in_flags(
          Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
          flags,
        ),
        hContains,
      )
      +hNotFalse = bool_not_true_false(Core.bool_list_at(flags, watchIndex), hTrue)
      bool_or_true_right(
        Bool.not(Core.bool_list_at(flags, watchIndex)),
        Bool.or(
          Core.contains_index(Core.queue_from_flags(flags, 0n), watchIndex),
          mentions_true_in_flags(
            Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
            flags,
          ),
        ),
        hNotFalse,
        hInner,
      ),
    +hFalse =>
      +hNotTrue = bool_not_false_true(Core.bool_list_at(flags, watchIndex), hFalse)
      bool_or_true_left(
        Bool.not(Core.bool_list_at(flags, watchIndex)),
        Bool.or(
          Core.contains_index(Core.queue_from_flags(flags, 0n), watchIndex),
          mentions_true_in_flags(
            Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
            flags,
          ),
        ),
        hNotTrue,
      ),
  )

# Processing one mention row preserves the closure invariant.
def state_invariant_after_add_targets(
  +table: +List<+List<Nat>>,
  +n: Nat,
  +row: +List<Nat>,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  +hInv: {state_invariant(table, n, state, watchIndex) == True{} : Bool},
) -> {state_invariant(table, n, Core.add_targets(row, n, state), watchIndex) == True{} : Bool}:
  with_bool(
    {state_invariant(table, n, Core.add_targets(row, n, state), watchIndex) == True{} : Bool},
    Core.bool_list_at(closure_state_flags(state), watchIndex),
    +hOldTrue =>
      +hOldFlag = Core.bool_list_at(closure_state_flags(state), watchIndex)
      +containsOld = Core.contains_index(closure_state_queue(state), watchIndex)
      +mentionsOld = mentions_true_in_flags(
        Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
        closure_state_flags(state),
      )
      +hNotFalse = bool_not_true_false(hOldFlag, hOldTrue)
      +hInnerOld = bool_or_true_elim_left_false(
        Bool.not(hOldFlag),
        Bool.or(containsOld, mentionsOld),
        hNotFalse,
        hInv,
      )
      with_bool(
        {state_invariant(table, n, Core.add_targets(row, n, state), watchIndex) == True{} : Bool},
        containsOld,
        +hContainsOld =>
          +hNewFlagTrue = add_targets_preserves(row, n, state, watchIndex, hOldTrue)
          +hNewNotFalse = bool_not_true_false(
            Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex),
            hNewFlagTrue,
          )
          +hNewQueueTrue = add_targets_queue_contains(row, n, state, watchIndex, hContainsOld)
          +hInnerNew = bool_or_true_left(
            Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
            mentions_true_in_flags(
              Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
              closure_state_flags(Core.add_targets(row, n, state)),
            ),
            hNewQueueTrue,
          )
          bool_or_true_right(
            Bool.not(Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex)),
            Bool.or(
              Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
              mentions_true_in_flags(
                Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
                closure_state_flags(Core.add_targets(row, n, state)),
              ),
            ),
            hNewNotFalse,
            hInnerNew,
          ),
        +hContainsOldFalse =>
          +hMentionsOld = bool_or_true_elim_left_false(
            containsOld,
            mentionsOld,
            hContainsOldFalse,
            hInnerOld,
          )
          +hNewFlagTrue = add_targets_preserves(row, n, state, watchIndex, hOldTrue)
          +hNewNotFalse = bool_not_true_false(
            Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex),
            hNewFlagTrue,
          )
          +hMentionsNew = mentions_true_after_add_targets(
            Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
            row,
            n,
            state,
            hMentionsOld,
          )
          +hInnerNew = bool_or_true_right_any(
            Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
            mentions_true_in_flags(
              Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
              closure_state_flags(Core.add_targets(row, n, state)),
            ),
            hMentionsNew,
          )
          bool_or_true_right(
            Bool.not(Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex)),
            Bool.or(
              Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
              mentions_true_in_flags(
                Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
                closure_state_flags(Core.add_targets(row, n, state)),
              ),
            ),
            hNewNotFalse,
            hInnerNew,
          ),
      ),
    +hOldFalse =>
      with_bool(
        {state_invariant(table, n, Core.add_targets(row, n, state), watchIndex) == True{} : Bool},
        Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex),
        +hNewTrue =>
          +hSetsOnly = add_targets_sets_only_queued(row, n, state, watchIndex, hNewTrue)
          +hContainsNew = bool_or_true_elim_left_false2(
            Core.bool_list_at(closure_state_flags(state), watchIndex),
            Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
            hOldFalse,
            hSetsOnly,
          )
          +hNewNotFalse = bool_not_true_false(
            Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex),
            hNewTrue,
          )
          +hInnerNew = bool_or_true_left(
            Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
            mentions_true_in_flags(
              Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
              closure_state_flags(Core.add_targets(row, n, state)),
            ),
            hContainsNew,
          )
          bool_or_true_right(
            Bool.not(Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex)),
            Bool.or(
              Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
              mentions_true_in_flags(
                Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
                closure_state_flags(Core.add_targets(row, n, state)),
              ),
            ),
            hNewNotFalse,
            hInnerNew,
          ),
        +hNewFalse =>
          +hNewNotTrue = bool_not_false_true(
            Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex),
            hNewFalse,
          )
          bool_or_true_left(
            Bool.not(Core.bool_list_at(closure_state_flags(Core.add_targets(row, n, state)), watchIndex)),
            Bool.or(
              Core.contains_index(closure_state_queue(Core.add_targets(row, n, state)), watchIndex),
              mentions_true_in_flags(
                Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
                closure_state_flags(Core.add_targets(row, n, state)),
              ),
            ),
            hNewNotTrue,
          ),
      ),
  )

# A position at or past the end of all_true_flags is false.
def all_true_flags_not_at_bound(
  +remaining: Nat,
  +offset: Nat,
  +hbound: {Nat.is_lt(offset, remaining) == False{} : Bool},
) -> {Core.bool_list_at(Core.all_true_flags(remaining), offset) == False{} : Bool}:
  match remaining offset:
    case 0n _:
      {==}
    case 1n+p 0n:
      absurd_false_true(
        {Core.bool_list_at(Core.all_true_flags(1n+p), 0n) == False{} : Bool},
        Nat.is_lt(0n, 1n+p),
        hbound,
        {==},
      )
    case 1n+p 1n+q:
      all_true_flags_not_at_bound(p, q, hbound)

# Every valid target has its flag true in all_true_flags.
def valid_targets_mentions_all_true(
  +targets: +List<Nat>,
  +n: Nat,
) -> {mentions_true_in_flags(Core.valid_targets(targets, n), Core.all_true_flags(n)) == True{} : Bool}:
  match targets:
    case Nil{}:
      {==}
    case (+target) <> (+rest):
      +hRest = valid_targets_mentions_all_true(rest, n)
      with_bool(
        {mentions_true_in_flags(Core.valid_targets(target <> rest, n), Core.all_true_flags(n)) == True{} : Bool},
        Nat.is_lt(target, n),
        +hLt =>
          +hTarget = all_true_flags_at_bound(n, target, hLt)
          +hAll = bool_and_true_intro(
            Core.bool_list_at(Core.all_true_flags(n), target),
            mentions_true_in_flags(Core.valid_targets(rest, n), Core.all_true_flags(n)),
            hTarget,
            hRest,
          )
          +hListEq = Equal.cong(
            Bool,
            +List<Nat>,
            keep => Core.valid_target_step(keep, target, Core.valid_targets(rest, n)),
            Nat.is_lt(target, n),
            True{},
            hLt,
          )
          +hEq = Equal.cong(
            +List<Nat>,
            Bool,
            xs => mentions_true_in_flags(xs, Core.all_true_flags(n)),
            Core.valid_targets(target <> rest, n),
            target <> Core.valid_targets(rest, n),
            hListEq,
          )
          Equal.trans(
            Bool,
            mentions_true_in_flags(Core.valid_targets(target <> rest, n), Core.all_true_flags(n)),
            mentions_true_in_flags(target <> Core.valid_targets(rest, n), Core.all_true_flags(n)),
            True{},
            hEq,
            hAll,
          ),
        +hLtFalse =>
          +hListEq = Equal.cong(
            Bool,
            +List<Nat>,
            keep => Core.valid_target_step(keep, target, Core.valid_targets(rest, n)),
            Nat.is_lt(target, n),
            False{},
            hLtFalse,
          )
          +hEq = Equal.cong(
            +List<Nat>,
            Bool,
            xs => mentions_true_in_flags(xs, Core.all_true_flags(n)),
            Core.valid_targets(target <> rest, n),
            Core.valid_targets(rest, n),
            hListEq,
          )
          Equal.trans(
            Bool,
            mentions_true_in_flags(Core.valid_targets(target <> rest, n), Core.all_true_flags(n)),
            mentions_true_in_flags(Core.valid_targets(rest, n), Core.all_true_flags(n)),
            True{},
            hEq,
            hRest,
          ),
      )

# At any node count watch index, all_true_flags is closed under the table.
def all_true_flags_closed_at(
  +table: +List<+List<Nat>>,
  +n: Nat,
  +watchIndex: Nat,
) -> {Bool.or(
  Bool.not(Core.bool_list_at(Core.all_true_flags(n), watchIndex)),
  mentions_true_in_flags(
    Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
    Core.all_true_flags(n),
  ),
) == True{} : Bool}:
  +hMentions = valid_targets_mentions_all_true(Core.mention_table_at(table, watchIndex), n)
  with_bool(
    {Bool.or(
      Bool.not(Core.bool_list_at(Core.all_true_flags(n), watchIndex)),
      mentions_true_in_flags(
        Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
        Core.all_true_flags(n),
      ),
    ) == True{} : Bool},
    Nat.is_lt(watchIndex, n),
    +hLt =>
      +hFlag = all_true_flags_at_bound(n, watchIndex, hLt)
      +hNotFalse = bool_not_true_false(Core.bool_list_at(Core.all_true_flags(n), watchIndex), hFlag)
      bool_or_true_right(
        Bool.not(Core.bool_list_at(Core.all_true_flags(n), watchIndex)),
        mentions_true_in_flags(
          Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
          Core.all_true_flags(n),
        ),
        hNotFalse,
        hMentions,
      ),
    +hLtFalse =>
      +hFlagFalse = all_true_flags_not_at_bound(n, watchIndex, hLtFalse)
      +hNotTrue = bool_not_false_true(Core.bool_list_at(Core.all_true_flags(n), watchIndex), hFlagFalse)
      bool_or_true_left(
        Bool.not(Core.bool_list_at(Core.all_true_flags(n), watchIndex)),
        mentions_true_in_flags(
          Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
          Core.all_true_flags(n),
        ),
        hNotTrue,
      ),
  )

# Dropping a different index from the queue preserves the closure invariant.
def state_invariant_pop_other(
  +table: +List<+List<Nat>>,
  +n: Nat,
  +flags: +List<Bool>,
  +index: Nat,
  +rest: +List<Nat>,
  +watchIndex: Nat,
  +hNeq: {Nat.is_eq(index, watchIndex) == False{} : Bool},
  +hInv: {state_invariant(table, n, Core.ClosureState{flags, index <> rest}, watchIndex) == True{} : Bool},
) -> {state_invariant(table, n, Core.ClosureState{flags, rest}, watchIndex) == True{} : Bool}:
  with_bool(
    {state_invariant(table, n, Core.ClosureState{flags, rest}, watchIndex) == True{} : Bool},
    Core.bool_list_at(flags, watchIndex),
    +hOldTrue =>
      +hOldFlag = Core.bool_list_at(flags, watchIndex)
      +containsNew = Core.contains_index(rest, watchIndex)
      +mentionsOld = mentions_true_in_flags(
        Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
        flags,
      )
      +hNotFalse = bool_not_true_false(hOldFlag, hOldTrue)
      +hInnerOld = bool_or_true_elim_left_false(
        Bool.not(hOldFlag),
        Bool.or(Core.contains_index(index <> rest, watchIndex), mentionsOld),
        hNotFalse,
        hInv,
      )
      with_bool(
        {state_invariant(table, n, Core.ClosureState{flags, rest}, watchIndex) == True{} : Bool},
        Core.contains_index(index <> rest, watchIndex),
        +hOldContains =>
          +hNewContains = bool_or_true_elim_left_false(
            Nat.is_eq(index, watchIndex),
            containsNew,
            hNeq,
            hOldContains,
          )
          bool_or_true_right(
            Bool.not(hOldFlag),
            Bool.or(containsNew, mentionsOld),
            hNotFalse,
            bool_or_true_left(containsNew, mentionsOld, hNewContains),
          ),
        +hOldContainsFalse =>
          +hMentionsOld = bool_or_true_elim_left_false(
            Core.contains_index(index <> rest, watchIndex),
            mentionsOld,
            hOldContainsFalse,
            hInnerOld,
          )
          bool_or_true_right(
            Bool.not(hOldFlag),
            Bool.or(containsNew, mentionsOld),
            hNotFalse,
            bool_or_true_right_any(containsNew, mentionsOld, hMentionsOld),
          ),
      ),
    +hOldFalse =>
      +hNotTrue = bool_not_false_true(Core.bool_list_at(flags, watchIndex), hOldFalse)
      bool_or_true_left(
        Bool.not(Core.bool_list_at(flags, watchIndex)),
        Bool.or(
          Core.contains_index(rest, watchIndex),
          mentions_true_in_flags(
            Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
            flags,
          ),
        ),
        hNotTrue,
      ),
  )

# After a popped node's row is processed, the invariant holds for that node.
def state_invariant_added_targets_at_popped(
  +table: +List<+List<Nat>>,
  +n: Nat,
  +flags: +List<Bool>,
  +rest: +List<Nat>,
  +index: Nat,
  +hlen: {bool_list_length(flags) == n : Nat},
) -> {state_invariant(
  table,
  n,
  Core.add_targets(
    Core.mention_table_at(table, index),
    n,
    Core.ClosureState{flags, rest},
  ),
  index,
) == True{} : Bool}:
  +newState = Core.add_targets(
    Core.mention_table_at(table, index),
    n,
    Core.ClosureState{flags, rest},
  )
  +hMentions = add_targets_valid_targets_true(
    Core.mention_table_at(table, index),
    n,
    Core.ClosureState{flags, rest},
    hlen,
  )
  +hInner = bool_or_true_right_any(
    Core.contains_index(closure_state_queue(newState), index),
    mentions_true_in_flags(
      Core.valid_targets(Core.mention_table_at(table, index), n),
      closure_state_flags(newState),
    ),
    hMentions,
  )
  bool_or_true_right_any(
    Bool.not(Core.bool_list_at(closure_state_flags(newState), index)),
    Bool.or(
      Core.contains_index(closure_state_queue(newState), index),
      mentions_true_in_flags(
        Core.valid_targets(Core.mention_table_at(table, index), n),
        closure_state_flags(newState),
      ),
    ),
    hInner,
  )

# The seed flags have one entry per node.
def seed_flags_length(
  +remaining: Nat,
  +seeds: +List<Nat>,
  +index: Nat,
) -> {bool_list_length(Core.seed_flags(remaining, seeds, index)) == remaining : Nat}:
  match remaining:
    case 0n:
      {==}
    case 1n+p:
      Equal.trans(
        Nat,
        bool_list_length(Core.seed_flags(1n+p, seeds, index)),
        Nat.add(1n, p),
        1n+p,
        Equal.cong(
          Nat,
          Nat,
          x => Nat.add(1n, x),
          bool_list_length(Core.seed_flags(p, seeds, Nat.add(1n, index))),
          p,
          seed_flags_length(p, seeds, Nat.add(1n, index)),
        ),
        {==},
      )

# The seed flags of a trim request have one entry per node.
def trim_seed_flags_length(
  +nodes: +List<Core.TrimNode>,
  +threshold: Nat,
) -> {bool_list_length(Core.trim_seed_flags(nodes, threshold)) == Core.node_list_length(nodes) : Nat}:
  match nodes:
    case Nil{}:
      {==}
    case Core.TrimNode{+level, +mentions, +keptBelow} <> (+rest):
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        bool_list_length(Core.trim_seed_flags(rest, threshold)),
        Core.node_list_length(rest),
        trim_seed_flags_length(rest, threshold),
      )

# The seed loop holds when every seed is initially true and closure preserves flags.
def reach_seeds_included_loop_go(
  +seeds: +List<Nat>,
  +mentions: +List<+List<Nat>>,
  +remaining: Nat,
  +index: Nat,
  +hspan: {Nat.add(remaining, index) == Core.mention_table_length(mentions) : Nat},
) -> {Core.reach_seeds_included_loop(
  Core.ReachRequest{seeds, mentions},
  Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
  remaining,
  index,
) == True{} : Bool}:
  match remaining:
    case 0n:
      {==}
    case 1n+p:
      +n = Core.mention_table_length(mentions)
      +initial = Core.seed_flags(n, seeds, 0n)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, mentions, state)
      +hSpanNext = Equal.trans(
        Nat,
        Nat.add(p, Nat.add(1n, index)),
        Nat.add(1n, Nat.add(p, index)),
        n,
        nat_add_succ_right(p, index),
        hspan,
      )
      +hLt = Equal.trans(
        Bool,
        Nat.is_lt(index, n),
        Nat.is_lt(index, Nat.add(1n, Nat.add(p, index))),
        True{},
        Equal.cong(
          Nat,
          Bool,
          x => Nat.is_lt(index, x),
          n,
          Nat.add(1n, Nat.add(p, index)),
          Equal.sym(
            Nat,
            Nat.add(1n, Nat.add(p, index)),
            n,
            hspan,
          ),
        ),
        nat_lt_succ_add(index, p),
      )
      +hClause = with_bool(
        {Bool.or(
          Bool.not(Core.reach_seed_at(Core.ReachRequest{seeds, mentions}, index)),
          Core.contains_index(
            Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
            index,
          ),
        ) == True{} : Bool},
        Core.reach_seed_at(Core.ReachRequest{seeds, mentions}, index),
        +hSeedTrue =>
          +hSeedsContains = bool_and_true_elim_right(
            Nat.is_lt(index, n),
            Core.contains_index(seeds, index),
            hSeedTrue,
          )
          +hInitFlag = seed_flags_contains(n, seeds, index, hLt, hSeedsContains)
          +hFinalFlag = process_queue_preserves(
            n,
            n,
            mentions,
            state,
            index,
            hLt,
            hInitFlag,
          )
          +hContainsOut = kept_contains_of_flag_zero(finalFlags, index, hFinalFlag)
          bool_or_true_right_any(
            Bool.not(Core.reach_seed_at(Core.ReachRequest{seeds, mentions}, index)),
            Core.contains_index(
              Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
              index,
            ),
            hContainsOut,
          ),
        +hSeedFalse =>
          bool_or_true_left(
            Bool.not(Core.reach_seed_at(Core.ReachRequest{seeds, mentions}, index)),
            Core.contains_index(
              Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
              index,
            ),
            bool_not_false_true(
              Core.reach_seed_at(Core.ReachRequest{seeds, mentions}, index),
              hSeedFalse,
            ),
          ),
      )
      +hRec = reach_seeds_included_loop_go(
        seeds,
        mentions,
        p,
        Nat.add(1n, index),
        hSpanNext,
      )
      bool_and_true_intro(
        Bool.or(
          Bool.not(Core.reach_seed_at(Core.ReachRequest{seeds, mentions}, index)),
          Core.contains_index(
            Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
            index,
          ),
        ),
        Core.reach_seeds_included_loop(
          Core.ReachRequest{seeds, mentions},
          Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
          p,
          Nat.add(1n, index),
        ),
        hClause,
        hRec,
      )

# The seeds-included law holds for every reachability request.
def reach_seeds_included_proof(
  req: Core.ReachRequest,
) -> {Core.reach_seeds_included(req, Core.reachable_indices(req)) == True{} : Bool}:
  match req:
    case Core.ReachRequest{+seeds, +mentions}:
      reach_seeds_included_loop_go(
        seeds,
        mentions,
        Core.mention_table_length(mentions),
        0n,
        nat_add_zero(Core.mention_table_length(mentions)),
      )

# A processed prefix of the queue closes the watched node's mentions.
def process_queue_closed_at(
  +fuel: Nat,
  +n: Nat,
  +table: +List<+List<Nat>>,
  +state: Core.ClosureState,
  +watchIndex: Nat,
  +hlen: {bool_list_length(closure_state_flags(state)) == n : Nat},
  +hInv: {state_invariant(table, n, state, watchIndex) == True{} : Bool},
) -> {Bool.or(
  Bool.not(Core.bool_list_at(Core.process_queue(fuel, n, table, state), watchIndex)),
  mentions_true_in_flags(
    Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
    Core.process_queue(fuel, n, table, state),
  ),
) == True{} : Bool}:
  match fuel:
    case 0n:
      all_true_flags_closed_at(table, n, watchIndex)
    case 1n+p:
      match state:
        case Core.ClosureState{+flags, +queue}:
          match queue:
            case Nil{}:
              hInv
            case (+index) <> (+rest):
              +row = Core.mention_table_at(table, index)
              +newState = Core.add_targets(
                row,
                n,
                Core.ClosureState{flags, rest},
              )
              +hlenNew = Equal.trans(
                Nat,
                bool_list_length(closure_state_flags(newState)),
                bool_list_length(flags),
                n,
                add_targets_length(row, n, Core.ClosureState{flags, rest}),
                hlen,
              )
              with_bool(
                {Bool.or(
                  Bool.not(Core.bool_list_at(Core.process_queue(p, n, table, newState), watchIndex)),
                  mentions_true_in_flags(
                    Core.valid_targets(Core.mention_table_at(table, watchIndex), n),
                    Core.process_queue(p, n, table, newState),
                  ),
                ) == True{} : Bool},
                Nat.is_eq(index, watchIndex),
                +hEq =>
                  +hNatEq = nat_is_eq_sound(index, watchIndex, hEq)
                  +hInvIndex = state_invariant_added_targets_at_popped(
                    table,
                    n,
                    flags,
                    rest,
                    index,
                    hlen,
                  )
                  +hCong = Equal.cong(
                    Nat,
                    Bool,
                    w => state_invariant(table, n, newState, w),
                    index,
                    watchIndex,
                    hNatEq,
                  )
                  +hInvNew = Equal.trans(
                    Bool,
                    state_invariant(table, n, newState, watchIndex),
                    state_invariant(table, n, newState, index),
                    True{},
                    Equal.sym(
                      Bool,
                      state_invariant(table, n, newState, index),
                      state_invariant(table, n, newState, watchIndex),
                      hCong,
                    ),
                    hInvIndex,
                  )
                  process_queue_closed_at(p, n, table, newState, watchIndex, hlenNew, hInvNew),
                +hNeq =>
                  +hPop = state_invariant_pop_other(
                    table,
                    n,
                    flags,
                    index,
                    rest,
                    watchIndex,
                    hNeq,
                    hInv,
                  )
                  +hInvNew = state_invariant_after_add_targets(
                    table,
                    n,
                    row,
                    Core.ClosureState{flags, rest},
                    watchIndex,
                    hPop,
                  )
                  process_queue_closed_at(p, n, table, newState, watchIndex, hlenNew, hInvNew),
              )
# The kept indices of any flag list are strictly ascending.
def kept_ordered(
  +flags: +List<Bool>,
  +start: Nat,
) -> {Core.indices_ordered(Core.kept_indices_from_flags(flags, start)) == True{} : Bool}:
  match flags:
    case Nil{}:
      {==}
    case True{} <> (+rest):
      kept_ordered_from(rest, start, Nat.add(1n, start), nat_lt_succ(start))
    case False{} <> (+rest):
      kept_ordered(rest, Nat.add(1n, start))

# A flag-closed node gives the mentions-closed clause on its kept indices.
def reach_mentions_clause_from_flags(
  +request: Core.ReachRequest,
  +flags: +List<Bool>,
  +watchIndex: Nat,
  +hFlagClosed: {Bool.or(
    Bool.not(Core.bool_list_at(flags, watchIndex)),
    mentions_true_in_flags(Core.reach_mentions_at(request, watchIndex), flags),
  ) == True{} : Bool},
) -> {Bool.or(
  Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
  Core.all_mentions_contained(
    Core.reach_mentions_at(request, watchIndex),
    Core.kept_indices_from_flags(flags, 0n),
  ),
) == True{} : Bool}:
  with_bool(
    {Bool.or(
      Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
      Core.all_mentions_contained(
        Core.reach_mentions_at(request, watchIndex),
        Core.kept_indices_from_flags(flags, 0n),
      ),
    ) == True{} : Bool},
    Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex),
    +hContainsTrue =>
      +hAt = Equal.trans(
        Bool,
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), Nat.add(watchIndex, 0n)),
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex),
        True{},
        Equal.cong(
          Nat,
          Bool,
          x => Core.contains_index(Core.kept_indices_from_flags(flags, 0n), x),
          Nat.add(watchIndex, 0n),
          watchIndex,
          nat_add_zero(watchIndex),
        ),
        hContainsTrue,
      )
      +hFlagTrue = kept_contains_flag_of_contains(flags, 0n, watchIndex, hAt)
      +hNotFalse = bool_not_true_false(Core.bool_list_at(flags, watchIndex), hFlagTrue)
      +hMentionsTrue = bool_or_true_elim_left_false(
        Bool.not(Core.bool_list_at(flags, watchIndex)),
        mentions_true_in_flags(Core.reach_mentions_at(request, watchIndex), flags),
        hNotFalse,
        hFlagClosed,
      )
      +hClosed = all_mentions_contained_of_flags_true(
        Core.reach_mentions_at(request, watchIndex),
        flags,
        hMentionsTrue,
      )
      bool_or_true_right_any(
        Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
        Core.all_mentions_contained(
          Core.reach_mentions_at(request, watchIndex),
          Core.kept_indices_from_flags(flags, 0n),
        ),
        hClosed,
      ),
    +hContainsFalse =>
      bool_or_true_left(
        Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
        Core.all_mentions_contained(
          Core.reach_mentions_at(request, watchIndex),
          Core.kept_indices_from_flags(flags, 0n),
        ),
        bool_not_false_true(
          Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex),
          hContainsFalse,
        ),
      ),
  )

# The closed loop holds from the initial closure state.
def reach_mentions_closed_loop_go(
  +seeds: +List<Nat>,
  +mentions: +List<+List<Nat>>,
  +remaining: Nat,
  +index: Nat,
  +hspan: {Nat.add(remaining, index) == Core.mention_table_length(mentions) : Nat},
) -> {Core.reach_mentions_closed_loop(
  Core.ReachRequest{seeds, mentions},
  Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
  remaining,
  index,
) == True{} : Bool}:
  match remaining:
    case 0n:
      {==}
    case 1n+p:
      +n = Core.mention_table_length(mentions)
      +initial = Core.seed_flags(n, seeds, 0n)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, mentions, state)
      +hSpanNext = Equal.trans(
        Nat,
        Nat.add(p, Nat.add(1n, index)),
        Nat.add(1n, Nat.add(p, index)),
        n,
        nat_add_succ_right(p, index),
        hspan,
      )
      +hLt = Equal.trans(
        Bool,
        Nat.is_lt(index, n),
        Nat.is_lt(index, Nat.add(1n, Nat.add(p, index))),
        True{},
        Equal.cong(
          Nat,
          Bool,
          x => Nat.is_lt(index, x),
          n,
          Nat.add(1n, Nat.add(p, index)),
          Equal.sym(Nat, Nat.add(1n, Nat.add(p, index)), n, hspan),
        ),
        nat_lt_succ_add(index, p),
      )
      +hlen = seed_flags_length(n, seeds, 0n)
      +hInv = initial_state_invariant(mentions, n, initial, index)
      +hFlagClosed = process_queue_closed_at(
        n,
        n,
        mentions,
        state,
        index,
        hlen,
        hInv,
      )
      +hClause = reach_mentions_clause_from_flags(
        Core.ReachRequest{seeds, mentions},
        finalFlags,
        index,
        hFlagClosed,
      )
      +hRec = reach_mentions_closed_loop_go(
        seeds,
        mentions,
        p,
        Nat.add(1n, index),
        hSpanNext,
      )
      bool_and_true_intro(
        Bool.or(
          Bool.not(Core.contains_index(
            Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
            index,
          )),
          Core.all_mentions_contained(
            Core.reach_mentions_at(Core.ReachRequest{seeds, mentions}, index),
            Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
          ),
        ),
        Core.reach_mentions_closed_loop(
          Core.ReachRequest{seeds, mentions},
          Core.reachable_indices(Core.ReachRequest{seeds, mentions}),
          p,
          Nat.add(1n, index),
        ),
        hClause,
        hRec,
      )

# The mentions-closed law holds for every reachability request.
def reach_mentions_closed_proof(
  req: Core.ReachRequest,
) -> {Core.reach_mentions_closed(req, Core.reachable_indices(req)) == True{} : Bool}:
  match req:
    case Core.ReachRequest{+seeds, +mentions}:
      reach_mentions_closed_loop_go(
        seeds,
        mentions,
        Core.mention_table_length(mentions),
        0n,
        nat_add_zero(Core.mention_table_length(mentions)),
      )

# all_true_flags has length n.
def all_true_flags_length(+n: Nat) -> {bool_list_length(Core.all_true_flags(n)) == n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(
        Nat,
        Nat,
        x => Nat.add(1n, x),
        bool_list_length(Core.all_true_flags(p)),
        p,
        all_true_flags_length(p),
      )

# Processing the queue keeps the flag-list length n.
def process_queue_length(
  +fuel: Nat,
  +n: Nat,
  +table: +List<+List<Nat>>,
  +state: Core.ClosureState,
  +hlen: {bool_list_length(closure_state_flags(state)) == n : Nat},
) -> {bool_list_length(Core.process_queue(fuel, n, table, state)) == n : Nat}:
  match fuel:
    case 0n:
      all_true_flags_length(n)
    case 1n+p:
      match state:
        case Core.ClosureState{+flags, +queue}:
          match queue:
            case Nil{}:
              hlen
            case (+index) <> (+rest):
              +newState = Core.add_targets(
                Core.mention_table_at(table, index),
                n,
                Core.ClosureState{flags, rest},
              )
              +hlenNew = Equal.trans(
                Nat,
                bool_list_length(closure_state_flags(newState)),
                bool_list_length(flags),
                n,
                add_targets_length(
                  Core.mention_table_at(table, index),
                  n,
                  Core.ClosureState{flags, rest},
                ),
                hlen,
              )
              process_queue_length(p, n, table, newState, hlenNew)

# Kept indices stay below the flag-list length plus the start index.
def kept_below_length(
  +flags: +List<Bool>,
  +start: Nat,
) -> {Core.all_indices_below(
  Core.kept_indices_from_flags(flags, start),
  Nat.add(bool_list_length(flags), start),
) == True{} : Bool}:
  match flags:
    case Nil{}:
      {==}
    case True{} <> (+rest):
      +bound = Nat.add(bool_list_length(True{} <> rest), start)
      +tailBoundRec = Nat.add(bool_list_length(rest), Nat.add(1n, start))
      +hHead = nat_lt_succ_add(start, bool_list_length(rest))
      +hTailRec = kept_below_length(rest, Nat.add(1n, start))
      +hTailEq = Equal.sym(
        Nat,
        Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        tailBoundRec,
        nat_add_succ_shift(bool_list_length(rest), start),
      )
      +hTailCong = Equal.cong(
        Nat,
        Bool,
        x => Core.all_indices_below(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), x),
        tailBoundRec,
        Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        hTailEq,
      )
      +hTail = Equal.trans(
        Bool,
        Core.all_indices_below(
          Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
          Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        ),
        Core.all_indices_below(
          Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
          tailBoundRec,
        ),
        True{},
        Equal.sym(
          Bool,
          Core.all_indices_below(
            Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
            tailBoundRec,
          ),
          Core.all_indices_below(
            Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
            Nat.add(Nat.add(1n, bool_list_length(rest)), start),
          ),
          hTailCong,
        ),
        hTailRec,
      )
      bool_and_true_intro(
        Nat.is_lt(start, Nat.add(Nat.add(1n, bool_list_length(rest)), start)),
        Core.all_indices_below(
          Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
          Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        ),
        hHead,
        hTail,
      )
    case False{} <> (+rest):
      +tailBoundRec = Nat.add(bool_list_length(rest), Nat.add(1n, start))
      +hTailRec = kept_below_length(rest, Nat.add(1n, start))
      +hTailEq = Equal.sym(
        Nat,
        Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        tailBoundRec,
        nat_add_succ_shift(bool_list_length(rest), start),
      )
      +hTailCong = Equal.cong(
        Nat,
        Bool,
        x => Core.all_indices_below(Core.kept_indices_from_flags(rest, Nat.add(1n, start)), x),
        tailBoundRec,
        Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        hTailEq,
      )
      Equal.trans(
        Bool,
        Core.all_indices_below(
          Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
          Nat.add(Nat.add(1n, bool_list_length(rest)), start),
        ),
        Core.all_indices_below(
          Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
          tailBoundRec,
        ),
        True{},
        Equal.sym(
          Bool,
          Core.all_indices_below(
            Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
            tailBoundRec,
          ),
          Core.all_indices_below(
            Core.kept_indices_from_flags(rest, Nat.add(1n, start)),
            Nat.add(Nat.add(1n, bool_list_length(rest)), start),
          ),
          hTailCong,
        ),
        hTailRec,
      )

# reachable_indices is ordered.
def reach_indices_ordered_proof(
  req: Core.ReachRequest,
) -> {Core.indices_ordered(Core.reachable_indices(req)) == True{} : Bool}:
  match req:
    case Core.ReachRequest{+seeds, +mentions}:
      +n = Core.mention_table_length(mentions)
      +initial = Core.seed_flags(n, seeds, 0n)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, mentions, state)
      kept_ordered(finalFlags, 0n)

# reachable_indices stays inside the mention table.
def reach_indices_in_bounds_proof(
  req: Core.ReachRequest,
) -> {Core.all_indices_below(Core.reachable_indices(req), Core.reach_node_count(req)) == True{} : Bool}:
  match req:
    case Core.ReachRequest{+seeds, +mentions}:
      +n = Core.mention_table_length(mentions)
      +initial = Core.seed_flags(n, seeds, 0n)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, mentions, state)
      +hlenInitial = seed_flags_length(n, seeds, 0n)
      +hlenFinal = process_queue_length(n, n, mentions, state, hlenInitial)
      +hBelow = kept_below_length(finalFlags, 0n)
      +hBound = Equal.trans(
        Nat,
        Nat.add(bool_list_length(finalFlags), 0n),
        bool_list_length(finalFlags),
        n,
        nat_add_zero(bool_list_length(finalFlags)),
        hlenFinal,
      )
      +hCong = Equal.cong(
        Nat,
        Bool,
        x => Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), x),
        Nat.add(bool_list_length(finalFlags), 0n),
        n,
        hBound,
      )
      Equal.trans(
        Bool,
        Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), n),
        Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), Nat.add(bool_list_length(finalFlags), 0n)),
        True{},
        Equal.sym(
          Bool,
          Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), Nat.add(bool_list_length(finalFlags), 0n)),
          Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), n),
          hCong,
        ),
        hBelow,
      )

# Effective trim table rows match trim_mentions_step at the same index.
def trim_effective_table_at(
  +nodes: +List<Core.TrimNode>,
  +index: Nat,
  +threshold: Nat,
) -> {Core.mention_table_at(Core.trim_effective_table(nodes, threshold), index) == Core.trim_mentions_step(nodes, index, threshold) : +List<Nat>}:
  match nodes index:
    case Nil{} _:
      {==}
    case Core.TrimNode{+level, +mentions, +keptBelow} <> (+rest) 0n:
      {==}
    case _ <> (+rest) 1n+p:
      trim_effective_table_at(rest, p, threshold)

# trim_mentions_at equals the valid targets of the effective table at the index.
def trim_mentions_at_eq_table(
  +nodes: +List<Core.TrimNode>,
  +index: Nat,
  +threshold: Nat,
) -> {Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, index) == Core.valid_targets(
    Core.mention_table_at(Core.trim_effective_table(nodes, threshold), index),
    Core.node_list_length(nodes),
  ) : +List<Nat>}:
  +rowEq = trim_effective_table_at(nodes, index, threshold)
  +validEq = Equal.cong(
    +List<Nat>,
    +List<Nat>,
    xs => Core.valid_targets(xs, Core.node_list_length(nodes)),
    Core.mention_table_at(Core.trim_effective_table(nodes, threshold), index),
    Core.trim_mentions_step(nodes, index, threshold),
    rowEq,
  )
  Equal.sym(
    +List<Nat>,
    Core.valid_targets(
      Core.mention_table_at(Core.trim_effective_table(nodes, threshold), index),
      Core.node_list_length(nodes),
    ),
    Core.valid_targets(
      Core.trim_mentions_step(nodes, index, threshold),
      Core.node_list_length(nodes),
    ),
    validEq,
  )

# Seed flags of trim nodes match trim_seed_step at an in-range index.
def trim_seed_flags_at(
  +nodes: +List<Core.TrimNode>,
  +index: Nat,
  +threshold: Nat,
  +hbound: {Nat.is_lt(index, Core.node_list_length(nodes)) == True{} : Bool},
) -> {Core.bool_list_at(Core.trim_seed_flags(nodes, threshold), index) == Core.trim_seed_step(nodes, index, threshold) : Bool}:
  match nodes index:
    case Nil{} _:
      Empty.absurd(
        {Core.bool_list_at(Core.trim_seed_flags(Nil{}, threshold), index) == Core.trim_seed_step(Nil{}, index, threshold) : Bool},
        nat_lt_zero_absurd(index, hbound),
      )
    case Core.TrimNode{+level, +mentions, +keptBelow} <> (+rest) 0n:
      {==}
    case _ <> (+rest) 1n+p:
      trim_seed_flags_at(rest, p, threshold, hbound)

# The trim seed loop holds when every seed is initially true and closure preserves flags.
def trim_seeds_included_loop_go(
  +nodes: +List<Core.TrimNode>,
  +threshold: Nat,
  +remaining: Nat,
  +index: Nat,
  +hspan: {Nat.add(remaining, index) == Core.node_list_length(nodes) : Nat},
) -> {Core.trim_seeds_included_loop(
  Core.TrimRequest{nodes, threshold},
  Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
  remaining,
  index,
) == True{} : Bool}:
  match remaining:
    case 0n:
      {==}
    case 1n+p:
      +n = Core.node_list_length(nodes)
      +initial = Core.trim_seed_flags(nodes, threshold)
      +table = Core.trim_effective_table(nodes, threshold)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, table, state)
      +hSpanNext = Equal.trans(
        Nat,
        Nat.add(p, Nat.add(1n, index)),
        Nat.add(1n, Nat.add(p, index)),
        n,
        nat_add_succ_right(p, index),
        hspan,
      )
      +hLt = Equal.trans(
        Bool,
        Nat.is_lt(index, n),
        Nat.is_lt(index, Nat.add(1n, Nat.add(p, index))),
        True{},
        Equal.cong(
          Nat,
          Bool,
          x => Nat.is_lt(index, x),
          n,
          Nat.add(1n, Nat.add(p, index)),
          Equal.sym(Nat, Nat.add(1n, Nat.add(p, index)), n, hspan),
        ),
        nat_lt_succ_add(index, p),
      )
      +hClause = with_bool(
        {Bool.or(
          Bool.not(Core.trim_is_seed(Core.TrimRequest{nodes, threshold}, index)),
          Core.contains_index(
            Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
            index,
          ),
        ) == True{} : Bool},
        Core.trim_is_seed(Core.TrimRequest{nodes, threshold}, index),
        +hSeedTrue =>
          +hSeedFlagEq = trim_seed_flags_at(nodes, index, threshold, hLt)
          +hInitFlag = Equal.trans(
            Bool,
            Core.bool_list_at(initial, index),
            Core.trim_seed_step(nodes, index, threshold),
            True{},
            hSeedFlagEq,
            hSeedTrue,
          )
          +hFinalFlag = process_queue_preserves(
            n,
            n,
            table,
            state,
            index,
            hLt,
            hInitFlag,
          )
          +hContainsOut = kept_contains_of_flag_zero(finalFlags, index, hFinalFlag)
          bool_or_true_right_any(
            Bool.not(Core.trim_is_seed(Core.TrimRequest{nodes, threshold}, index)),
            Core.contains_index(
              Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
              index,
            ),
            hContainsOut,
          ),
        +hSeedFalse =>
          bool_or_true_left(
            Bool.not(Core.trim_is_seed(Core.TrimRequest{nodes, threshold}, index)),
            Core.contains_index(
              Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
              index,
            ),
            bool_not_false_true(
              Core.trim_is_seed(Core.TrimRequest{nodes, threshold}, index),
              hSeedFalse,
            ),
          ),
      )
      +hRec = trim_seeds_included_loop_go(
        nodes,
        threshold,
        p,
        Nat.add(1n, index),
        hSpanNext,
      )
      bool_and_true_intro(
        Bool.or(
          Bool.not(Core.trim_is_seed(Core.TrimRequest{nodes, threshold}, index)),
          Core.contains_index(
            Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
            index,
          ),
        ),
        Core.trim_seeds_included_loop(
          Core.TrimRequest{nodes, threshold},
          Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
          p,
          Nat.add(1n, index),
        ),
        hClause,
        hRec,
      )

# The trim seeds-included law holds for every trim request.
def trim_seeds_included_proof(
  req: Core.TrimRequest,
) -> {Core.trim_seeds_included(req, Core.trimmed_indices(req)) == True{} : Bool}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      trim_seeds_included_loop_go(
        nodes,
        threshold,
        Core.node_list_length(nodes),
        0n,
        nat_add_zero(Core.node_list_length(nodes)),
      )

# A flag-closed node (table mentions) gives the trim mentions-closed clause.
def trim_mentions_clause_from_flags(
  +nodes: +List<Core.TrimNode>,
  +threshold: Nat,
  +flags: +List<Bool>,
  +watchIndex: Nat,
  +hFlagClosed: {Bool.or(
    Bool.not(Core.bool_list_at(flags, watchIndex)),
    mentions_true_in_flags(
      Core.valid_targets(
        Core.mention_table_at(Core.trim_effective_table(nodes, threshold), watchIndex),
        Core.node_list_length(nodes),
      ),
      flags,
    ),
  ) == True{} : Bool},
) -> {Bool.or(
  Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
  Core.all_mentions_contained(
    Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex),
    Core.kept_indices_from_flags(flags, 0n),
  ),
) == True{} : Bool}:
  with_bool(
    {Bool.or(
      Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
      Core.all_mentions_contained(
        Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex),
        Core.kept_indices_from_flags(flags, 0n),
      ),
    ) == True{} : Bool},
    Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex),
    +hContainsTrue =>
      +hAt = Equal.trans(
        Bool,
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), Nat.add(watchIndex, 0n)),
        Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex),
        True{},
        Equal.cong(
          Nat,
          Bool,
          x => Core.contains_index(Core.kept_indices_from_flags(flags, 0n), x),
          Nat.add(watchIndex, 0n),
          watchIndex,
          nat_add_zero(watchIndex),
        ),
        hContainsTrue,
      )
      +hFlagTrue = kept_contains_flag_of_contains(flags, 0n, watchIndex, hAt)
      +hNotFalse = bool_not_true_false(Core.bool_list_at(flags, watchIndex), hFlagTrue)
      +hTableMentions = bool_or_true_elim_left_false(
        Bool.not(Core.bool_list_at(flags, watchIndex)),
        mentions_true_in_flags(
          Core.valid_targets(
            Core.mention_table_at(Core.trim_effective_table(nodes, threshold), watchIndex),
            Core.node_list_length(nodes),
          ),
          flags,
        ),
        hNotFalse,
        hFlagClosed,
      )
      +hListEq = trim_mentions_at_eq_table(nodes, watchIndex, threshold)
      +hMentionsEq = Equal.cong(
        +List<Nat>,
        Bool,
        xs => mentions_true_in_flags(xs, flags),
        Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex),
        Core.valid_targets(
          Core.mention_table_at(Core.trim_effective_table(nodes, threshold), watchIndex),
          Core.node_list_length(nodes),
        ),
        hListEq,
      )
      +hMentionsTrue = Equal.trans(
        Bool,
        mentions_true_in_flags(Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex), flags),
        mentions_true_in_flags(
          Core.valid_targets(
            Core.mention_table_at(Core.trim_effective_table(nodes, threshold), watchIndex),
            Core.node_list_length(nodes),
          ),
          flags,
        ),
        True{},
        hMentionsEq,
        hTableMentions,
      )
      +hClosed = all_mentions_contained_of_flags_true(
        Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex),
        flags,
        hMentionsTrue,
      )
      bool_or_true_right_any(
        Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
        Core.all_mentions_contained(
          Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex),
          Core.kept_indices_from_flags(flags, 0n),
        ),
        hClosed,
      ),
    +hContainsFalse =>
      bool_or_true_left(
        Bool.not(Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex)),
        Core.all_mentions_contained(
          Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, watchIndex),
          Core.kept_indices_from_flags(flags, 0n),
        ),
        bool_not_false_true(
          Core.contains_index(Core.kept_indices_from_flags(flags, 0n), watchIndex),
          hContainsFalse,
        ),
      ),
  )

# The trim mentions-closed loop holds from the initial closure state.
def trim_mentions_closed_loop_go(
  +nodes: +List<Core.TrimNode>,
  +threshold: Nat,
  +remaining: Nat,
  +index: Nat,
  +hspan: {Nat.add(remaining, index) == Core.node_list_length(nodes) : Nat},
) -> {Core.trim_mentions_closed_loop(
  Core.TrimRequest{nodes, threshold},
  Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
  remaining,
  index,
) == True{} : Bool}:
  match remaining:
    case 0n:
      {==}
    case 1n+p:
      +n = Core.node_list_length(nodes)
      +initial = Core.trim_seed_flags(nodes, threshold)
      +table = Core.trim_effective_table(nodes, threshold)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, table, state)
      +hSpanNext = Equal.trans(
        Nat,
        Nat.add(p, Nat.add(1n, index)),
        Nat.add(1n, Nat.add(p, index)),
        n,
        nat_add_succ_right(p, index),
        hspan,
      )
      +hLt = Equal.trans(
        Bool,
        Nat.is_lt(index, n),
        Nat.is_lt(index, Nat.add(1n, Nat.add(p, index))),
        True{},
        Equal.cong(
          Nat,
          Bool,
          x => Nat.is_lt(index, x),
          n,
          Nat.add(1n, Nat.add(p, index)),
          Equal.sym(Nat, Nat.add(1n, Nat.add(p, index)), n, hspan),
        ),
        nat_lt_succ_add(index, p),
      )
      +hlen = trim_seed_flags_length(nodes, threshold)
      +hInv = initial_state_invariant(table, n, initial, index)
      +hTableClosed = process_queue_closed_at(
        n,
        n,
        table,
        state,
        index,
        hlen,
        hInv,
      )
      +hClause = trim_mentions_clause_from_flags(
        nodes,
        threshold,
        finalFlags,
        index,
        hTableClosed,
      )
      +hRec = trim_mentions_closed_loop_go(
        nodes,
        threshold,
        p,
        Nat.add(1n, index),
        hSpanNext,
      )
      bool_and_true_intro(
        Bool.or(
          Bool.not(Core.contains_index(
            Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
            index,
          )),
          Core.all_mentions_contained(
            Core.trim_mentions_at(Core.TrimRequest{nodes, threshold}, index),
            Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
          ),
        ),
        Core.trim_mentions_closed_loop(
          Core.TrimRequest{nodes, threshold},
          Core.trimmed_indices(Core.TrimRequest{nodes, threshold}),
          p,
          Nat.add(1n, index),
        ),
        hClause,
        hRec,
      )

# The trim mentions-closed law holds for every trim request.
def trim_mentions_closed_proof(
  req: Core.TrimRequest,
) -> {Core.trim_mentions_closed(req, Core.trimmed_indices(req)) == True{} : Bool}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      trim_mentions_closed_loop_go(
        nodes,
        threshold,
        Core.node_list_length(nodes),
        0n,
        nat_add_zero(Core.node_list_length(nodes)),
      )

# trimmed_indices is ordered.
def trim_indices_ordered_proof(
  req: Core.TrimRequest,
) -> {Core.indices_ordered(Core.trimmed_indices(req)) == True{} : Bool}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      +n = Core.node_list_length(nodes)
      +initial = Core.trim_seed_flags(nodes, threshold)
      +table = Core.trim_effective_table(nodes, threshold)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, table, state)
      kept_ordered(finalFlags, 0n)

# trimmed_indices stays inside the node list.
def trim_indices_in_bounds_proof(
  req: Core.TrimRequest,
) -> {Core.all_indices_below(Core.trimmed_indices(req), Core.trim_node_count(req)) == True{} : Bool}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      +n = Core.node_list_length(nodes)
      +initial = Core.trim_seed_flags(nodes, threshold)
      +table = Core.trim_effective_table(nodes, threshold)
      +state: Core.ClosureState = Core.ClosureState{initial, Core.queue_from_flags(initial, 0n)}
      +finalFlags = Core.process_queue(n, n, table, state)
      +hlenInitial = trim_seed_flags_length(nodes, threshold)
      +hlenFinal = process_queue_length(n, n, table, state, hlenInitial)
      +hBelow = kept_below_length(finalFlags, 0n)
      +hBound = Equal.trans(
        Nat,
        Nat.add(bool_list_length(finalFlags), 0n),
        bool_list_length(finalFlags),
        n,
        nat_add_zero(bool_list_length(finalFlags)),
        hlenFinal,
      )
      +hCong = Equal.cong(
        Nat,
        Bool,
        x => Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), x),
        Nat.add(bool_list_length(finalFlags), 0n),
        n,
        hBound,
      )
      Equal.trans(
        Bool,
        Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), n),
        Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), Nat.add(bool_list_length(finalFlags), 0n)),
        True{},
        Equal.sym(
          Bool,
          Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), Nat.add(bool_list_length(finalFlags), 0n)),
          Core.all_indices_below(Core.kept_indices_from_flags(finalFlags, 0n), n),
          hCong,
        ),
        hBelow,
      )

# At-or-above-threshold nodes follow their above-threshold mentions.
def trim_effective_above_eq(
  +nodes: +List<Core.TrimNode>,
  +index: Nat,
  +threshold: Nat,
  +hSeed: {Core.trim_seed_step(nodes, index, threshold) == True{} : Bool},
) -> {Core.trim_mentions_step(nodes, index, threshold) == Core.node_above_mentions_at(nodes, index) : +List<Nat>}:
  match nodes index:
    case Nil{} _:
      Empty.absurd(
        {Core.trim_mentions_step(Nil{}, index, threshold) == Core.node_above_mentions_at(Nil{}, index) : +List<Nat>},
        no_false_true(hSeed),
      )
    case Core.TrimNode{+level, +mentions, +keptBelow} <> (+rest) 0n:
      with_bool(
        {Core.trim_mentions_step(
          Core.TrimNode{level, mentions, keptBelow} <> rest,
          0n,
          threshold,
        ) == Core.node_above_mentions_at(
          Core.TrimNode{level, mentions, keptBelow} <> rest,
          0n,
        ) : +List<Nat>},
        Nat.is_ge(level, threshold),
        +hGeTrue =>
          Equal.cong(
            Bool,
            +List<Nat>,
            keep => Core.choose_mentions(keep, mentions, keptBelow),
            Nat.is_ge(level, threshold),
            True{},
            hGeTrue,
          ),
        +hGeFalse =>
          absurd_false_true(
            {Core.trim_mentions_step(
              Core.TrimNode{level, mentions, keptBelow} <> rest,
              0n,
              threshold,
            ) == Core.node_above_mentions_at(
              Core.TrimNode{level, mentions, keptBelow} <> rest,
              0n,
            ) : +List<Nat>},
            Nat.is_ge(level, threshold),
            hGeFalse,
            hSeed,
          ),
      )
    case _ <> (+rest) 1n+p:
      trim_effective_above_eq(rest, p, threshold, hSeed)

# Below-threshold nodes follow their kept-below mentions.
def trim_effective_below_eq(
  +nodes: +List<Core.TrimNode>,
  +index: Nat,
  +threshold: Nat,
  +hSeedFalse: {Core.trim_seed_step(nodes, index, threshold) == False{} : Bool},
) -> {Core.trim_mentions_step(nodes, index, threshold) == Core.node_below_mentions_at(nodes, index) : +List<Nat>}:
  match nodes index:
    case Nil{} _:
      {==}
    case Core.TrimNode{+level, +mentions, +keptBelow} <> (+rest) 0n:
      with_bool(
        {Core.trim_mentions_step(
          Core.TrimNode{level, mentions, keptBelow} <> rest,
          0n,
          threshold,
        ) == Core.node_below_mentions_at(
          Core.TrimNode{level, mentions, keptBelow} <> rest,
          0n,
        ) : +List<Nat>},
        Nat.is_ge(level, threshold),
        +hGeTrue =>
          absurd_false_true(
            {Core.trim_mentions_step(
              Core.TrimNode{level, mentions, keptBelow} <> rest,
              0n,
              threshold,
            ) == Core.node_below_mentions_at(
              Core.TrimNode{level, mentions, keptBelow} <> rest,
              0n,
            ) : +List<Nat>},
            Nat.is_ge(level, threshold),
            hSeedFalse,
            hGeTrue,
          ),
        +hGeFalse =>
          Equal.cong(
            Bool,
            +List<Nat>,
            keep => Core.choose_mentions(keep, mentions, keptBelow),
            Nat.is_ge(level, threshold),
            False{},
            hGeFalse,
          ),
      )
    case _ <> (+rest) 1n+p:
      trim_effective_below_eq(rest, p, threshold, hSeedFalse)

# The at-or-above law holds for every trim request and index.
def trim_effective_mentions_at_or_above_proof(
  req: Core.TrimRequest,
  index: Nat,
  hSeed: {Core.trim_is_seed(req, index) == True{} : Bool},
) -> {Core.trim_mentions_at(req, index) == Core.trim_above_mentions_at(req, index) : +List<Nat>}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      +stepEq = trim_effective_above_eq(nodes, index, threshold, hSeed)
      Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.valid_targets(xs, Core.node_list_length(nodes)),
        Core.trim_mentions_step(nodes, index, threshold),
        Core.node_above_mentions_at(nodes, index),
        stepEq,
      )

# The below-threshold law holds for every trim request and index.
def trim_effective_mentions_below_proof(
  req: Core.TrimRequest,
  index: Nat,
  hSeedFalse: {Core.trim_is_seed(req, index) == False{} : Bool},
) -> {Core.trim_mentions_at(req, index) == Core.trim_below_mentions_at(req, index) : +List<Nat>}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      +stepEq = trim_effective_below_eq(nodes, index, threshold, hSeedFalse)
      Equal.cong(
        +List<Nat>,
        +List<Nat>,
        xs => Core.valid_targets(xs, Core.node_list_length(nodes)),
        Core.trim_mentions_step(nodes, index, threshold),
        Core.node_below_mentions_at(nodes, index),
        stepEq,
      )

# Zero is never at least a positive number.
def nat_ge_zero_succ_false(+n: Nat) -> {Nat.is_ge(0n, Nat.add(1n, n)) == False{} : Bool}:
  {==}

# At-least shifts with a successor on both sides.
def nat_ge_succ_succ_eq(+a: Nat, +b: Nat) -> {Nat.is_ge(Nat.add(1n, a), Nat.add(1n, b)) == Nat.is_ge(a, b) : Bool}:
  {==}

# An out-of-range index has no effective mention row.
def trim_mentions_step_out_of_bounds(
  +nodes: +List<Core.TrimNode>,
  +index: Nat,
  +threshold: Nat,
  +hge: {Nat.is_ge(index, Core.node_list_length(nodes)) == True{} : Bool},
) -> {Core.trim_mentions_step(nodes, index, threshold) == Nil{} : +List<Nat>}:
  match nodes index:
    case Nil{} _:
      {==}
    case Core.TrimNode{+level, +mentions, +kept} <> (+rest) 0n:
      absurd_false_true(
        {Core.trim_mentions_step(
          Core.TrimNode{level, mentions, kept} <> rest,
          0n,
          threshold,
        ) == Nil{} : +List<Nat>},
        Nat.is_ge(0n, Nat.add(1n, Core.node_list_length(rest))),
        nat_ge_zero_succ_false(Core.node_list_length(rest)),
        hge,
      )
    case _ <> (+rest) 1n+p:
      +shift = nat_ge_succ_succ_eq(p, Core.node_list_length(rest))
      +hTail = Equal.trans(
        Bool,
        Nat.is_ge(p, Core.node_list_length(rest)),
        Nat.is_ge(Nat.add(1n, p), Nat.add(1n, Core.node_list_length(rest))),
        True{},
        Equal.sym(
          Bool,
          Nat.is_ge(Nat.add(1n, p), Nat.add(1n, Core.node_list_length(rest))),
          Nat.is_ge(p, Core.node_list_length(rest)),
          shift,
        ),
        hge,
      )
      trim_mentions_step_out_of_bounds(rest, p, threshold, hTail)

# The out-of-bounds law holds for every trim request and index.
def trim_out_of_bounds_proof(
  req: Core.TrimRequest,
  index: Nat,
  hge: {Nat.is_ge(index, Core.trim_node_count(req)) == True{} : Bool},
) -> {Core.trim_mentions_at(req, index) == [] : +List<Nat>}:
  match req:
    case Core.TrimRequest{+nodes, +threshold}:
      +stepEq = trim_mentions_step_out_of_bounds(nodes, index, threshold, hge)
      Equal.trans(
        +List<Nat>,
        Core.valid_targets(Core.trim_mentions_step(nodes, index, threshold), Core.node_list_length(nodes)),
        Core.valid_targets(Nil{}, Core.node_list_length(nodes)),
        Nil{},
        Equal.cong(
          +List<Nat>,
          +List<Nat>,
          xs => Core.valid_targets(xs, Core.node_list_length(nodes)),
          Core.trim_mentions_step(nodes, index, threshold),
          Nil{},
          stepEq,
        ),
        {==},
      )
