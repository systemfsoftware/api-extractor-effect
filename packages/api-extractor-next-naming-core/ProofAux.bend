# Helper definitions and lemmas for the naming-core proofs. Nothing here states a law; LAWS.bend is
# frozen and untouched.

import Base
import ./Core.bend as Core

# ---------- Proposition basics ----------

def discBool(b: Bool) -> Type:
  match b:
    case False{}:
      Unit
    case True{}:
      Empty

def noFalseTrue(e: {False{} == True{} : Bool}) -> Empty:
  %e : discBool(_)
  Unit{}

def absurdFalseTrue(-A: Type, e: {False{} == True{} : Bool}) -> A:
  Empty.absurd(A, noFalseTrue(e))

def falseEqTrueElim(b: Bool, h: {b == False{} : Bool}, g: {b == True{} : Bool}) -> Empty:
  match b:
    case False{}:
      noFalseTrue(g)
    case True{}:
      noFalseTrue(Equal.sym(Bool, True{}, False{}, h))

# ---------- Bool algebra ----------

def or_false(x: Bool) -> {Bool.or(x, False{}) == x : Bool}:
  match x:
    case False{}:
      {==}
    case True{}:
      {==}

def false_or(x: Bool) -> {Bool.or(False{}, x) == x : Bool}:
  {==}

def or_true_right(x: Bool) -> {Bool.or(x, True{}) == True{} : Bool}:
  match x:
    case False{}:
      {==}
    case True{}:
      {==}

def or_assoc(a: Bool, +b: Bool, +c: Bool) -> {Bool.or(Bool.or(a, b), c) == Bool.or(a, Bool.or(b, c)) : Bool}:
  match a:
    case False{}:
      {==}
    case True{}:
      {==}

def or_comm(a: Bool, +b: Bool) -> {Bool.or(a, b) == Bool.or(b, a) : Bool}:
  match a b:
    case False{} False{}:
      {==}
    case False{} True{}:
      {==}
    case True{} False{}:
      {==}
    case True{} True{}:
      {==}

def and_true(a: Bool) -> {Bool.and(a, True{}) == a : Bool}:
  match a:
    case False{}:
      {==}
    case True{}:
      {==}

def and_left(a: Bool, b: Bool) -> {Bool.and(a, b) == True{} : Bool} -> {a == True{} : Bool}:
  match a:
    case False{}:
      h => h
    case True{}:
      h => {==}

def and_right(a: Bool, b: Bool) -> {Bool.and(a, b) == True{} : Bool} -> {b == True{} : Bool}:
  match a:
    case False{}:
      h => absurdFalseTrue({b == True{} : Bool}, h)
    case True{}:
      h => h

def and_intro(a: Bool, b: Bool) -> {a == True{} : Bool} -> {b == True{} : Bool} -> {Bool.and(a, b) == True{} : Bool}:
  match a:
    case False{}:
      hA => hB => absurdFalseTrue({Bool.and(False{}, b) == True{} : Bool}, hA)
    case True{}:
      hA => hB => hB

def and_false_right(a: Bool) -> {Bool.and(a, False{}) == False{} : Bool}:
  match a:
    case False{}:
      {==}
    case True{}:
      {==}

def not_true_false(b: Bool) -> {b == True{} : Bool} -> {Bool.not(b) == False{} : Bool}:
  match b:
    case True{}:
      h => {==}
    case False{}:
      h => absurdFalseTrue({Bool.not(False{}) == False{} : Bool}, h)

def not_false_true(b: Bool) -> {b == False{} : Bool} -> {Bool.not(b) == True{} : Bool}:
  match b:
    case True{}:
      h => absurdFalseTrue({Bool.not(True{}) == True{} : Bool}, Equal.sym(Bool, True{}, False{}, h))
    case False{}:
      h => {==}

def pick_or(c: Bool, +b: Bool) -> {Bool.pick(Unit -> Bool, c, _ => True{}, _ => b)(Unit{}) == Bool.or(c, b) : Bool}:
  match c:
    case False{}:
      {==}
    case True{}:
      {==}

# ---------- Nat arithmetic ----------

def add_zero(a: Nat) -> {Nat.add(a, 0n) == a : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      %add_zero(p) : {1n+Nat.add(p, 0n) == 1n+_ : Nat}
      {==}

def add_succ_right(a: Nat, -b: Nat) -> {Nat.add(a, 1n+b) == 1n+Nat.add(a, b) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      %add_succ_right(p, b) : {1n+Nat.add(p, 1n+b) == 1n+_ : Nat}
      {==}

def add_assoc(a: Nat, -b: Nat, -c: Nat) -> {Nat.add(Nat.add(a, b), c) == Nat.add(a, Nat.add(b, c)) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      %add_assoc(p, b, c) : {1n+Nat.add(Nat.add(p, b), c) == 1n+_ : Nat}
      {==}

def add_comm(a: Nat, +b: Nat) -> {Nat.add(a, b) == Nat.add(b, a) : Nat}:
  match a:
    case 0n:
      %add_zero(b) : {_ == Nat.add(b, 0n) : Nat}
      {==}
    case 1n+p:
      %Equal.sym(Nat, Nat.add(b, 1n+p), 1n+Nat.add(b, p), add_succ_right(b, p)) : {1n+Nat.add(p, b) == _ : Nat}
      %add_comm(p, b) : {1n+Nat.add(p, b) == 1n+_ : Nat}
      {==}

# ---------- List append and reverse ----------

def append_nat(+xs: +List<Nat>, +ys: +List<Nat>) -> +List<Nat>:
  match xs:
    case Nil{}:
      ys
    case x <> (+rest):
      x <> append_nat(rest, ys)

def append_nil_right(+xs: +List<Nat>) -> {append_nat(xs, Nil{}) == xs : +List<Nat>}:
  match xs:
    case Nil{}:
      {==}
    case x <> (+rest):
      %append_nil_right(rest) : {x <> append_nat(rest, Nil{}) == x <> _ : +List<Nat>}
      {==}

def append_assoc(+xs: +List<Nat>, +ys: +List<Nat>, +zs: +List<Nat>) -> {append_nat(append_nat(xs, ys), zs) == append_nat(xs, append_nat(ys, zs)) : +List<Nat>}:
  match xs:
    case Nil{}:
      {==}
    case x <> (+rest):
      %append_assoc(rest, ys, zs) : {x <> append_nat(append_nat(rest, ys), zs) == x <> _ : +List<Nat>}
      {==}

def reverse_go_append(+xs: +List<Nat>, +acc: +List<Nat>) -> {List.reverse.go(&2, Nat, xs, acc) == append_nat(List.reverse.go(&2, Nat, xs, Nil{}), acc) : +List<Nat>}:
  match xs:
    case Nil{}:
      {==}
    case x <> (+rest):
      +ih = reverse_go_append(rest, x <> acc)
      +ih2 = reverse_go_append(rest, x <> Nil{})
      +sym2 = Equal.sym(+List<Nat>, List.reverse.go(&2, Nat, rest, x <> Nil{}), append_nat(List.reverse.go(&2, Nat, rest, Nil{}), x <> Nil{}), ih2)
      %sym2 : {List.reverse.go(&2, Nat, rest, x <> acc) == append_nat(_, acc) : +List<Nat>}
      +sym1 = Equal.sym(+List<Nat>, List.reverse.go(&2, Nat, rest, x <> acc), append_nat(List.reverse.go(&2, Nat, rest, Nil{}), x <> acc), ih)
      %sym1 : {_ == append_nat(append_nat(List.reverse.go(&2, Nat, rest, Nil{}), x <> Nil{}), acc) : +List<Nat>}
      +ass = append_assoc(List.reverse.go(&2, Nat, rest, Nil{}), x <> Nil{}, acc)
      +sass = Equal.sym(+List<Nat>, append_nat(append_nat(List.reverse.go(&2, Nat, rest, Nil{}), x <> Nil{}), acc), append_nat(List.reverse.go(&2, Nat, rest, Nil{}), append_nat(x <> Nil{}, acc)), ass)
      %sass : {append_nat(List.reverse.go(&2, Nat, rest, Nil{}), x <> acc) == _ : +List<Nat>}
      {==}

def reverse_cons(+x: Nat, +xs: +List<Nat>) -> {List.reverse(&2, Nat, x <> xs) == append_nat(List.reverse(&2, Nat, xs), x <> Nil{}) : +List<Nat>}:
  reverse_go_append(xs, x <> Nil{})

# ---------- List lengths ----------

def len_loop(+xs: +List<Nat>, +acc: Nat) -> {Core.nat_list_length_loop(xs, acc) == Nat.add(acc, Core.list_length(xs)) : Nat}:
  match xs:
    case Nil{}:
      Equal.sym(Nat, Nat.add(acc, 0n), acc, add_zero(acc))
    case x <> (+rest):
      +ih1 = len_loop(rest, Nat.add(acc, 1n))
      +ih2 = len_loop(rest, 1n)
      +sih2 = Equal.sym(Nat, Core.nat_list_length_loop(rest, 1n), Nat.add(1n, Core.list_length(rest)), ih2)
      %sih2 : {Core.nat_list_length_loop(rest, Nat.add(acc, 1n)) == Nat.add(acc, _) : Nat}
      +sih1 = Equal.sym(Nat, Core.nat_list_length_loop(rest, Nat.add(acc, 1n)), Nat.add(Nat.add(acc, 1n), Core.list_length(rest)), ih1)
      %sih1 : {_ == Nat.add(acc, Nat.add(1n, Core.list_length(rest))) : Nat}
      add_assoc(acc, 1n, Core.list_length(rest))

def list_length_cons(+x: Nat, +rest: +List<Nat>) -> {Core.list_length(x <> rest) == Nat.add(1n, Core.list_length(rest)) : Nat}:
  len_loop(rest, 1n)

def list_length_append(+xs: +List<Nat>, +ys: +List<Nat>) -> {Core.list_length(append_nat(xs, ys)) == Nat.add(Core.list_length(xs), Core.list_length(ys)) : Nat}:
  match xs:
    case Nil{}:
      {==}
    case x <> (+rest):
      +ih = list_length_append(rest, ys)
      +consR = list_length_cons(x, rest)
      +sconsR = Equal.sym(Nat, Core.list_length(x <> rest), Nat.add(1n, Core.list_length(rest)), consR)
      %sconsR : {Core.list_length(x <> append_nat(rest, ys)) == Nat.add(_, Core.list_length(ys)) : Nat}
      +consL = list_length_cons(x, append_nat(rest, ys))
      +sconsL = Equal.sym(Nat, Core.list_length(x <> append_nat(rest, ys)), Nat.add(1n, Core.list_length(append_nat(rest, ys))), consL)
      %sconsL : {_ == Nat.add(Nat.add(1n, Core.list_length(rest)), Core.list_length(ys)) : Nat}
      +sih = Equal.sym(Nat, Core.list_length(append_nat(rest, ys)), Nat.add(Core.list_length(rest), Core.list_length(ys)), ih)
      %sih : {Nat.add(1n, _) == Nat.add(Nat.add(1n, Core.list_length(rest)), Core.list_length(ys)) : Nat}
      {==}

def rev_go_len(+xs: +List<Nat>, +acc: +List<Nat>) -> {Core.list_length(List.reverse.go(&2, Nat, xs, acc)) == Nat.add(Core.list_length(acc), Core.list_length(xs)) : Nat}:
  match xs:
    case Nil{}:
      Equal.sym(Nat, Nat.add(Core.list_length(acc), 0n), Core.list_length(acc), add_zero(Core.list_length(acc)))
    case x <> (+rest):
      +ih = rev_go_len(rest, x <> acc)
      +cr = list_length_cons(x, rest)
      +scr = Equal.sym(Nat, Core.list_length(x <> rest), Nat.add(1n, Core.list_length(rest)), cr)
      %scr : {Core.list_length(List.reverse.go(&2, Nat, rest, x <> acc)) == Nat.add(Core.list_length(acc), _) : Nat}
      +sih = Equal.sym(Nat, Core.list_length(List.reverse.go(&2, Nat, rest, x <> acc)), Nat.add(Core.list_length(x <> acc), Core.list_length(rest)), ih)
      %sih : {_ == Nat.add(Core.list_length(acc), Nat.add(1n, Core.list_length(rest))) : Nat}
      +lc = list_length_cons(x, acc)
      +slc = Equal.sym(Nat, Core.list_length(x <> acc), Nat.add(1n, Core.list_length(acc)), lc)
      %slc : {Nat.add(_, Core.list_length(rest)) == Nat.add(Core.list_length(acc), Nat.add(1n, Core.list_length(rest))) : Nat}
      Equal.sym(Nat, Nat.add(Core.list_length(acc), 1n+Core.list_length(rest)), Nat.add(Nat.add(1n, Core.list_length(acc)), Core.list_length(rest)), add_succ_right(Core.list_length(acc), Core.list_length(rest)))

def reverse_length(+xs: +List<Nat>) -> {Core.list_length(List.reverse(&2, Nat, xs)) == Core.list_length(xs) : Nat}:
  rev_go_len(xs, Nil{})

# ---------- List membership and counting ----------

def list_contains_cons(+x: Nat, +rest: +List<Nat>, +tok: Nat) -> {Core.list_contains(x <> rest, tok) == Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)) : Bool}:
  pick_or(Nat.is_eq(x, tok), Core.list_contains(rest, tok))

def or_assoc_eq(a: Bool, +b: Bool, +c: Bool) -> {Bool.or(a, Bool.or(b, c)) == Bool.or(Bool.or(a, b), c) : Bool}:
  Equal.sym(Bool, Bool.or(Bool.or(a, b), c), Bool.or(a, Bool.or(b, c)), or_assoc(a, b, c))

def contains_append(+xs: +List<Nat>, +ys: +List<Nat>, +tok: Nat) -> {Core.list_contains(append_nat(xs, ys), tok) == Bool.or(Core.list_contains(xs, tok), Core.list_contains(ys, tok)) : Bool}:
  match xs:
    case Nil{}:
      {==}
    case (+x) <> (+rest):
      +cy = Core.list_contains(ys, tok)
      +consL = list_contains_cons(x, append_nat(rest, ys), tok)
      %Equal.sym(Bool, Core.list_contains(x <> append_nat(rest, ys), tok), Bool.or(Nat.is_eq(x, tok), Core.list_contains(append_nat(rest, ys), tok)), consL) : {_ == Bool.or(Core.list_contains(x <> rest, tok), cy) : Bool}
      +consR = list_contains_cons(x, rest, tok)
      %Equal.sym(Bool, Core.list_contains(x <> rest, tok), Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)), consR) : {Bool.or(Nat.is_eq(x, tok), Core.list_contains(append_nat(rest, ys), tok)) == Bool.or(_, cy) : Bool}
      %or_assoc_eq(Nat.is_eq(x, tok), Core.list_contains(rest, tok), cy) : {Bool.or(Nat.is_eq(x, tok), Core.list_contains(append_nat(rest, ys), tok)) == _ : Bool}
      +ih = contains_append(rest, ys, tok)
      %Equal.sym(Bool, Core.list_contains(append_nat(rest, ys), tok), Bool.or(Core.list_contains(rest, tok), cy), ih) : {Bool.or(Nat.is_eq(x, tok), _) == Bool.or(Nat.is_eq(x, tok), Bool.or(Core.list_contains(rest, tok), cy)) : Bool}
      {==}

def contains_prepend_all(+xs: +List<Nat>, +acc: +List<Nat>, +tok: Nat) -> {Core.list_contains(Core.prepend_all(xs, acc), tok) == Bool.or(Core.list_contains(xs, tok), Core.list_contains(acc, tok)) : Bool}:
  match xs:
    case Nil{}:
      {==}
    case (+x) <> (+rest):
      +ca = Core.list_contains(acc, tok)
      +consL = list_contains_cons(x, Core.prepend_all(rest, acc), tok)
      %Equal.sym(Bool, Core.list_contains(x <> Core.prepend_all(rest, acc), tok), Bool.or(Nat.is_eq(x, tok), Core.list_contains(Core.prepend_all(rest, acc), tok)), consL) : {_ == Bool.or(Core.list_contains(x <> rest, tok), ca) : Bool}
      +consR = list_contains_cons(x, rest, tok)
      %Equal.sym(Bool, Core.list_contains(x <> rest, tok), Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)), consR) : {Bool.or(Nat.is_eq(x, tok), Core.list_contains(Core.prepend_all(rest, acc), tok)) == Bool.or(_, ca) : Bool}
      %or_assoc_eq(Nat.is_eq(x, tok), Core.list_contains(rest, tok), ca) : {Bool.or(Nat.is_eq(x, tok), Core.list_contains(Core.prepend_all(rest, acc), tok)) == _ : Bool}
      +ih = contains_prepend_all(rest, acc, tok)
      %Equal.sym(Bool, Core.list_contains(Core.prepend_all(rest, acc), tok), Bool.or(Core.list_contains(rest, tok), ca), ih) : {Bool.or(Nat.is_eq(x, tok), _) == Bool.or(Nat.is_eq(x, tok), Bool.or(Core.list_contains(rest, tok), ca)) : Bool}
      {==}

def contains_collect_exports(+entries: +List<Core.NameEntry>, +acc: +List<Nat>, +tok: Nat) -> {Core.list_contains(Core.collect_exports_loop(entries, acc), tok) == Bool.or(Core.export_name_used_loop(entries, tok), Core.list_contains(acc, tok)) : Bool}:
  match entries:
    case Nil{}:
      {==}
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest):
      +ur = Core.export_name_used_loop(rest, tok)
      +ca = Core.list_contains(acc, tok)
      +po = pick_or(Core.list_contains(exports, tok), ur)
      +spo = Equal.sym(Bool, Core.export_name_used_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, tok), Bool.or(Core.list_contains(exports, tok), ur), po)
      %spo : {Core.list_contains(Core.collect_exports_loop(rest, Core.prepend_all(exports, acc)), tok) == Bool.or(_, ca) : Bool}
      +ih = contains_collect_exports(rest, Core.prepend_all(exports, acc), tok)
      %Equal.sym(Bool, Core.list_contains(Core.collect_exports_loop(rest, Core.prepend_all(exports, acc)), tok), Bool.or(ur, Core.list_contains(Core.prepend_all(exports, acc), tok)), ih) : {_ == Bool.or(Bool.or(Core.list_contains(exports, tok), ur), ca) : Bool}
      +cp = contains_prepend_all(exports, acc, tok)
      %Equal.sym(Bool, Core.list_contains(Core.prepend_all(exports, acc), tok), Bool.or(Core.list_contains(exports, tok), ca), cp) : {Bool.or(ur, _) == Bool.or(Bool.or(Core.list_contains(exports, tok), ur), ca) : Bool}
      %Equal.sym(Bool, Bool.or(ur, Bool.or(Core.list_contains(exports, tok), ca)), Bool.or(Bool.or(ur, Core.list_contains(exports, tok)), ca), or_assoc_eq(ur, Core.list_contains(exports, tok), ca)) : {_ == Bool.or(Bool.or(Core.list_contains(exports, tok), ur), ca) : Bool}
      %Equal.sym(Bool, Bool.or(ur, Core.list_contains(exports, tok)), Bool.or(Core.list_contains(exports, tok), ur), or_comm(ur, Core.list_contains(exports, tok))) : {Bool.or(_, ca) == Bool.or(Bool.or(Core.list_contains(exports, tok), ur), ca) : Bool}
      {==}

# ---------- Entry counts ----------

def entry_count_shift(+entries: +List<Core.NameEntry>, +acc: Nat) -> {Core.entry_count_loop(entries, acc) == Nat.add(acc, Core.entry_count_loop(entries, 0n)) : Nat}:
  match entries:
    case Nil{}:
      Equal.sym(Nat, Nat.add(acc, 0n), acc, add_zero(acc))
    case (+e) <> (+rest):
      +ih1 = entry_count_shift(rest, Nat.add(acc, 1n))
      +ih2 = entry_count_shift(rest, 1n)
      +sih2 = Equal.sym(Nat, Core.entry_count_loop(rest, 1n), Nat.add(1n, Core.entry_count_loop(rest, 0n)), ih2)
      %sih2 : {Core.entry_count_loop(rest, Nat.add(acc, 1n)) == Nat.add(acc, _) : Nat}
      +sih1 = Equal.sym(Nat, Core.entry_count_loop(rest, Nat.add(acc, 1n)), Nat.add(Nat.add(acc, 1n), Core.entry_count_loop(rest, 0n)), ih1)
      %sih1 : {_ == Nat.add(acc, Nat.add(1n, Core.entry_count_loop(rest, 0n))) : Nat}
      add_assoc(acc, 1n, Core.entry_count_loop(rest, 0n))

def entry_count_cons(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>) -> {Core.entry_count_loop(entry <> rest, 0n) == Nat.add(1n, Core.entry_count_loop(rest, 0n)) : Nat}:
  entry_count_shift(rest, 1n)

# ---------- Fold helpers ----------

def fold_names(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>) -> +List<Nat>:
  Core.assign_loop(entries, globals, default_token, used, Nil{})

def fold_choice(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +idx: Nat) -> Nat:
  match entries idx:
    case Nil{} _:
      0n
    case (+entry) <> (+rest) 0n:
      Core.choose_name_for(entry, globals, default_token, used)
    case (+entry) <> (+rest) 1n+p:
      +chosen = Core.choose_name_for(entry, globals, default_token, used)
      fold_choice(rest, globals, default_token, chosen <> used, p)

def assign_loop_decompose(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +acc: +List<Nat>) -> {Core.assign_loop(entries, globals, default_token, used, acc) == append_nat(List.reverse(&2, Nat, acc), Core.assign_loop(entries, globals, default_token, used, Nil{})) : +List<Nat>}:
  match entries:
    case Nil{}:
      Equal.sym(+List<Nat>, append_nat(List.reverse(&2, Nat, acc), Nil{}), List.reverse(&2, Nat, acc), append_nil_right(List.reverse(&2, Nat, acc)))
    case (+entry) <> (+rest):
      +chosen = Core.choose_name_for(entry, globals, default_token, used)
      +ihNil = assign_loop_decompose(rest, globals, default_token, chosen <> used, chosen <> Nil{})
      %Equal.sym(+List<Nat>, Core.assign_loop(rest, globals, default_token, chosen <> used, chosen <> Nil{}), append_nat(List.reverse(&2, Nat, chosen <> Nil{}), Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})), ihNil) : {Core.assign_loop(rest, globals, default_token, chosen <> used, chosen <> acc) == append_nat(List.reverse(&2, Nat, acc), _) : +List<Nat>}
      +ih = assign_loop_decompose(rest, globals, default_token, chosen <> used, chosen <> acc)
      %Equal.sym(+List<Nat>, Core.assign_loop(rest, globals, default_token, chosen <> used, chosen <> acc), append_nat(List.reverse(&2, Nat, chosen <> acc), Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})), ih) : {_ == append_nat(List.reverse(&2, Nat, acc), chosen <> Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})) : +List<Nat>}
      %Equal.sym(+List<Nat>, List.reverse(&2, Nat, chosen <> acc), append_nat(List.reverse(&2, Nat, acc), chosen <> Nil{}), reverse_cons(chosen, acc)) : {append_nat(_, Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})) == append_nat(List.reverse(&2, Nat, acc), chosen <> Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})) : +List<Nat>}
      %Equal.sym(+List<Nat>, append_nat(append_nat(List.reverse(&2, Nat, acc), chosen <> Nil{}), Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})), append_nat(List.reverse(&2, Nat, acc), append_nat(chosen <> Nil{}, Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{}))), append_assoc(List.reverse(&2, Nat, acc), chosen <> Nil{}, Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{}))) : {_ == append_nat(List.reverse(&2, Nat, acc), chosen <> Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{})) : +List<Nat>}
      {==}

def assign_loop_cons(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>) -> {Core.assign_loop(entry <> rest, globals, default_token, used, Nil{}) == Core.choose_name_for(entry, globals, default_token, used) <> Core.assign_loop(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, Nil{}) : +List<Nat>}:
  assign_loop_decompose(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, Core.choose_name_for(entry, globals, default_token, used) <> Nil{})

def name_at_fold(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +idx: Nat) -> {Core.name_at(Core.assign_loop(entries, globals, default_token, used, Nil{}), idx) == fold_choice(entries, globals, default_token, used, idx) : Nat}:
  match entries idx:
    case Nil{} _:
      {==}
    case (+entry) <> (+rest) 0n:
      +chosen = Core.choose_name_for(entry, globals, default_token, used)
      +cons = assign_loop_cons(entry, rest, globals, default_token, used)
      %Equal.sym(+List<Nat>, Core.assign_loop(entry <> rest, globals, default_token, used, Nil{}), chosen <> Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{}), cons) : {Core.name_at(_, 0n) == fold_choice(entry <> rest, globals, default_token, used, 0n) : Nat}
      {==}
    case (+entry) <> (+rest) 1n+p:
      +chosen = Core.choose_name_for(entry, globals, default_token, used)
      +cons = assign_loop_cons(entry, rest, globals, default_token, used)
      %Equal.sym(+List<Nat>, Core.assign_loop(entry <> rest, globals, default_token, used, Nil{}), chosen <> Core.assign_loop(rest, globals, default_token, chosen <> used, Nil{}), cons) : {Core.name_at(_, 1n+p) == fold_choice(entry <> rest, globals, default_token, used, 1n+p) : Nat}
      name_at_fold(rest, globals, default_token, chosen <> used, p)

# ---------- Chosen-before over fold choices ----------

def choice_or_before(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +count: Nat, +tok: Nat) -> Bool:
  match count:
    case 0n:
      False{}
    case 1n+p:
      Bool.or(choice_or_before(entries, globals, default_token, used, p, tok), Nat.is_eq(fold_choice(entries, globals, default_token, used, p), tok))

def choice_or_before_cons(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +p: Nat, +tok: Nat) -> {choice_or_before(entry <> rest, globals, default_token, used, 1n+p, tok) == Bool.or(Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok), choice_or_before(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, p, tok)) : Bool}:
  match p:
    case 0n:
      Equal.sym(Bool, Bool.or(Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok), False{}), Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok), or_false(Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok)))
    case 1n+q:
      +ih = choice_or_before_cons(entry, rest, globals, default_token, used, q, tok)
      %Equal.sym(Bool, choice_or_before(entry <> rest, globals, default_token, used, 1n+q, tok), Bool.or(Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok), choice_or_before(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, q, tok)), ih) : {Bool.or(_, Nat.is_eq(fold_choice(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, q), tok)) == Bool.or(Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok), choice_or_before(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, 1n+q, tok)) : Bool}
      or_assoc(Nat.is_eq(Core.choose_name_for(entry, globals, default_token, used), tok), choice_or_before(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, q, tok), Nat.is_eq(fold_choice(rest, globals, default_token, Core.choose_name_for(entry, globals, default_token, used) <> used, q), tok))

def nb_cong(+a: Nat, +b: Nat, +tok: Nat, +e: {a == b : Nat}) -> {Nat.is_eq(a, tok) == Nat.is_eq(b, tok) : Bool}:
  Equal.cong(Nat, Bool, x => Nat.is_eq(x, tok), a, b, e)

def or_idem(b: Bool) -> {Bool.or(b, b) == b : Bool}:
  match b:
    case False{}:
      {==}
    case True{}:
      {==}

def or_swap(a: Bool, +b: Bool, +c: Bool) -> {Bool.or(a, Bool.or(b, c)) == Bool.or(b, Bool.or(a, c)) : Bool}:
  match a b c:
    case False{} False{} False{}:
      {==}
    case False{} False{} True{}:
      {==}
    case False{} True{} False{}:
      {==}
    case False{} True{} True{}:
      {==}
    case True{} False{} False{}:
      {==}
    case True{} False{} True{}:
      {==}
    case True{} True{} False{}:
      {==}
    case True{} True{} True{}:
      {==}

def choice_or_before_eq_chosen_before(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +tok: Nat) -> {choice_or_before(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx, tok) == Core.chosen_before(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok) : Bool}:
  match idx:
    case 0n:
      {==}
    case 1n+p:
      +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +po = pick_or(Nat.is_eq(Core.chosen_at(req, p), tok), Core.chosen_before_loop(req, p, tok))
      +spo = Equal.sym(Bool, Bool.pick(Unit -> Bool, Nat.is_eq(Core.chosen_at(req, p), tok), _ => True{}, _ => Core.chosen_before_loop(req, p, tok))(Unit{}), Bool.or(Nat.is_eq(Core.chosen_at(req, p), tok), Core.chosen_before_loop(req, p, tok)), po)
      %spo : {Bool.or(choice_or_before(entries, globals, default_token, u0, p, tok), Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok)) == _ : Bool}
      +nf = name_at_fold(entries, globals, default_token, u0, p)
      +snf = Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), p), fold_choice(entries, globals, default_token, u0, p), nf)
      %snf : {Bool.or(choice_or_before(entries, globals, default_token, u0, p, tok), Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok)) == Bool.or(Nat.is_eq(_, tok), Core.chosen_before_loop(req, p, tok)) : Bool}
      +ih = choice_or_before_eq_chosen_before(entries, globals, default_token, p, tok)
      %ih : {Bool.or(choice_or_before(entries, globals, default_token, u0, p, tok), Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok)) == Bool.or(Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok), _) : Bool}
      Equal.sym(Bool, Bool.or(Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok), choice_or_before(entries, globals, default_token, u0, p, tok)), Bool.or(choice_or_before(entries, globals, default_token, u0, p, tok), Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok)), or_comm(Nat.is_eq(fold_choice(entries, globals, default_token, u0, p), tok), choice_or_before(entries, globals, default_token, u0, p, tok)))

# ---------- The fold's used list at an index ----------

def fold_used(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +idx: Nat) -> +List<Nat>:
  match entries:
    case Nil{}:
      used
    case (+entry) <> (+rest):
      match idx:
        case 0n:
          used
        case 1n+p:
          +c = Core.choose_name_for(entry, globals, default_token, used)
          fold_used(rest, globals, default_token, c <> used, p)

def prefix_has(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +count: Nat, +tok: Nat) -> Bool:
  match entries:
    case Nil{}:
      False{}
    case (+entry) <> (+rest):
      match count:
        case 0n:
          False{}
        case 1n+p:
          +c = Core.choose_name_for(entry, globals, default_token, used)
          Bool.or(Nat.is_eq(c, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))

def used_contains_prefix(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +count: Nat, +tok: Nat) -> {Core.list_contains(fold_used(entries, globals, default_token, used, count), tok) == Bool.or(Core.list_contains(used, tok), prefix_has(entries, globals, default_token, used, count, tok)) : Bool}:
  match entries count:
    case Nil{} 0n:
      Equal.sym(Bool, Bool.or(Core.list_contains(used, tok), False{}), Core.list_contains(used, tok), or_false(Core.list_contains(used, tok)))
    case Nil{} 1n+p:
      Equal.sym(Bool, Bool.or(Core.list_contains(used, tok), False{}), Core.list_contains(used, tok), or_false(Core.list_contains(used, tok)))
    case (+entry) <> (+rest) 0n:
      Equal.sym(Bool, Bool.or(Core.list_contains(used, tok), False{}), Core.list_contains(used, tok), or_false(Core.list_contains(used, tok)))
    case (+entry) <> (+rest) 1n+p:
      +c = Core.choose_name_for(entry, globals, default_token, used)
      +ih = used_contains_prefix(rest, globals, default_token, c <> used, p, tok)
      +lc = list_contains_cons(c, used, tok)
      %Equal.sym(Bool, Core.list_contains(fold_used(rest, globals, default_token, c <> used, p), tok), Bool.or(Core.list_contains(c <> used, tok), prefix_has(rest, globals, default_token, c <> used, p, tok)), ih) : {_ == Bool.or(Core.list_contains(used, tok), Bool.or(Nat.is_eq(c, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))) : Bool}
      %Equal.sym(Bool, Core.list_contains(c <> used, tok), Bool.or(Nat.is_eq(c, tok), Core.list_contains(used, tok)), lc) : {Bool.or(_, prefix_has(rest, globals, default_token, c <> used, p, tok)) == Bool.or(Core.list_contains(used, tok), Bool.or(Nat.is_eq(c, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))) : Bool}
      %Equal.sym(Bool, Bool.or(Bool.or(Nat.is_eq(c, tok), Core.list_contains(used, tok)), prefix_has(rest, globals, default_token, c <> used, p, tok)), Bool.or(Nat.is_eq(c, tok), Bool.or(Core.list_contains(used, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))), or_assoc(Nat.is_eq(c, tok), Core.list_contains(used, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))) : {_ == Bool.or(Core.list_contains(used, tok), Bool.or(Nat.is_eq(c, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))) : Bool}
      or_swap(Nat.is_eq(c, tok), Core.list_contains(used, tok), prefix_has(rest, globals, default_token, c <> used, p, tok))

# ---------- Range arithmetic ----------

def le_zero(+count: Nat, +h: {Nat.is_le(count, 0n) == True{} : Bool}) -> {count == 0n : Nat}:
  match count:
    case 0n:
      {==}
    case 1n+p:
      absurdFalseTrue({1n+p == 0n : Nat}, h)

def lt_to_le(+a: Nat, +b: Nat, +h: {Nat.is_lt(a, b) == True{} : Bool}) -> {Nat.is_le(a, b) == True{} : Bool}:
  match a b:
    case 0n 0n:
      absurdFalseTrue({Nat.is_le(0n, 0n) == True{} : Bool}, h)
    case 0n 1n+q:
      {==}
    case 1n+p 0n:
      absurdFalseTrue({Nat.is_le(1n+p, 0n) == True{} : Bool}, h)
    case 1n+p 1n+q:
      lt_to_le(p, q, h)

def prefix_eq_choice_or_before(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +count: Nat, +tok: Nat, +h: {Nat.is_le(count, Core.entry_count_loop(entries, 0n)) == True{} : Bool}) -> {prefix_has(entries, globals, default_token, used, count, tok) == choice_or_before(entries, globals, default_token, used, count, tok) : Bool}:
  match entries count:
    case Nil{} 0n:
      {==}
    case Nil{} 1n+p:
      absurdFalseTrue({prefix_has(Nil{}, globals, default_token, used, 1n+p, tok) == choice_or_before(Nil{}, globals, default_token, used, 1n+p, tok) : Bool}, h)
    case (+entry) <> (+rest) 0n:
      {==}
    case (+entry) <> (+rest) 1n+p:
      +c = Core.choose_name_for(entry, globals, default_token, used)
      +cons = choice_or_before_cons(entry, rest, globals, default_token, used, p, tok)
      %Equal.sym(Bool, choice_or_before(entry <> rest, globals, default_token, used, 1n+p, tok), Bool.or(Nat.is_eq(c, tok), choice_or_before(rest, globals, default_token, c <> used, p, tok)), cons) : {Bool.or(Nat.is_eq(c, tok), prefix_has(rest, globals, default_token, c <> used, p, tok)) == _ : Bool}
      +ec = entry_count_cons(entry, rest)
      +cong = Equal.cong(Nat, Bool, x => Nat.is_le(1n+p, x), Core.entry_count_loop(entry <> rest, 0n), Nat.add(1n, Core.entry_count_loop(rest, 0n)), ec)
      +hrest = Equal.trans(Bool, Nat.is_le(1n+p, Nat.add(1n, Core.entry_count_loop(rest, 0n))), Nat.is_le(1n+p, Core.entry_count_loop(entry <> rest, 0n)), True{}, Equal.sym(Bool, Nat.is_le(1n+p, Core.entry_count_loop(entry <> rest, 0n)), Nat.is_le(1n+p, Nat.add(1n, Core.entry_count_loop(rest, 0n))), cong), h)
      +ih = prefix_eq_choice_or_before(rest, globals, default_token, c <> used, p, tok, hrest)
      %Equal.sym(Bool, prefix_has(rest, globals, default_token, c <> used, p, tok), choice_or_before(rest, globals, default_token, c <> used, p, tok), ih) : {Bool.or(Nat.is_eq(c, tok), _) == Bool.or(Nat.is_eq(c, tok), choice_or_before(rest, globals, default_token, c <> used, p, tok)) : Bool}
      {==}

def used_before_fold(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +tok: Nat) -> {Core.used_before(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok) == Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok)) : Bool}:
  pick_or(Core.export_name_used(Core.AssignNamesRequest{entries, globals, default_token}, tok), Core.chosen_before(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok))

def collect_exports_contains(+entries: +List<Core.NameEntry>, +tok: Nat) -> {Core.list_contains(Core.collect_exports_loop(entries, Nil{}), tok) == Core.export_name_used_loop(entries, tok) : Bool}:
  Equal.trans(Bool, Core.list_contains(Core.collect_exports_loop(entries, Nil{}), tok), Bool.or(Core.export_name_used_loop(entries, tok), False{}), Core.export_name_used_loop(entries, tok), contains_collect_exports(entries, Nil{}, tok), or_false(Core.export_name_used_loop(entries, tok)))

def fold_used_membership(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +tok: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}) -> {Core.list_contains(fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx), tok) == Core.used_before(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok) : Bool}:
  +u0 = Core.collect_exports_loop(entries, Nil{})
  +ub = used_before_fold(entries, globals, default_token, idx, tok)
  %Equal.sym(Bool, Core.used_before(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok), Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok)), ub) : {Core.list_contains(fold_used(entries, globals, default_token, u0, idx), tok) == _ : Bool}
  +up = used_contains_prefix(entries, globals, default_token, u0, idx, tok)
  %Equal.sym(Bool, Core.list_contains(fold_used(entries, globals, default_token, u0, idx), tok), Bool.or(Core.list_contains(u0, tok), prefix_has(entries, globals, default_token, u0, idx, tok)), up) : {_ == Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok)) : Bool}
  +ce = collect_exports_contains(entries, tok)
  %Equal.sym(Bool, Core.list_contains(u0, tok), Core.export_name_used_loop(entries, tok), ce) : {Bool.or(_, prefix_has(entries, globals, default_token, u0, idx, tok)) == Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok)) : Bool}
  +hle = lt_to_le(idx, Core.entry_count_loop(entries, 0n), hlt)
  +pe = prefix_eq_choice_or_before(entries, globals, default_token, u0, idx, tok, hle)
  %Equal.sym(Bool, prefix_has(entries, globals, default_token, u0, idx, tok), choice_or_before(entries, globals, default_token, u0, idx, tok), pe) : {Bool.or(Core.export_name_used_loop(entries, tok), _) == Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok)) : Bool}
  +cb = choice_or_before_eq_chosen_before(entries, globals, default_token, idx, tok)
  %Equal.sym(Bool, choice_or_before(entries, globals, default_token, u0, idx, tok), Core.chosen_before(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok), cb) : {Bool.or(Core.export_name_used_loop(entries, tok), _) == Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok)) : Bool}
  {==}

# ---------- Entry accessors and candidate predicates ----------

def declared_of_entry(+entry: Core.NameEntry) -> Bool:
  match entry:
    case Core.NameEntry{_, _, +declared, _, _}:
      declared

def forbidden_of_entry(+entry: Core.NameEntry) -> +List<Nat>:
  match entry:
    case Core.NameEntry{_, _, _, +forbidden, _}:
      forbidden

def entry_allows_parts(+entry: Core.NameEntry, +globals: +List<Nat>, +default_token: Nat, +tok: Nat) -> {Core.entry_allows(entry, globals, default_token, tok) == Core.parts_allow(declared_of_entry(entry), forbidden_of_entry(entry), globals, default_token, tok) : Bool}:
  match entry:
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates}:
      {==}

def pick_and(c: Bool, +b: Bool) -> {Bool.pick(Unit -> Bool, c, _ => b, _ => False{})(Unit{}) == Bool.and(c, b) : Bool}:
  match c:
    case True{}:
      {==}
    case False{}:
      {==}

def pick_nat_cong(c: Bool, +first: Nat, +next1: Nat, +next2: Nat, +ih: {next1 == next2 : Nat}) -> {Bool.pick(Unit -> Nat, c, _ => first, _ => next1)(Unit{}) == Bool.pick(Unit -> Nat, c, _ => first, _ => next2)(Unit{}) : Nat}:
  match c:
    case True{}:
      {==}
    case False{}:
      ih

def lt_rest(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>, +p: Nat, +h: {Nat.is_lt(1n+p, Core.entry_count_loop(entry <> rest, 0n)) == True{} : Bool}) -> {Nat.is_lt(p, Core.entry_count_loop(rest, 0n)) == True{} : Bool}:
  +ec = entry_count_cons(entry, rest)
  +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(1n+p, x), Core.entry_count_loop(entry <> rest, 0n), Nat.add(1n, Core.entry_count_loop(rest, 0n)), ec)
  Equal.trans(Bool, Nat.is_lt(p, Core.entry_count_loop(rest, 0n)), Nat.is_lt(1n+p, Core.entry_count_loop(entry <> rest, 0n)), True{}, Equal.sym(Bool, Nat.is_lt(1n+p, Core.entry_count_loop(entry <> rest, 0n)), Nat.is_lt(p, Core.entry_count_loop(rest, 0n)), cong), h)

def fold_choice_entry(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +idx: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}) -> {fold_choice(entries, globals, default_token, used, idx) == Core.choose_name_for(Core.entry_at_loop(entries, idx), globals, default_token, fold_used(entries, globals, default_token, used, idx)) : Nat}:
  match entries idx:
    case Nil{} 0n:
      absurdFalseTrue({fold_choice(Nil{}, globals, default_token, used, 0n) == Core.choose_name_for(Core.empty_entry(), globals, default_token, used) : Nat}, hlt)
    case Nil{} 1n+p:
      absurdFalseTrue({fold_choice(Nil{}, globals, default_token, used, 1n+p) == Core.choose_name_for(Core.empty_entry(), globals, default_token, used) : Nat}, hlt)
    case (+entry) <> (+rest) 0n:
      {==}
    case (+entry) <> (+rest) 1n+p:
      +c = Core.choose_name_for(entry, globals, default_token, used)
      +hrest = lt_rest(entry, rest, p, hlt)
      fold_choice_entry(rest, globals, default_token, c <> used, p, hrest)

def candidate_free_matches(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +tok: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}) -> {Core.candidate_free_parts(declared_of_entry(Core.entry_at_loop(entries, idx)), forbidden_of_entry(Core.entry_at_loop(entries, idx)), globals, default_token, fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx), tok) == Core.candidate_is_free(Core.AssignNamesRequest{entries, globals, default_token}, idx, tok) : Bool}:
  +u0 = Core.collect_exports_loop(entries, Nil{})
  +e = Core.entry_at_loop(entries, idx)
  +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
  +pa = pick_and(Core.name_allowed(req, idx, tok), Bool.not(Core.used_before(req, idx, tok)))
  %Equal.sym(Bool, Bool.pick(Unit -> Bool, Core.name_allowed(req, idx, tok), _ => Bool.not(Core.used_before(req, idx, tok)), _ => False{})(Unit{}), Bool.and(Core.name_allowed(req, idx, tok), Bool.not(Core.used_before(req, idx, tok))), pa) : {Bool.and(Core.parts_allow(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, tok), Bool.not(Core.list_contains(fold_used(entries, globals, default_token, u0, idx), tok))) == _ : Bool}
  +ep = entry_allows_parts(e, globals, default_token, tok)
  %Equal.sym(Bool, Core.entry_allows(e, globals, default_token, tok), Core.parts_allow(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, tok), ep) : {Bool.and(Core.parts_allow(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, tok), Bool.not(Core.list_contains(fold_used(entries, globals, default_token, u0, idx), tok))) == Bool.and(_, Bool.not(Core.used_before(req, idx, tok))) : Bool}
  +mem = fold_used_membership(entries, globals, default_token, idx, tok, hlt)
  %mem : {Bool.and(Core.parts_allow(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, tok), Bool.not(Core.list_contains(fold_used(entries, globals, default_token, u0, idx), tok))) == Bool.and(Core.parts_allow(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, tok), Bool.not(_)) : Bool}
  {==}

def first_free_in_scan_list(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +cands: +List<Nat>) -> {Core.first_free_in(cands, declared_of_entry(Core.entry_at_loop(entries, idx)), forbidden_of_entry(Core.entry_at_loop(entries, idx)), globals, default_token, fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx)) == Core.scan_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, cands) : Nat}:
  match cands:
    case Nil{}:
      {==}
    case (+c) <> (+rest):
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +e = Core.entry_at_loop(entries, idx)
      +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +fm = candidate_free_matches(entries, globals, default_token, idx, c, hlt)
      %fm : {Bool.pick(Unit -> Nat, Core.candidate_free_parts(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, u0, idx), c), _ => c, _ => Core.first_free_in(rest, declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, u0, idx)))(Unit{}) == Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(req, idx, rest))(Unit{}) : Nat}
      +ih = first_free_in_scan_list(entries, globals, default_token, idx, hlt, rest)
      pick_nat_cong(Core.candidate_free_parts(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, u0, idx), c), c, Core.first_free_in(rest, declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, u0, idx)), Core.scan_candidates(req, idx, rest), ih)

def first_free_in_scan(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}) -> {Core.first_free_in(Core.candidates_of_entry(Core.entry_at_loop(entries, idx)), declared_of_entry(Core.entry_at_loop(entries, idx)), forbidden_of_entry(Core.entry_at_loop(entries, idx)), globals, default_token, fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx)) == Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, idx) : Nat}:
  first_free_in_scan_list(entries, globals, default_token, idx, hlt, Core.candidates_of_entry(Core.entry_at_loop(entries, idx)))

# ---------- Length of the assigned names ----------

def assign_loop_len(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +acc: +List<Nat>) -> {Core.list_length(Core.assign_loop(entries, globals, default_token, used, acc)) == Nat.add(Core.list_length(acc), Core.entry_count_loop(entries, 0n)) : Nat}:
  match entries:
    case Nil{}:
      Equal.trans(Nat, Core.list_length(List.reverse(&2, Nat, acc)), Core.list_length(acc), Nat.add(Core.list_length(acc), Core.entry_count_loop(Nil{}, 0n)), reverse_length(acc), Equal.sym(Nat, Nat.add(Core.list_length(acc), Core.entry_count_loop(Nil{}, 0n)), Core.list_length(acc), add_zero(Core.list_length(acc))))
    case (+entry) <> (+rest):
      +c = Core.choose_name_for(entry, globals, default_token, used)
      +ih = assign_loop_len(rest, globals, default_token, c <> used, c <> acc)
      %Equal.sym(Nat, Core.list_length(Core.assign_loop(rest, globals, default_token, c <> used, c <> acc)), Nat.add(Core.list_length(c <> acc), Core.entry_count_loop(rest, 0n)), ih) : {_ == Nat.add(Core.list_length(acc), Core.entry_count_loop(entry <> rest, 0n)) : Nat}
      +lc = list_length_cons(c, acc)
      %Equal.sym(Nat, Core.list_length(c <> acc), Nat.add(1n, Core.list_length(acc)), lc) : {Nat.add(_, Core.entry_count_loop(rest, 0n)) == Nat.add(Core.list_length(acc), Core.entry_count_loop(entry <> rest, 0n)) : Nat}
      +ec = entry_count_cons(entry, rest)
      %Equal.sym(Nat, Core.entry_count_loop(entry <> rest, 0n), Nat.add(1n, Core.entry_count_loop(rest, 0n)), ec) : {Nat.add(Nat.add(1n, Core.list_length(acc)), Core.entry_count_loop(rest, 0n)) == Nat.add(Core.list_length(acc), _) : Nat}
      Equal.sym(Nat, Nat.add(Core.list_length(acc), 1n+Core.entry_count_loop(rest, 0n)), Nat.add(Nat.add(1n, Core.list_length(acc)), Core.entry_count_loop(rest, 0n)), add_succ_right(Core.list_length(acc), Core.entry_count_loop(rest, 0n)))

# ---------- Ideal-free entries keep the ideal ----------

def ideal_free_fold_choice(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +idx: Nat, +h: {Core.ideal_free_request_entry(Core.entry_at_loop(entries, idx), globals, default_token) == True{} : Bool}) -> {fold_choice(entries, globals, default_token, used, idx) == Core.ideal_of_entry(Core.entry_at_loop(entries, idx)) : Nat}:
  match entries idx:
    case Nil{} _:
      absurdFalseTrue({fold_choice(Nil{}, globals, default_token, used, 0n) == Core.ideal_of_entry(Core.entry_at_loop(Nil{}, 0n)) : Nat}, h)
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      %Equal.sym(Bool, Core.ideal_free_entry(ideal, exports, declared, forbidden, globals, default_token), True{}, h) : {Bool.pick(Unit -> Nat, _, _ => ideal, _ => Core.first_free_in(candidates, declared, forbidden, globals, default_token, used))(Unit{}) == ideal : Nat}
      {==}
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      +c = Core.choose_name_for(Core.NameEntry{ideal, exports, declared, forbidden, candidates}, globals, default_token, used)
      ideal_free_fold_choice(rest, globals, default_token, c <> used, p, h)

# ---------- Past-end positions ----------

def lt_zero_cons(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>) -> {Nat.is_lt(0n, Core.entry_count_loop(entry <> rest, 0n)) == True{} : Bool}:
  +ec = entry_count_cons(entry, rest)
  +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(0n, x), Core.entry_count_loop(entry <> rest, 0n), Nat.add(1n, Core.entry_count_loop(rest, 0n)), ec)
  Equal.trans(Bool, Nat.is_lt(0n, Core.entry_count_loop(entry <> rest, 0n)), Nat.is_lt(0n, Nat.add(1n, Core.entry_count_loop(rest, 0n))), True{}, cong, {==})

def lt_false_rest(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>, +p: Nat, +h: {Nat.is_lt(1n+p, Core.entry_count_loop(entry <> rest, 0n)) == False{} : Bool}) -> {Nat.is_lt(p, Core.entry_count_loop(rest, 0n)) == False{} : Bool}:
  +ec = entry_count_cons(entry, rest)
  +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(1n+p, x), Core.entry_count_loop(entry <> rest, 0n), Nat.add(1n, Core.entry_count_loop(rest, 0n)), ec)
  Equal.trans(Bool, Nat.is_lt(p, Core.entry_count_loop(rest, 0n)), Nat.is_lt(1n+p, Core.entry_count_loop(entry <> rest, 0n)), False{}, Equal.sym(Bool, Nat.is_lt(1n+p, Core.entry_count_loop(entry <> rest, 0n)), Nat.is_lt(p, Core.entry_count_loop(rest, 0n)), cong), h)

def fold_choice_past(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +idx: Nat, +h: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == False{} : Bool}) -> {fold_choice(entries, globals, default_token, used, idx) == 0n : Nat}:
  match entries idx:
    case Nil{} 0n:
      {==}
    case Nil{} 1n+p:
      {==}
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      +clash = Equal.trans(Bool, False{}, Nat.is_lt(0n, Core.entry_count_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, 0n)), True{}, Equal.sym(Bool, Nat.is_lt(0n, Core.entry_count_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, 0n)), False{}, h), lt_zero_cons(Core.NameEntry{ideal, exports, declared, forbidden, candidates}, rest))
      absurdFalseTrue({fold_choice(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, globals, default_token, used, 0n) == 0n : Nat}, clash)
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      +c = Core.choose_name_for(Core.NameEntry{ideal, exports, declared, forbidden, candidates}, globals, default_token, used)
      +hrest = lt_false_rest(Core.NameEntry{ideal, exports, declared, forbidden, candidates}, rest, p, h)
      fold_choice_past(rest, globals, default_token, c <> used, p, hrest)

def candidates_at_past(+entries: +List<Core.NameEntry>, +idx: Nat, +h: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == False{} : Bool}) -> {Core.candidates_of_entry(Core.entry_at_loop(entries, idx)) == Nil{} : +List<Nat>}:
  match entries idx:
    case Nil{} 0n:
      {==}
    case Nil{} 1n+p:
      {==}
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      +clash = Equal.trans(Bool, False{}, Nat.is_lt(0n, Core.entry_count_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, 0n)), True{}, Equal.sym(Bool, Nat.is_lt(0n, Core.entry_count_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, 0n)), False{}, h), lt_zero_cons(Core.NameEntry{ideal, exports, declared, forbidden, candidates}, rest))
      absurdFalseTrue({Core.candidates_of_entry(Core.entry_at_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, 0n)) == Nil{} : +List<Nat>}, clash)
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      +hrest = lt_false_rest(Core.NameEntry{ideal, exports, declared, forbidden, candidates}, rest, p, h)
      candidates_at_past(rest, p, hrest)

def first_free_candidate_past(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +h: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == False{} : Bool}) -> {Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, idx) == 0n : Nat}:
  +ceq = candidates_at_past(entries, idx, h)
  %Equal.sym(+List<Nat>, Core.candidates_of_entry(Core.entry_at_loop(entries, idx)), Nil{}, ceq) : {Core.scan_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, _) == 0n : Nat}
  {==}

# ---------- Blocked entries choose the first free candidate ----------

def choose_name_for_blocked(+entry: Core.NameEntry, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +h: {Core.ideal_free_request_entry(entry, globals, default_token) == False{} : Bool}) -> {Core.choose_name_for(entry, globals, default_token, used) == Core.first_free_in(Core.candidates_of_entry(entry), declared_of_entry(entry), forbidden_of_entry(entry), globals, default_token, used) : Nat}:
  match entry:
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates}:
      %Equal.sym(Bool, Bool.and(Core.list_contains(exports, ideal), Core.parts_allow(declared, forbidden, globals, default_token, ideal)), False{}, h) : {Bool.pick(Unit -> Nat, _, _ => ideal, _ => Core.first_free_in(candidates, declared, forbidden, globals, default_token, used))(Unit{}) == Core.first_free_in(candidates, declared, forbidden, globals, default_token, used) : Nat}
      {==}

def ideal_blocked_choice_bool(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +h_ideal: {Core.ideal_is_free(Core.AssignNamesRequest{entries, globals, default_token}, idx) == False{} : Bool}, +b: Bool, +hb: {b == Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) : Bool}) -> {fold_choice(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx) == Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, idx) : Nat}:
  match b:
    case True{}:
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +hlt = Equal.sym(Bool, True{}, Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)), hb)
      +e = Core.entry_at_loop(entries, idx)
      +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +fc = fold_choice_entry(entries, globals, default_token, u0, idx, hlt)
      +cb = choose_name_for_blocked(e, globals, default_token, fold_used(entries, globals, default_token, u0, idx), h_ideal)
      +fs = first_free_in_scan(entries, globals, default_token, idx, hlt)
      Equal.trans(Nat, fold_choice(entries, globals, default_token, u0, idx), Core.first_free_in(Core.candidates_of_entry(e), declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, u0, idx)), Core.first_free_candidate(req, idx), Equal.trans(Nat, fold_choice(entries, globals, default_token, u0, idx), Core.choose_name_for(e, globals, default_token, fold_used(entries, globals, default_token, u0, idx)), Core.first_free_in(Core.candidates_of_entry(e), declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, u0, idx)), fc, cb), fs)
    case False{}:
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +hltf = Equal.sym(Bool, False{}, Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)), hb)
      +pf = fold_choice_past(entries, globals, default_token, u0, idx, hltf)
      +ff = first_free_candidate_past(entries, globals, default_token, idx, hltf)
      Equal.trans(Nat, fold_choice(entries, globals, default_token, u0, idx), 0n, Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, idx), pf, Equal.sym(Nat, Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, idx), 0n, ff))

# ---------- names_ready entails entry_ready at every in-range index ----------

def absurdTrueFalse(-A: Type, e: {True{} == False{} : Bool}) -> A:
  Empty.absurd(A, noFalseTrue(Equal.sym(Bool, True{}, False{}, e)))

def not_lt_zero(+n: Nat, +h: {Nat.is_lt(n, 0n) == True{} : Bool}) -> Empty:
  match n:
    case 0n:
      noFalseTrue(h)
    case 1n+p:
      noFalseTrue(h)

def eq_of_lt_succ_not_lt(+idx: Nat, +p: Nat, +hlt: {Nat.is_lt(idx, Nat.add(1n, p)) == True{} : Bool}, +hn: {Nat.is_lt(idx, p) == False{} : Bool}) -> {idx == p : Nat}:
  match idx p:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      absurdTrueFalse({0n == 1n+q : Nat}, hn)
    case 1n+r 0n:
      Empty.absurd({1n+r == 0n : Nat}, not_lt_zero(r, hlt))
    case 1n+r 1n+q:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), r, q, eq_of_lt_succ_not_lt(r, q, hlt, hn))

def ready_loop_step(+request: Core.AssignNamesRequest, +p: Nat, +hready: {Core.names_ready_loop(request, 1n+p) == True{} : Bool}) -> {Bool.and(Core.entry_ready(request, p), Core.names_ready_loop(request, p)) == True{} : Bool}:
  +pa = pick_and(Core.entry_ready(request, p), Core.names_ready_loop(request, p))
  Equal.trans(Bool, Bool.and(Core.entry_ready(request, p), Core.names_ready_loop(request, p)), Bool.pick(Unit -> Bool, Core.entry_ready(request, p), _ => Core.names_ready_loop(request, p), _ => False{})(Unit{}), True{}, Equal.sym(Bool, Bool.pick(Unit -> Bool, Core.entry_ready(request, p), _ => Core.names_ready_loop(request, p), _ => False{})(Unit{}), Bool.and(Core.entry_ready(request, p), Core.names_ready_loop(request, p)), pa), hready)

def count_pred(n: Nat) -> Nat:
  match n:
    case 0n:
      0n
    case 1n+p:
      p

def ready_entry_loop(+request: Core.AssignNamesRequest, +count: Nat, +idx: Nat, +hready: {Core.names_ready_loop(request, count) == True{} : Bool}, +hlt: {Nat.is_lt(idx, count) == True{} : Bool}, +c: Bool, +hc: {c == Nat.is_lt(idx, count_pred(count)) : Bool}) -> {Core.entry_ready(request, idx) == True{} : Bool}:
  match count c:
    case 0n True{}:
      Empty.absurd({Core.entry_ready(request, idx) == True{} : Bool}, not_lt_zero(idx, hlt))
    case 0n False{}:
      Empty.absurd({Core.entry_ready(request, idx) == True{} : Bool}, not_lt_zero(idx, hlt))
    case 1n+p True{}:
      +hlt2 = Equal.sym(Bool, True{}, Nat.is_lt(idx, p), hc)
      +bp = ready_loop_step(request, p, hready)
      +hready2 = and_right(Core.entry_ready(request, p), Core.names_ready_loop(request, p), bp)
      ready_entry_loop(request, p, idx, hready2, hlt2, Nat.is_lt(idx, count_pred(p)), {==})
    case 1n+p False{}:
      +hne = Equal.sym(Bool, False{}, Nat.is_lt(idx, p), hc)
      +eq = eq_of_lt_succ_not_lt(idx, p, hlt, hne)
      %Equal.sym(Nat, idx, p, eq) : {Core.entry_ready(request, _) == True{} : Bool}
      +bp = ready_loop_step(request, p, hready)
      and_left(Core.entry_ready(request, p), Core.names_ready_loop(request, p), bp)

def entry_ready_of_names_ready(+request: Core.AssignNamesRequest, +idx: Nat, +hready: {Core.names_ready(request) == True{} : Bool}, +hlt: {Nat.is_lt(idx, Core.entry_count(request)) == True{} : Bool}) -> {Core.entry_ready(request, idx) == True{} : Bool}:
  ready_entry_loop(request, Core.entry_count(request), idx, hready, hlt, Nat.is_lt(idx, count_pred(Core.entry_count(request))), {==})

# ---------- Ready entry candidates always contain an allowed choice ----------

def add_if_shift(cond: Bool, +acc: Nat) -> {Core.add_if(cond, acc) == Nat.add(acc, Core.add_if(cond, 0n)) : Nat}:
  match cond:
    case True{}:
      {==}
    case False{}:
      Equal.sym(Nat, Nat.add(acc, 0n), acc, add_zero(acc))

def blocked_shift(+request: Core.AssignNamesRequest, +idx: Nat, +items: +List<Nat>, +acc: Nat) -> {Core.blocked_in_candidates(request, idx, items, acc) == Nat.add(acc, Core.blocked_in_candidates(request, idx, items, 0n)) : Nat}:
  match items:
    case Nil{}:
      Equal.sym(Nat, Nat.add(acc, 0n), acc, add_zero(acc))
    case (+c) <> (+rest):
      +cond = Bool.not(Core.candidate_is_free(request, idx, c))
      +d = Core.add_if(cond, 0n)
      +b = Core.blocked_in_candidates(request, idx, rest, 0n)
      +ih = blocked_shift(request, idx, rest, Core.add_if(cond, acc))
      +ih2 = blocked_shift(request, idx, rest, d)
      %Equal.sym(Nat, Core.blocked_in_candidates(request, idx, rest, d), Nat.add(d, b), ih2) : {Core.blocked_in_candidates(request, idx, rest, Core.add_if(cond, acc)) == Nat.add(acc, _) : Nat}
      %Equal.sym(Nat, Core.blocked_in_candidates(request, idx, rest, Core.add_if(cond, acc)), Nat.add(Core.add_if(cond, acc), Core.blocked_in_candidates(request, idx, rest, 0n)), ih) : {_ == Nat.add(acc, Nat.add(d, b)) : Nat}
      +sh = add_if_shift(cond, acc)
      %Equal.sym(Nat, Core.add_if(cond, acc), Nat.add(acc, d), sh) : {Nat.add(_, b) == Nat.add(acc, Nat.add(d, b)) : Nat}
      add_assoc(acc, d, b)

def blocked_cons_eq(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +hf: {Core.candidate_is_free(request, idx, c) == False{} : Bool}) -> {Core.blocked_in_candidates(request, idx, c <> rest, 0n) == Core.blocked_in_candidates(request, idx, rest, 1n) : Nat}:
  +n = not_false_true(Core.candidate_is_free(request, idx, c), hf)
  +ca = Equal.cong(Bool, Nat, cond => Core.add_if(cond, 0n), Bool.not(Core.candidate_is_free(request, idx, c)), True{}, n)
  Equal.cong(Nat, Nat, acc => Core.blocked_in_candidates(request, idx, rest, acc), Core.add_if(Bool.not(Core.candidate_is_free(request, idx, c)), 0n), 1n, ca)

def ge_succ_cancel(+a: Nat, +b: Nat, +h: {Nat.is_ge(Nat.add(1n, a), Nat.add(1n, b)) == True{} : Bool}) -> {Nat.is_ge(a, b) == True{} : Bool}:
  h

def candidate_free_name_allowed(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +hfree: {Core.candidate_is_free(request, idx, c) == True{} : Bool}) -> {Core.name_allowed(request, idx, c) == True{} : Bool}:
  +pa = pick_and(Core.name_allowed(request, idx, c), Bool.not(Core.used_before(request, idx, c)))
  +andTrue = Equal.trans(Bool, Bool.and(Core.name_allowed(request, idx, c), Bool.not(Core.used_before(request, idx, c))), Bool.pick(Unit -> Bool, Core.name_allowed(request, idx, c), _ => Bool.not(Core.used_before(request, idx, c)), _ => False{})(Unit{}), True{}, Equal.sym(Bool, Bool.pick(Unit -> Bool, Core.name_allowed(request, idx, c), _ => Bool.not(Core.used_before(request, idx, c)), _ => False{})(Unit{}), Bool.and(Core.name_allowed(request, idx, c), Bool.not(Core.used_before(request, idx, c))), pa), hfree)
  and_left(Core.name_allowed(request, idx, c), Bool.not(Core.used_before(request, idx, c)), andTrue)

def scan_allowed_step(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +hge: {Nat.is_ge(Core.list_length(c <> rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))) == True{} : Bool}, +b: Bool, +hb: {b == Core.candidate_is_free(request, idx, c) : Bool}, rec: {Nat.is_ge(Core.list_length(rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, rest, 0n))) == True{} : Bool} -> {Core.name_allowed(request, idx, Core.scan_candidates(request, idx, rest)) == True{} : Bool}) -> {Core.name_allowed(request, idx, Core.scan_candidates(request, idx, c <> rest)) == True{} : Bool}:
  match b:
    case True{}:
      +hfree = Equal.sym(Bool, True{}, Core.candidate_is_free(request, idx, c), hb)
      %Equal.sym(Bool, Core.candidate_is_free(request, idx, c), True{}, hfree) : {Core.name_allowed(request, idx, Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(request, idx, rest))(Unit{})) == True{} : Bool}
      candidate_free_name_allowed(request, idx, c, hfree)
    case False{}:
      +hf = Equal.sym(Bool, False{}, Core.candidate_is_free(request, idx, c), hb)
      %Equal.sym(Bool, Core.candidate_is_free(request, idx, c), False{}, hf) : {Core.name_allowed(request, idx, Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(request, idx, rest))(Unit{})) == True{} : Bool}
      +lc = list_length_cons(c, rest)
      +be = blocked_cons_eq(request, idx, c, rest, hf)
      +bs = blocked_shift(request, idx, rest, 1n)
      +eb = Equal.trans(Nat, Core.blocked_in_candidates(request, idx, c <> rest, 0n), Core.blocked_in_candidates(request, idx, rest, 1n), Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)), be, bs)
      +cl = Equal.cong(Nat, Bool, x => Nat.is_ge(x, Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Core.list_length(c <> rest), Nat.add(1n, Core.list_length(rest)), lc)
      +cb = Equal.cong(Nat, Bool, y => Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, y)), Core.blocked_in_candidates(request, idx, c <> rest, 0n), Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)), eb)
      +h1 = Equal.trans(Bool, Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Nat.is_ge(Core.list_length(c <> rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), True{}, Equal.sym(Bool, Nat.is_ge(Core.list_length(c <> rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), cl), hge)
      +h2 = Equal.trans(Bool, Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)))), Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), True{}, Equal.sym(Bool, Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)))), cb), h1)
      +hrest = ge_succ_cancel(Core.list_length(rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, rest, 0n)), h2)
      rec(hrest)

def pick_branch_true(c: Bool, +x: Bool, +h: {Bool.pick(Unit -> Bool, c, _ => x, _ => False{})(Unit{}) == True{} : Bool}) -> {x == True{} : Bool}:
  match c:
    case True{}:
      h
    case False{}:
      absurdFalseTrue({x == True{} : Bool}, h)

def not_true_to_false(b: Bool, +h: {Bool.not(b) == True{} : Bool}) -> {b == False{} : Bool}:
  match b:
    case True{}:
      Equal.sym(Bool, False{}, True{}, h)
    case False{}:
      {==}

def scan_free_step(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +hge: {Nat.is_ge(Core.list_length(c <> rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))) == True{} : Bool}, +b: Bool, +hb: {b == Core.candidate_is_free(request, idx, c) : Bool}, rec: {Nat.is_ge(Core.list_length(rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, rest, 0n))) == True{} : Bool} -> {Core.candidate_is_free(request, idx, Core.scan_candidates(request, idx, rest)) == True{} : Bool}) -> {Core.candidate_is_free(request, idx, Core.scan_candidates(request, idx, c <> rest)) == True{} : Bool}:
  match b:
    case True{}:
      +hfree = Equal.sym(Bool, True{}, Core.candidate_is_free(request, idx, c), hb)
      %Equal.sym(Bool, Core.candidate_is_free(request, idx, c), True{}, hfree) : {Core.candidate_is_free(request, idx, Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(request, idx, rest))(Unit{})) == True{} : Bool}
      hfree
    case False{}:
      +hf = Equal.sym(Bool, False{}, Core.candidate_is_free(request, idx, c), hb)
      %Equal.sym(Bool, Core.candidate_is_free(request, idx, c), False{}, hf) : {Core.candidate_is_free(request, idx, Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(request, idx, rest))(Unit{})) == True{} : Bool}
      +lc = list_length_cons(c, rest)
      +be = blocked_cons_eq(request, idx, c, rest, hf)
      +bs = blocked_shift(request, idx, rest, 1n)
      +eb = Equal.trans(Nat, Core.blocked_in_candidates(request, idx, c <> rest, 0n), Core.blocked_in_candidates(request, idx, rest, 1n), Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)), be, bs)
      +cl = Equal.cong(Nat, Bool, x => Nat.is_ge(x, Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Core.list_length(c <> rest), Nat.add(1n, Core.list_length(rest)), lc)
      +cb = Equal.cong(Nat, Bool, y => Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, y)), Core.blocked_in_candidates(request, idx, c <> rest, 0n), Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)), eb)
      +h1 = Equal.trans(Bool, Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Nat.is_ge(Core.list_length(c <> rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), True{}, Equal.sym(Bool, Nat.is_ge(Core.list_length(c <> rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), cl), hge)
      +h2 = Equal.trans(Bool, Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)))), Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), True{}, Equal.sym(Bool, Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Core.blocked_in_candidates(request, idx, c <> rest, 0n))), Nat.is_ge(Nat.add(1n, Core.list_length(rest)), Nat.add(2n, Nat.add(1n, Core.blocked_in_candidates(request, idx, rest, 0n)))), cb), h1)
      +hrest = ge_succ_cancel(Core.list_length(rest), Nat.add(2n, Core.blocked_in_candidates(request, idx, rest, 0n)), h2)
      rec(hrest)

def scan_free_strong(+request: Core.AssignNamesRequest, +idx: Nat, +candidates: +List<Nat>, +hge: {Nat.is_ge(Core.list_length(candidates), Nat.add(2n, Core.blocked_in_candidates(request, idx, candidates, 0n))) == True{} : Bool}) -> {Core.candidate_is_free(request, idx, Core.scan_candidates(request, idx, candidates)) == True{} : Bool}:
  match candidates:
    case Nil{}:
      absurdFalseTrue({Core.candidate_is_free(request, idx, Core.scan_candidates(request, idx, Nil{})) == True{} : Bool}, hge)
    case (+c) <> (+rest):
      scan_free_step(request, idx, c, rest, hge, Core.candidate_is_free(request, idx, c), {==}, hrest => scan_free_strong(request, idx, rest, hrest))

def scan_allowed_strong(+request: Core.AssignNamesRequest, +idx: Nat, +candidates: +List<Nat>, +hge: {Nat.is_ge(Core.list_length(candidates), Nat.add(2n, Core.blocked_in_candidates(request, idx, candidates, 0n))) == True{} : Bool}) -> {Core.name_allowed(request, idx, Core.scan_candidates(request, idx, candidates)) == True{} : Bool}:
  match candidates:
    case Nil{}:
      absurdFalseTrue({Core.name_allowed(request, idx, Core.scan_candidates(request, idx, Nil{})) == True{} : Bool}, hge)
    case (+c) <> (+rest):
      scan_allowed_step(request, idx, c, rest, hge, Core.candidate_is_free(request, idx, c), {==}, hrest => scan_allowed_strong(request, idx, rest, hrest))

def pick_true_false(b: Bool) -> {Bool.pick(Unit -> Bool, b, _ => True{}, _ => False{})(Unit{}) == b : Bool}:
  match b:
    case True{}:
      {==}
    case False{}:
      {==}

def entry_ready_parts(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat) -> {Core.entry_ready(Core.AssignNamesRequest{entries, globals, default_token}, idx) == Bool.and(Core.candidates_distinct_list(Core.candidates_of_entry(Core.entry_at_loop(entries, idx))), Nat.is_ge(Core.list_length(Core.candidates_of_entry(Core.entry_at_loop(entries, idx))), Nat.add(2n, Core.blocked_in_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, Core.candidates_of_entry(Core.entry_at_loop(entries, idx)), 0n)))) : Bool}:
  +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, idx))
  +ig = Nat.is_ge(Core.list_length(cands), Nat.add(2n, Core.blocked_in_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, cands, 0n)))
  +inner = Bool.pick(Unit -> Bool, ig, _ => True{}, _ => False{})(Unit{})
  +pa = pick_and(Core.candidates_distinct_list(cands), inner)
  +pi = pick_true_false(ig)
  +pc = Equal.cong(Bool, Bool, b => Bool.and(Core.candidates_distinct_list(cands), b), inner, ig, pi)
  Equal.trans(Bool, Core.entry_ready(Core.AssignNamesRequest{entries, globals, default_token}, idx), Bool.and(Core.candidates_distinct_list(cands), inner), Bool.and(Core.candidates_distinct_list(cands), ig), pa, pc)

def choose_name_for_free(+entry: Core.NameEntry, +globals: +List<Nat>, +default_token: Nat, +used: +List<Nat>, +h: {Core.ideal_free_request_entry(entry, globals, default_token) == True{} : Bool}) -> {Core.choose_name_for(entry, globals, default_token, used) == Core.ideal_of_entry(entry) : Nat}:
  match entry:
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates}:
      %Equal.sym(Bool, Bool.and(Core.list_contains(exports, ideal), Core.parts_allow(declared, forbidden, globals, default_token, ideal)), True{}, h) : {Bool.pick(Unit -> Nat, _, _ => ideal, _ => Core.first_free_in(candidates, declared, forbidden, globals, default_token, used))(Unit{}) == ideal : Nat}
      {==}

def ideal_free_allow(+entry: Core.NameEntry, +globals: +List<Nat>, +default_token: Nat, +h: {Core.ideal_free_request_entry(entry, globals, default_token) == True{} : Bool}) -> {Core.parts_allow(declared_of_entry(entry), forbidden_of_entry(entry), globals, default_token, Core.ideal_of_entry(entry)) == True{} : Bool}:
  match entry:
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates}:
      and_right(Core.list_contains(exports, ideal), Core.parts_allow(declared, forbidden, globals, default_token, ideal), h)

def choose_allowed_bool(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +hready: {Core.names_ready(Core.AssignNamesRequest{entries, globals, default_token}) == True{} : Bool}, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +b: Bool, +hb: {b == Core.ideal_free_request_entry(Core.entry_at_loop(entries, idx), globals, default_token) : Bool}) -> {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, idx, fold_choice(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx)) == True{} : Bool}:
  match b:
    case True{}:
      +e = Core.entry_at_loop(entries, idx)
      +u = fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx)
      +fc = fold_choice_entry(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx, hlt)
      %Equal.sym(Nat, fold_choice(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx), Core.choose_name_for(e, globals, default_token, u), fc) : {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, idx, _) == True{} : Bool}
      +htrue = Equal.sym(Bool, True{}, Core.ideal_free_request_entry(e, globals, default_token), hb)
      +cf = choose_name_for_free(e, globals, default_token, u, htrue)
      %Equal.sym(Nat, Core.choose_name_for(e, globals, default_token, u), Core.ideal_of_entry(e), cf) : {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, idx, _) == True{} : Bool}
      +ia = ideal_free_allow(e, globals, default_token, htrue)
      +ea = entry_allows_parts(e, globals, default_token, Core.ideal_of_entry(e))
      Equal.trans(Bool, Core.entry_allows(e, globals, default_token, Core.ideal_of_entry(e)), Core.parts_allow(declared_of_entry(e), forbidden_of_entry(e), globals, default_token, Core.ideal_of_entry(e)), True{}, ea, ia)
    case False{}:
      +e = Core.entry_at_loop(entries, idx)
      +u = fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx)
      +fc = fold_choice_entry(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx, hlt)
      %Equal.sym(Nat, fold_choice(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx), Core.choose_name_for(e, globals, default_token, u), fc) : {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, idx, _) == True{} : Bool}
      +hfalse = Equal.sym(Bool, False{}, Core.ideal_free_request_entry(e, globals, default_token), hb)
      +cb = choose_name_for_blocked(e, globals, default_token, u, hfalse)
      %Equal.sym(Nat, Core.choose_name_for(e, globals, default_token, u), Core.first_free_in(Core.candidates_of_entry(e), declared_of_entry(e), forbidden_of_entry(e), globals, default_token, u), cb) : {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, idx, _) == True{} : Bool}
      +fs = first_free_in_scan(entries, globals, default_token, idx, hlt)
      %Equal.sym(Nat, Core.first_free_in(Core.candidates_of_entry(e), declared_of_entry(e), forbidden_of_entry(e), globals, default_token, fold_used(entries, globals, default_token, Core.collect_exports_loop(entries, Nil{}), idx)), Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, idx), fs) : {Core.name_allowed(Core.AssignNamesRequest{entries, globals, default_token}, idx, _) == True{} : Bool}
      +er = entry_ready_of_names_ready(Core.AssignNamesRequest{entries, globals, default_token}, idx, hready, hlt)
      +ep = entry_ready_parts(entries, globals, default_token, idx)
      +cands = Core.candidates_of_entry(e)
      +ig = Nat.is_ge(Core.list_length(cands), Nat.add(2n, Core.blocked_in_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, cands, 0n)))
      +andTrue = Equal.trans(Bool, Bool.and(Core.candidates_distinct_list(cands), ig), Core.entry_ready(Core.AssignNamesRequest{entries, globals, default_token}, idx), True{}, Equal.sym(Bool, Core.entry_ready(Core.AssignNamesRequest{entries, globals, default_token}, idx), Bool.and(Core.candidates_distinct_list(cands), ig), ep), er)
      +igTrue = and_right(Core.candidates_distinct_list(cands), ig, andTrue)
      scan_allowed_strong(Core.AssignNamesRequest{entries, globals, default_token}, idx, cands, igTrue)

# ---------- Scan-zero means every candidate before a zero result is blocked ----------

def or_false_left_elim(a: Bool, +b: Bool, +h: {Bool.or(a, b) == False{} : Bool}) -> {a == False{} : Bool}:
  match a b:
    case False{} False{}:
      {==}
    case False{} True{}:
      {==}
    case True{} False{}:
      h
    case True{} True{}:
      h

def or_false_right_elim(a: Bool, b: Bool, +h: {Bool.or(a, b) == False{} : Bool}) -> {b == False{} : Bool}:
  match a b:
    case False{} False{}:
      {==}
    case False{} True{}:
      h
    case True{} False{}:
      {==}
    case True{} True{}:
      h

def lt_succ_right(+a: Nat, +b: Nat, +h: {Nat.is_lt(a, b) == True{} : Bool}) -> {Nat.is_lt(a, Nat.add(1n, b)) == True{} : Bool}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      {==}
    case 1n+p 0n:
      Empty.absurd({Nat.is_lt(1n+p, Nat.add(1n, 0n)) == True{} : Bool}, not_lt_zero(1n+p, h))
    case 1n+p 1n+q:
      lt_succ_right(p, q, h)

def lt_succ_self(+n: Nat) -> {Nat.is_lt(n, Nat.add(1n, n)) == True{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      lt_succ_self(p)

def scan_head_true_eq(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +h: {Core.candidate_is_free(request, idx, c) == True{} : Bool}) -> {Core.scan_candidates(request, idx, c <> rest) == c : Nat}:
  %Equal.sym(Bool, Core.candidate_is_free(request, idx, c), True{}, h) : {Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(request, idx, rest))(Unit{}) == c : Nat}
  {==}

def scan_head_false_eq(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +h: {Core.candidate_is_free(request, idx, c) == False{} : Bool}) -> {Core.scan_candidates(request, idx, c <> rest) == Core.scan_candidates(request, idx, rest) : Nat}:
  %Equal.sym(Bool, Core.candidate_is_free(request, idx, c), False{}, h) : {Bool.pick(Unit -> Nat, _, _ => c, _ => Core.scan_candidates(request, idx, rest))(Unit{}) == Core.scan_candidates(request, idx, rest) : Nat}
  {==}

def scan_zero_head_bool(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +hno: {Core.list_contains(c <> rest, 0n) == False{} : Bool}, +hzero: {Core.scan_candidates(request, idx, c <> rest) == 0n : Nat}, +b: Bool, +hb: {b == Core.candidate_is_free(request, idx, c) : Bool}) -> {b == False{} : Bool}:
  match b:
    case True{}:
      +htrue = Equal.sym(Bool, True{}, Core.candidate_is_free(request, idx, c), hb)
      +se = scan_head_true_eq(request, idx, c, rest, htrue)
      +sc = Equal.sym(Nat, Core.scan_candidates(request, idx, c <> rest), c, se)
      +c0 = Equal.trans(Nat, c, Core.scan_candidates(request, idx, c <> rest), 0n, sc, hzero)
      +cong = Equal.cong(Nat, Bool, x => Core.list_contains(x <> rest, 0n), c, 0n, c0)
      +hT = Equal.trans(Bool, Core.list_contains(c <> rest, 0n), Core.list_contains(0n <> rest, 0n), True{}, cong, {==})
      +clash = Equal.trans(Bool, False{}, Core.list_contains(c <> rest, 0n), True{}, Equal.sym(Bool, Core.list_contains(c <> rest, 0n), False{}, hno), hT)
      Equal.sym(Bool, False{}, True{}, clash)
    case False{}:
      {==}

def scan_zero_not_free_at(+request: Core.AssignNamesRequest, +idx: Nat, +cands: +List<Nat>, +pos: Nat, +hno: {Core.list_contains(cands, 0n) == False{} : Bool}, +hzero: {Core.scan_candidates(request, idx, cands) == 0n : Nat}, +hlt: {Nat.is_lt(pos, Core.list_length(cands)) == True{} : Bool}) -> {Core.candidate_is_free(request, idx, Core.name_at(cands, pos)) == False{} : Bool}:
  match cands pos:
    case Nil{} _:
      Empty.absurd({Core.candidate_is_free(request, idx, Core.name_at(Nil{}, pos)) == False{} : Bool}, not_lt_zero(pos, hlt))
    case (+c) <> (+rest) 0n:
      +bf = scan_zero_head_bool(request, idx, c, rest, hno, hzero, Core.candidate_is_free(request, idx, c), {==})
      bf
    case (+c) <> (+rest) 1n+p:
      +bf = scan_zero_head_bool(request, idx, c, rest, hno, hzero, Core.candidate_is_free(request, idx, c), {==})
      +hf = bf
      +hrestzero = Equal.trans(Nat, Core.scan_candidates(request, idx, rest), Core.scan_candidates(request, idx, c <> rest), 0n, Equal.sym(Nat, Core.scan_candidates(request, idx, c <> rest), Core.scan_candidates(request, idx, rest), scan_head_false_eq(request, idx, c, rest, hf)), hzero)
      +lc = list_length_cons(c, rest)
      +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(1n+p, x), Core.list_length(c <> rest), Nat.add(1n, Core.list_length(rest)), lc)
      +hp = Equal.trans(Bool, Nat.is_lt(p, Core.list_length(rest)), Nat.is_lt(1n+p, Core.list_length(c <> rest)), True{}, Equal.sym(Bool, Nat.is_lt(1n+p, Core.list_length(c <> rest)), Nat.is_lt(p, Core.list_length(rest)), cong), hlt)
      +hc = list_contains_cons(c, rest, 0n)
      +hnoOr = Equal.trans(Bool, Bool.or(Nat.is_eq(c, 0n), Core.list_contains(rest, 0n)), Core.list_contains(c <> rest, 0n), False{}, Equal.sym(Bool, Core.list_contains(c <> rest, 0n), Bool.or(Nat.is_eq(c, 0n), Core.list_contains(rest, 0n)), hc), hno)
      +hno2 = or_false_right_elim(Nat.is_eq(c, 0n), Core.list_contains(rest, 0n), hnoOr)
      scan_zero_not_free_at(request, idx, rest, p, hno2, hrestzero, hp)

def earlier_from_scan_zero(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +pos: Nat, +hmeasure: {Nat.is_lt(pos, Nat.add(1n, Core.list_length(Core.candidates_of_entry(Core.entry_at_loop(entries, idx))))) == True{} : Bool}, +hno: {Core.list_contains(Core.candidates_of_entry(Core.entry_at_loop(entries, idx)), 0n) == False{} : Bool}, +hzero: {Core.scan_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, Core.candidates_of_entry(Core.entry_at_loop(entries, idx))) == 0n : Nat}) -> {Core.earlier_candidates_blocked(Core.AssignNamesRequest{entries, globals, default_token}, idx, pos) == True{} : Bool}:
  match pos:
    case 0n:
      {==}
    case 1n+p:
      +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, idx))
      +hp = hmeasure
      +nf = scan_zero_not_free_at(req, idx, cands, p, hno, hzero, hp)
      +rec = earlier_from_scan_zero(entries, globals, default_token, idx, p, lt_succ_right(p, Core.list_length(cands), hp), hno, hzero)
      %Equal.sym(Bool, Core.candidate_is_free(req, idx, Core.candidate_at(req, idx, p)), False{}, nf) : {Bool.pick(Unit -> Bool, _, _ => False{}, _ => Core.earlier_candidates_blocked(req, idx, p))(Unit{}) == True{} : Bool}
      rec

# ---------- A scan result at a later position has every earlier candidate blocked ----------

def nat_eq_refl(+n: Nat) -> {Nat.is_eq(n, n) == True{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      nat_eq_refl(p)

def distinct_head_bool(+c: Nat, +rest: +List<Nat>, +b: Bool, +hb: {b == Core.list_contains(rest, c) : Bool}, +hdist: {Core.candidates_distinct_list(c <> rest) == True{} : Bool}) -> {b == False{} : Bool}:
  match b:
    case True{}:
      +cong = Equal.cong(Bool, Bool, cond => Bool.pick(Unit -> Bool, cond, _ => False{}, _ => Core.candidates_distinct_list(rest))(Unit{}), True{}, Core.list_contains(rest, c), hb)
      +clash = Equal.trans(Bool, False{}, Core.candidates_distinct_list(c <> rest), True{}, cong, hdist)
      Equal.sym(Bool, False{}, True{}, clash)
    case False{}:
      {==}

def distinct_head_not_contains(+c: Nat, +rest: +List<Nat>, +hdist: {Core.candidates_distinct_list(c <> rest) == True{} : Bool}) -> {Core.list_contains(rest, c) == False{} : Bool}:
  distinct_head_bool(c, rest, Core.list_contains(rest, c), {==}, hdist)

def distinct_rest(+c: Nat, +rest: +List<Nat>, +hdist: {Core.candidates_distinct_list(c <> rest) == True{} : Bool}) -> {Core.candidates_distinct_list(rest) == True{} : Bool}:
  +hf = distinct_head_not_contains(c, rest, hdist)
  +cong = Equal.cong(Bool, Bool, cond => Bool.pick(Unit -> Bool, cond, _ => False{}, _ => Core.candidates_distinct_list(rest))(Unit{}), Core.list_contains(rest, c), False{}, hf)
  +s = Equal.sym(Bool, Core.candidates_distinct_list(c <> rest), Core.candidates_distinct_list(rest), cong)
  Equal.trans(Bool, Core.candidates_distinct_list(rest), Core.candidates_distinct_list(c <> rest), True{}, s, hdist)

def name_at_in_list(+cands: +List<Nat>, +pos: Nat, +hlt: {Nat.is_lt(pos, Core.list_length(cands)) == True{} : Bool}) -> {Core.list_contains(cands, Core.name_at(cands, pos)) == True{} : Bool}:
  match cands pos:
    case Nil{} _:
      Empty.absurd({Core.list_contains(Nil{}, Core.name_at(Nil{}, pos)) == True{} : Bool}, not_lt_zero(pos, hlt))
    case (+c) <> (+rest) 0n:
      +eq = nat_eq_refl(c)
      +lc = list_contains_cons(c, rest, c)
      +cong = Equal.cong(Bool, Bool, x => Bool.or(x, Core.list_contains(rest, c)), Nat.is_eq(c, c), True{}, eq)
      +hf = Equal.trans(Bool, Bool.or(Nat.is_eq(c, c), Core.list_contains(rest, c)), Bool.or(True{}, Core.list_contains(rest, c)), True{}, cong, {==})
      Equal.trans(Bool, Core.list_contains(c <> rest, c), Bool.or(Nat.is_eq(c, c), Core.list_contains(rest, c)), True{}, lc, hf)
    case (+c) <> (+rest) 1n+p:
      +lc = list_length_cons(c, rest)
      +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(1n+p, x), Core.list_length(c <> rest), Nat.add(1n, Core.list_length(rest)), lc)
      +hp = Equal.trans(Bool, Nat.is_lt(p, Core.list_length(rest)), Nat.is_lt(1n+p, Core.list_length(c <> rest)), True{}, Equal.sym(Bool, Nat.is_lt(1n+p, Core.list_length(c <> rest)), Nat.is_lt(p, Core.list_length(rest)), cong), hlt)
      +tok = Core.name_at(rest, p)
      +ih = name_at_in_list(rest, p, hp)
      +lc2 = list_contains_cons(c, rest, tok)
      +ccong = Equal.cong(Bool, Bool, y => Bool.or(Nat.is_eq(c, tok), y), Core.list_contains(rest, tok), True{}, ih)
      +orT = or_true_right(Nat.is_eq(c, tok))
      +hf = Equal.trans(Bool, Bool.or(Nat.is_eq(c, tok), Core.list_contains(rest, tok)), Bool.or(Nat.is_eq(c, tok), True{}), True{}, ccong, orT)
      Equal.trans(Bool, Core.list_contains(c <> rest, tok), Bool.or(Nat.is_eq(c, tok), Core.list_contains(rest, tok)), True{}, lc2, hf)

def scan_target_head_false(+request: Core.AssignNamesRequest, +idx: Nat, +c: Nat, +rest: +List<Nat>, +t: Nat, +hdist: {Core.candidates_distinct_list(c <> rest) == True{} : Bool}, +htarget: {Nat.is_lt(1n+t, Core.list_length(c <> rest)) == True{} : Bool}, +hscan: {Core.scan_candidates(request, idx, c <> rest) == Core.name_at(rest, t) : Nat}, +b: Bool, +hb: {b == Core.candidate_is_free(request, idx, c) : Bool}) -> {b == False{} : Bool}:
  match b:
    case True{}:
      +htrue = Equal.sym(Bool, True{}, Core.candidate_is_free(request, idx, c), hb)
      +se = scan_head_true_eq(request, idx, c, rest, htrue)
      +cs = Equal.trans(Nat, c, Core.scan_candidates(request, idx, c <> rest), Core.name_at(rest, t), Equal.sym(Nat, Core.scan_candidates(request, idx, c <> rest), c, se), hscan)
      +lc = list_length_cons(c, rest)
      +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(1n+t, x), Core.list_length(c <> rest), Nat.add(1n, Core.list_length(rest)), lc)
      +ht = Equal.trans(Bool, Nat.is_lt(t, Core.list_length(rest)), Nat.is_lt(1n+t, Core.list_length(c <> rest)), True{}, Equal.sym(Bool, Nat.is_lt(1n+t, Core.list_length(c <> rest)), Nat.is_lt(t, Core.list_length(rest)), cong), htarget)
      +inrest = name_at_in_list(rest, t, ht)
      +cc = Equal.cong(Nat, Bool, x => Core.list_contains(rest, x), c, Core.name_at(rest, t), cs)
      +hT = Equal.trans(Bool, Core.list_contains(rest, c), Core.list_contains(rest, Core.name_at(rest, t)), True{}, cc, inrest)
      +hF = distinct_head_not_contains(c, rest, hdist)
      +clash = Equal.trans(Bool, False{}, Core.list_contains(rest, c), True{}, Equal.sym(Bool, Core.list_contains(rest, c), False{}, hF), hT)
      Equal.sym(Bool, False{}, True{}, clash)
    case False{}:
      {==}

def scan_target_not_free_below(+request: Core.AssignNamesRequest, +idx: Nat, +cands: +List<Nat>, +target: Nat, +q: Nat, +hdist: {Core.candidates_distinct_list(cands) == True{} : Bool}, +htarget: {Nat.is_lt(target, Core.list_length(cands)) == True{} : Bool}, +hscan: {Core.scan_candidates(request, idx, cands) == Core.name_at(cands, target) : Nat}, +hq: {Nat.is_lt(q, target) == True{} : Bool}) -> {Core.candidate_is_free(request, idx, Core.name_at(cands, q)) == False{} : Bool}:
  match cands target q:
    case Nil{} _ _:
      Empty.absurd({Core.candidate_is_free(request, idx, Core.name_at(Nil{}, q)) == False{} : Bool}, not_lt_zero(target, htarget))
    case (+c) <> (+rest) 0n _:
      Empty.absurd({Core.candidate_is_free(request, idx, Core.name_at(c <> rest, q)) == False{} : Bool}, not_lt_zero(q, hq))
    case (+c) <> (+rest) 1n+t 0n:
      scan_target_head_false(request, idx, c, rest, t, hdist, htarget, hscan, Core.candidate_is_free(request, idx, c), {==})
    case (+c) <> (+rest) 1n+t 1n+r:
      +bf = scan_target_head_false(request, idx, c, rest, t, hdist, htarget, hscan, Core.candidate_is_free(request, idx, c), {==})
      +hf = bf
      +hrestscan = Equal.trans(Nat, Core.scan_candidates(request, idx, rest), Core.scan_candidates(request, idx, c <> rest), Core.name_at(rest, t), Equal.sym(Nat, Core.scan_candidates(request, idx, c <> rest), Core.scan_candidates(request, idx, rest), scan_head_false_eq(request, idx, c, rest, hf)), hscan)
      +hdrest = distinct_rest(c, rest, hdist)
      +lc = list_length_cons(c, rest)
      +cong = Equal.cong(Nat, Bool, x => Nat.is_lt(1n+t, x), Core.list_length(c <> rest), Nat.add(1n, Core.list_length(rest)), lc)
      +htrest = Equal.trans(Bool, Nat.is_lt(t, Core.list_length(rest)), Nat.is_lt(1n+t, Core.list_length(c <> rest)), True{}, Equal.sym(Bool, Nat.is_lt(1n+t, Core.list_length(c <> rest)), Nat.is_lt(t, Core.list_length(rest)), cong), htarget)
      scan_target_not_free_below(request, idx, rest, t, r, hdrest, htrest, hrestscan, hq)

def earlier_before_scan_target(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +target: Nat, +hdist: {Core.candidates_distinct_list(Core.candidates_of_entry(Core.entry_at_loop(entries, idx))) == True{} : Bool}, +htarget: {Nat.is_lt(target, Core.list_length(Core.candidates_of_entry(Core.entry_at_loop(entries, idx)))) == True{} : Bool}, +hscan: {Core.scan_candidates(Core.AssignNamesRequest{entries, globals, default_token}, idx, Core.candidates_of_entry(Core.entry_at_loop(entries, idx))) == Core.name_at(Core.candidates_of_entry(Core.entry_at_loop(entries, idx)), target) : Nat}, +limit: Nat, +hlimit: {Nat.is_lt(limit, Nat.add(1n, target)) == True{} : Bool}) -> {Core.earlier_candidates_blocked(Core.AssignNamesRequest{entries, globals, default_token}, idx, limit) == True{} : Bool}:
  match limit:
    case 0n:
      {==}
    case 1n+p:
      +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, idx))
      +hp = hlimit
      +nf = scan_target_not_free_below(req, idx, cands, target, p, hdist, htarget, hscan, hp)
      +rec = earlier_before_scan_target(entries, globals, default_token, idx, target, hdist, htarget, hscan, p, lt_succ_right(p, target, hp))
      %Equal.sym(Bool, Core.candidate_is_free(req, idx, Core.candidate_at(req, idx, p)), False{}, nf) : {Bool.pick(Unit -> Bool, _, _ => False{}, _ => Core.earlier_candidates_blocked(req, idx, p))(Unit{}) == True{} : Bool}
      rec

# ---------- Export ownership and exports_unique ----------

def nat_eq_true_eq(+a: Nat, +b: Nat, +h: {Nat.is_eq(a, b) == True{} : Bool}) -> {a == b : Nat}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      Empty.absurd({0n == 1n+q : Nat}, noFalseTrue(h))
    case 1n+p 0n:
      Empty.absurd({1n+p == 0n : Nat}, noFalseTrue(h))
    case 1n+p 1n+q:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), p, q, nat_eq_true_eq(p, q, h))

def bool_false_of_not_true(+b: Bool, hnot: ({b == True{} : Bool} -> Empty)) -> {b == False{} : Bool}:
  match b:
    case True{}:
      Empty.absurd({True{} == False{} : Bool}, hnot({==}))
    case False{}:
      {==}

def nat_eq_false_of_ne(+a: Nat, +b: Nat, hne: ({a == b : Nat} -> Empty)) -> {Nat.is_eq(a, b) == False{} : Bool}:
  bool_false_of_not_true(Nat.is_eq(a, b), htrue => hne(nat_eq_true_eq(a, b, htrue)))

def owner_count_shift(+entries: +List<Core.NameEntry>, +tok: Nat, +acc: Nat) -> {Core.export_owner_count_loop(entries, tok, acc) == Nat.add(acc, Core.export_owner_count_loop(entries, tok, 0n)) : Nat}:
  match entries:
    case Nil{}:
      Equal.sym(Nat, Nat.add(acc, 0n), acc, add_zero(acc))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest):
      +cond = Core.list_contains(exports, tok)
      +d = Core.add_if(cond, 0n)
      +b = Core.export_owner_count_loop(rest, tok, 0n)
      +ih = owner_count_shift(rest, tok, Core.add_if(cond, acc))
      +ih2 = owner_count_shift(rest, tok, d)
      %Equal.sym(Nat, Core.export_owner_count_loop(rest, tok, d), Nat.add(d, b), ih2) : {Core.export_owner_count_loop(rest, tok, Core.add_if(cond, acc)) == Nat.add(acc, _) : Nat}
      %Equal.sym(Nat, Core.export_owner_count_loop(rest, tok, Core.add_if(cond, acc)), Nat.add(Core.add_if(cond, acc), b), ih) : {_ == Nat.add(acc, Nat.add(d, b)) : Nat}
      +sh = add_if_shift(cond, acc)
      %Equal.sym(Nat, Core.add_if(cond, acc), Nat.add(acc, d), sh) : {Nat.add(_, b) == Nat.add(acc, Nat.add(d, b)) : Nat}
      add_assoc(acc, d, b)

def exports_of_entry(+entry: Core.NameEntry) -> +List<Nat>:
  match entry:
    case Core.NameEntry{_, +exports, _, _, _}:
      exports

def owner_count_cons_zero(+entry: Core.NameEntry, +rest: +List<Core.NameEntry>, +tok: Nat) -> {Core.export_owner_count_loop(entry <> rest, tok, 0n) == Nat.add(Core.add_if(Core.list_contains(exports_of_entry(entry), tok), 0n), Core.export_owner_count_loop(rest, tok, 0n)) : Nat}:
  match entry:
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates}:
      owner_count_shift(rest, tok, Core.add_if(Core.list_contains(exports, tok), 0n))

def owner_count_positive_step(cond: Bool, +n: Nat, +hpos: {Nat.is_le(n, 0n) == False{} : Bool}) -> {Nat.is_le(Nat.add(Core.add_if(cond, 0n), n), 0n) == False{} : Bool}:
  match cond:
    case True{}:
      {==}
    case False{}:
      hpos

def owner_count_positive_loop(+entries: +List<Core.NameEntry>, +tok: Nat, +idx: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +hcontains: {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, idx)), tok) == True{} : Bool}) -> {Nat.is_le(Core.export_owner_count_loop(entries, tok, 0n), 0n) == False{} : Bool}:
  match entries idx:
    case Nil{} _:
      Empty.absurd({Nat.is_le(Core.export_owner_count_loop(Nil{}, tok, 0n), 0n) == False{} : Bool}, not_lt_zero(idx, hlt))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      +entry: Core.NameEntry = Core.NameEntry{ideal, exports, declared, forbidden, candidates}
      +oc = owner_count_cons_zero(entry, rest, tok)
      +cond = Core.list_contains(exports, tok)
      +goal0 = Equal.sym(Nat, Core.export_owner_count_loop(entry <> rest, tok, 0n), Nat.add(Core.add_if(cond, 0n), Core.export_owner_count_loop(rest, tok, 0n)), oc)
      %goal0 : {Nat.is_le(_, 0n) == False{} : Bool}
      %Equal.sym(Bool, cond, True{}, hcontains) : {Nat.is_le(Nat.add(Core.add_if(_, 0n), Core.export_owner_count_loop(rest, tok, 0n)), 0n) == False{} : Bool}
      {==}
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      +entry: Core.NameEntry = Core.NameEntry{ideal, exports, declared, forbidden, candidates}
      +hrestlt = lt_rest(entry, rest, p, hlt)
      +ih = owner_count_positive_loop(rest, tok, p, hrestlt, hcontains)
      +oc = owner_count_cons_zero(entry, rest, tok)
      +cond = Core.list_contains(exports, tok)
      +goal0 = Equal.sym(Nat, Core.export_owner_count_loop(entry <> rest, tok, 0n), Nat.add(Core.add_if(cond, 0n), Core.export_owner_count_loop(rest, tok, 0n)), oc)
      %goal0 : {Nat.is_le(_, 0n) == False{} : Bool}
      owner_count_positive_step(cond, Core.export_owner_count_loop(rest, tok, 0n), ih)

def le_one_false_succ(+n: Nat, +h: {Nat.is_le(n, 1n) == False{} : Bool}) -> {Nat.is_le(Nat.add(1n, n), 1n) == False{} : Bool}:
  match n:
    case 0n:
      h
    case 1n+p:
      {==}

def le_one_false_positive(+n: Nat, +hpos: {Nat.is_le(n, 0n) == False{} : Bool}) -> {Nat.is_le(Nat.add(1n, n), 1n) == False{} : Bool}:
  match n:
    case 0n:
      Empty.absurd({Nat.is_le(Nat.add(1n, 0n), 1n) == False{} : Bool}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hpos)))
    case 1n+p:
      {==}

def le_one_false_add_if(cond: Bool, +n: Nat, +h: {Nat.is_le(n, 1n) == False{} : Bool}) -> {Nat.is_le(Nat.add(Core.add_if(cond, 0n), n), 1n) == False{} : Bool}:
  match cond:
    case True{}:
      le_one_false_succ(n, h)
    case False{}:
      h

def owner_count_two_false(+entries: +List<Core.NameEntry>, +tok: Nat, +i: Nat, +j: Nat, +hlti: {Nat.is_lt(i, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +hltj: {Nat.is_lt(j, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +hij: {Nat.is_lt(i, j) == True{} : Bool}, +hi: {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, i)), tok) == True{} : Bool}, +hj: {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, j)), tok) == True{} : Bool}) -> {Nat.is_le(Core.export_owner_count_loop(entries, tok, 0n), 1n) == False{} : Bool}:
  match entries i j:
    case Nil{} _ _:
      Empty.absurd({Nat.is_le(Core.export_owner_count_loop(Nil{}, tok, 0n), 1n) == False{} : Bool}, not_lt_zero(i, hlti))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n 0n:
      Empty.absurd({Nat.is_le(Core.export_owner_count_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, tok, 0n), 1n) == False{} : Bool}, not_lt_zero(0n, hij))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n 1n+q:
      +entry: Core.NameEntry = Core.NameEntry{ideal, exports, declared, forbidden, candidates}
      +hrestlt = lt_rest(entry, rest, q, hltj)
      +hpos = owner_count_positive_loop(rest, tok, q, hrestlt, hj)
      +oc = owner_count_cons_zero(entry, rest, tok)
      +cond = Core.list_contains(exports, tok)
      +goal0 = Equal.sym(Nat, Core.export_owner_count_loop(entry <> rest, tok, 0n), Nat.add(Core.add_if(cond, 0n), Core.export_owner_count_loop(rest, tok, 0n)), oc)
      %goal0 : {Nat.is_le(_, 1n) == False{} : Bool}
      %Equal.sym(Bool, cond, True{}, hi) : {Nat.is_le(Nat.add(Core.add_if(_, 0n), Core.export_owner_count_loop(rest, tok, 0n)), 1n) == False{} : Bool}
      le_one_false_positive(Core.export_owner_count_loop(rest, tok, 0n), hpos)
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p 0n:
      Empty.absurd({Nat.is_le(Core.export_owner_count_loop(Core.NameEntry{ideal, exports, declared, forbidden, candidates} <> rest, tok, 0n), 1n) == False{} : Bool}, noFalseTrue(hij))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p 1n+q:
      +entry: Core.NameEntry = Core.NameEntry{ideal, exports, declared, forbidden, candidates}
      +hltiRest = lt_rest(entry, rest, p, hlti)
      +hltjRest = lt_rest(entry, rest, q, hltj)
      +ih = owner_count_two_false(rest, tok, p, q, hltiRest, hltjRest, hij, hi, hj)
      +oc = owner_count_cons_zero(entry, rest, tok)
      +cond = Core.list_contains(exports, tok)
      +goal0 = Equal.sym(Nat, Core.export_owner_count_loop(entry <> rest, tok, 0n), Nat.add(Core.add_if(cond, 0n), Core.export_owner_count_loop(rest, tok, 0n)), oc)
      %goal0 : {Nat.is_le(_, 1n) == False{} : Bool}
      le_one_false_add_if(cond, Core.export_owner_count_loop(rest, tok, 0n), ih)

def pick_branch_cond(c: Bool, +x: Bool, +h: {Bool.pick(Unit -> Bool, c, _ => x, _ => False{})(Unit{}) == True{} : Bool}) -> {c == True{} : Bool}:
  match c:
    case True{}:
      {==}
    case False{}:
      h

def pick_true_true(c: Bool) -> {Bool.pick(Unit -> Bool, c, _ => True{}, _ => True{})(Unit{}) == True{} : Bool}:
  match c:
    case True{}:
      {==}
    case False{}:
      {==}

def pick_branch_true_right(c: Bool, +x: Bool, +h: {x == True{} : Bool}) -> {Bool.pick(Unit -> Bool, c, _ => True{}, _ => x)(Unit{}) == True{} : Bool}:
  match c:
    case True{}:
      {==}
    case False{}:
      h

def exports_list_unique_contains_step(+request: Core.AssignNamesRequest, +x: Nat, +rest: +List<Nat>, +tok: Nat, +c: Bool, +hc: {c == Nat.is_le(Core.export_owner_count(request, x), 1n) : Bool}, +b: Bool, +hb: {b == Nat.is_eq(x, tok) : Bool}, +h_unique: {Core.exports_list_unique(request, x <> rest) == True{} : Bool}, +h_contains: {Core.list_contains(x <> rest, tok) == True{} : Bool}, rec: {Core.exports_list_unique(request, rest) == True{} : Bool} -> {Core.list_contains(rest, tok) == True{} : Bool} -> {Nat.is_le(Core.export_owner_count(request, tok), 1n) == True{} : Bool}) -> {Nat.is_le(Core.export_owner_count(request, tok), 1n) == True{} : Bool}:
  match c b:
    case False{} _:
      +cong = Equal.cong(Bool, Bool, cond => Bool.pick(Unit -> Bool, cond, _ => Core.exports_list_unique(request, rest), _ => False{})(Unit{}), False{}, Nat.is_le(Core.export_owner_count(request, x), 1n), hc)
      +clash = Equal.trans(Bool, False{}, Core.exports_list_unique(request, x <> rest), True{}, cong, h_unique)
      Empty.absurd({Nat.is_le(Core.export_owner_count(request, tok), 1n) == True{} : Bool}, noFalseTrue(clash))
    case True{} True{}:
      +htrue = Equal.sym(Bool, True{}, Nat.is_eq(x, tok), hb)
      +xeq = nat_eq_true_eq(x, tok, htrue)
      +cproof = Equal.sym(Bool, True{}, Nat.is_le(Core.export_owner_count(request, x), 1n), hc)
      +cong = Equal.cong(Nat, Bool, y => Nat.is_le(Core.export_owner_count(request, y), 1n), x, tok, xeq)
      Equal.trans(Bool, Nat.is_le(Core.export_owner_count(request, tok), 1n), Nat.is_le(Core.export_owner_count(request, x), 1n), True{}, Equal.sym(Bool, Nat.is_le(Core.export_owner_count(request, x), 1n), Nat.is_le(Core.export_owner_count(request, tok), 1n), cong), cproof)
    case True{} False{}:
      +hbh = Equal.sym(Bool, False{}, Nat.is_eq(x, tok), hb)
      +congC = Equal.cong(Bool, Bool, cond => Bool.pick(Unit -> Bool, cond, _ => Core.exports_list_unique(request, rest), _ => False{})(Unit{}), True{}, Nat.is_le(Core.export_owner_count(request, x), 1n), hc)
      +hurest = Equal.trans(Bool, Core.exports_list_unique(request, rest), Core.exports_list_unique(request, x <> rest), True{}, congC, h_unique)
      +hcons = list_contains_cons(x, rest, tok)
      +orTrue = Equal.trans(Bool, Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)), Core.list_contains(x <> rest, tok), True{}, Equal.sym(Bool, Core.list_contains(x <> rest, tok), Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)), hcons), h_contains)
      +eqOr = Equal.cong(Bool, Bool, cond => Bool.or(cond, Core.list_contains(rest, tok)), Nat.is_eq(x, tok), False{}, hbh)
      +orFalseTrue = Equal.trans(Bool, Bool.or(False{}, Core.list_contains(rest, tok)), Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)), True{}, Equal.sym(Bool, Bool.or(Nat.is_eq(x, tok), Core.list_contains(rest, tok)), Bool.or(False{}, Core.list_contains(rest, tok)), eqOr), orTrue)
      +restTrue = Equal.trans(Bool, Core.list_contains(rest, tok), Bool.or(False{}, Core.list_contains(rest, tok)), True{}, Equal.sym(Bool, Bool.or(False{}, Core.list_contains(rest, tok)), Core.list_contains(rest, tok), false_or(Core.list_contains(rest, tok))), orFalseTrue)
      rec(hurest, restTrue)

def exports_list_unique_contains(+request: Core.AssignNamesRequest, +items: +List<Nat>, +tok: Nat, +h_unique: {Core.exports_list_unique(request, items) == True{} : Bool}, +h_contains: {Core.list_contains(items, tok) == True{} : Bool}) -> {Nat.is_le(Core.export_owner_count(request, tok), 1n) == True{} : Bool}:
  match items:
    case Nil{}:
      Empty.absurd({Nat.is_le(Core.export_owner_count(request, tok), 1n) == True{} : Bool}, noFalseTrue(h_contains))
    case (+x) <> (+rest):
      +c = Nat.is_le(Core.export_owner_count(request, x), 1n)
      +b = Nat.is_eq(x, tok)
      exports_list_unique_contains_step(request, x, rest, tok, c, {==}, b, {==}, h_unique, h_contains, hurest => hcrest => exports_list_unique_contains(request, rest, tok, hurest, hcrest))

def exports_unique_entry_loop(+request: Core.AssignNamesRequest, +entries: +List<Core.NameEntry>, +idx: Nat, +h_unique: {Core.exports_unique_loop(request, entries) == True{} : Bool}, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}) -> {Core.exports_list_unique(request, exports_of_entry(Core.entry_at_loop(entries, idx))) == True{} : Bool}:
  match entries idx:
    case Nil{} _:
      Empty.absurd({Core.exports_list_unique(request, exports_of_entry(Core.entry_at_loop(Nil{}, idx))) == True{} : Bool}, not_lt_zero(idx, hlt))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      pick_branch_cond(Core.exports_list_unique(request, exports), Core.exports_unique_loop(request, rest), h_unique)
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      +entry: Core.NameEntry = Core.NameEntry{ideal, exports, declared, forbidden, candidates}
      +hrest = pick_branch_true(Core.exports_list_unique(request, exports), Core.exports_unique_loop(request, rest), h_unique)
      +hrestlt = lt_rest(entry, rest, p, hlt)
      exports_unique_entry_loop(request, rest, p, hrest, hrestlt)

def exports_unique_entry(+request: Core.AssignNamesRequest, +idx: Nat, +hxu: {Core.exports_unique(request) == True{} : Bool}, +hlt: {Nat.is_lt(idx, Core.entry_count(request)) == True{} : Bool}) -> {Core.exports_list_unique(request, exports_of_entry(Core.entry_at(request, idx))) == True{} : Bool}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      exports_unique_entry_loop(Core.AssignNamesRequest{entries, globals, default_token}, entries, idx, hxu, hlt)

def export_used_of_entry_contains(+entries: +List<Core.NameEntry>, +idx: Nat, +tok: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +hcontains: {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, idx)), tok) == True{} : Bool}) -> {Core.export_name_used_loop(entries, tok) == True{} : Bool}:
  match entries idx:
    case Nil{} _:
      Empty.absurd({Core.export_name_used_loop(Nil{}, tok) == True{} : Bool}, not_lt_zero(idx, hlt))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      %Equal.sym(Bool, Core.list_contains(exports, tok), True{}, hcontains) : {Bool.pick(Unit -> Bool, _, _ => True{}, _ => Core.export_name_used_loop(rest, tok))(Unit{}) == True{} : Bool}
      {==}
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      +entry: Core.NameEntry = Core.NameEntry{ideal, exports, declared, forbidden, candidates}
      +hrestlt = lt_rest(entry, rest, p, hlt)
      +ih = export_used_of_entry_contains(rest, p, tok, hrestlt, hcontains)
      pick_branch_true_right(Core.list_contains(exports, tok), Core.export_name_used_loop(rest, tok), ih)

def exports_unique_no_two(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +i: Nat, +j: Nat, +tok: Nat, +hxu: {Core.exports_unique(Core.AssignNamesRequest{entries, globals, default_token}) == True{} : Bool}, +hlti: {Nat.is_lt(i, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +hltj: {Nat.is_lt(j, Core.entry_count_loop(entries, 0n)) == True{} : Bool}, +hij: {Nat.is_lt(i, j) == True{} : Bool}, +hi: {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, i)), tok) == True{} : Bool}, +hj: {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, j)), tok) == True{} : Bool}) -> Empty:
  +req: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
  +hui = exports_unique_entry(req, i, hxu, hlti)
  +hle = exports_list_unique_contains(req, exports_of_entry(Core.entry_at_loop(entries, i)), tok, hui, hi)
  +hfalse = owner_count_two_false(entries, tok, i, j, hlti, hltj, hij, hi, hj)
  +clash = Equal.trans(Bool, False{}, Nat.is_le(Core.export_owner_count(req, tok), 1n), True{}, Equal.sym(Bool, Nat.is_le(Core.export_owner_count(req, tok), 1n), False{}, hfalse), hle)
  noFalseTrue(clash)

# ---------- Chosen-name origin and distinctness of chosen names ----------

def ideal_free_chosen_eq(+request: Core.AssignNamesRequest, +idx: Nat, +h: {Core.ideal_is_free(request, idx) == True{} : Bool}) -> {Core.chosen_at(request, idx) == Core.ideal_at(request, idx) : Nat}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +nf = name_at_fold(entries, globals, default_token, u0, i)
      %Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), fold_choice(entries, globals, default_token, u0, i), nf) : {_ == Core.ideal_at(Core.AssignNamesRequest{entries, globals, default_token}, i) : Nat}
      ideal_free_fold_choice(entries, globals, default_token, u0, i, h)

def ideal_free_exports_loop(+entries: +List<Core.NameEntry>, +globals: +List<Nat>, +default_token: Nat, +idx: Nat, +h: {Core.ideal_free_request_entry(Core.entry_at_loop(entries, idx), globals, default_token) == True{} : Bool}) -> {Core.list_contains(exports_of_entry(Core.entry_at_loop(entries, idx)), Core.ideal_of_entry(Core.entry_at_loop(entries, idx))) == True{} : Bool}:
  match entries idx:
    case Nil{} _:
      Empty.absurd({Core.list_contains(exports_of_entry(Core.entry_at_loop(Nil{}, idx)), Core.ideal_of_entry(Core.entry_at_loop(Nil{}, idx))) == True{} : Bool}, noFalseTrue(h))
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 0n:
      and_left(Core.list_contains(exports, ideal), Core.parts_allow(declared, forbidden, globals, default_token, ideal), h)
    case Core.NameEntry{+ideal, +exports, +declared, +forbidden, +candidates} <> (+rest) 1n+p:
      ideal_free_exports_loop(rest, globals, default_token, p, h)

def ideal_free_exports(+request: Core.AssignNamesRequest, +idx: Nat, +h: {Core.ideal_is_free(request, idx) == True{} : Bool}) -> {Core.list_contains(exports_of_entry(Core.entry_at(request, idx)), Core.ideal_at(request, idx)) == True{} : Bool}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      ideal_free_exports_loop(entries, globals, default_token, idx, h)

def blocked_chosen_used_false(+request: Core.AssignNamesRequest, +idx: Nat, +hready: {Core.names_ready(request) == True{} : Bool}, +hlt: {Nat.is_lt(idx, Core.entry_count(request)) == True{} : Bool}, +hideal: {Core.ideal_is_free(request, idx) == False{} : Bool}) -> {Core.used_before(request, idx, Core.chosen_at(request, idx)) == False{} : Bool}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +i = idx
      +u0 = Core.collect_exports_loop(entries, Nil{})
      +nf = name_at_fold(entries, globals, default_token, u0, i)
      +ib = ideal_blocked_choice_bool(entries, globals, default_token, i, hideal, Nat.is_lt(i, Core.entry_count_loop(entries, 0n)), {==})
      +eq = Equal.trans(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), fold_choice(entries, globals, default_token, u0, i), Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, i), nf, ib)
      %Equal.sym(Nat, Core.name_at(Core.assign_loop(entries, globals, default_token, u0, Nil{}), i), Core.first_free_candidate(Core.AssignNamesRequest{entries, globals, default_token}, i), eq) : {Core.used_before(Core.AssignNamesRequest{entries, globals, default_token}, i, _) == False{} : Bool}
      +cands = Core.candidates_of_entry(Core.entry_at_loop(entries, i))
      +reqC: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +er = entry_ready_of_names_ready(reqC, i, hready, hlt)
      +ep = entry_ready_parts(entries, globals, default_token, i)
      +ig = Nat.is_ge(Core.list_length(cands), Nat.add(2n, Core.blocked_in_candidates(reqC, i, cands, 0n)))
      +andTrue = Equal.trans(Bool, Bool.and(Core.candidates_distinct_list(cands), ig), Core.entry_ready(reqC, i), True{}, Equal.sym(Bool, Core.entry_ready(reqC, i), Bool.and(Core.candidates_distinct_list(cands), ig), ep), er)
      +igTrue = and_right(Core.candidates_distinct_list(cands), ig, andTrue)
      +free = scan_free_strong(reqC, i, cands, igTrue)
      +notUsed = pick_branch_true(Core.name_allowed(reqC, i, Core.first_free_candidate(reqC, i)), Bool.not(Core.used_before(reqC, i, Core.first_free_candidate(reqC, i))), free)
      not_true_to_false(Core.used_before(reqC, i, Core.first_free_candidate(reqC, i)), notUsed)

def export_used_false_of_used_before(+request: Core.AssignNamesRequest, +idx: Nat, +tok: Nat, +hused: {Core.used_before(request, idx, tok) == False{} : Bool}) -> {Core.export_name_used(request, tok) == False{} : Bool}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +reqC: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +fold = used_before_fold(entries, globals, default_token, idx, tok)
      +orFalse = Equal.trans(Bool, Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(reqC, idx, tok)), Core.used_before(reqC, idx, tok), False{}, Equal.sym(Bool, Core.used_before(reqC, idx, tok), Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(reqC, idx, tok)), fold), hused)
      or_false_left_elim(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(reqC, idx, tok), orFalse)

def chosen_before_false_loop(+request: Core.AssignNamesRequest, +idx: Nat, +tok: Nat, +hused: {Core.used_before(request, idx, tok) == False{} : Bool}) -> {Core.chosen_before_loop(request, idx, tok) == False{} : Bool}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +reqC: Core.AssignNamesRequest = Core.AssignNamesRequest{entries, globals, default_token}
      +fold = used_before_fold(entries, globals, default_token, idx, tok)
      +orFalse = Equal.trans(Bool, Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(reqC, idx, tok)), Core.used_before(reqC, idx, tok), False{}, Equal.sym(Bool, Core.used_before(reqC, idx, tok), Bool.or(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(reqC, idx, tok)), fold), hused)
      or_false_right_elim(Core.export_name_used_loop(entries, tok), Core.chosen_before_loop(reqC, idx, tok), orFalse)

def export_used_true_of_entry_contains_req(+request: Core.AssignNamesRequest, +idx: Nat, +tok: Nat, +hlt: {Nat.is_lt(idx, Core.entry_count(request)) == True{} : Bool}, +hcontains: {Core.list_contains(exports_of_entry(Core.entry_at(request, idx)), tok) == True{} : Bool}) -> {Core.export_name_used(request, tok) == True{} : Bool}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      export_used_of_entry_contains(entries, idx, tok, hlt, hcontains)

def exports_unique_no_two_req(+request: Core.AssignNamesRequest, +i: Nat, +j: Nat, +tok: Nat, +hxu: {Core.exports_unique(request) == True{} : Bool}, +hlti: {Nat.is_lt(i, Core.entry_count(request)) == True{} : Bool}, +hltj: {Nat.is_lt(j, Core.entry_count(request)) == True{} : Bool}, +hij: {Nat.is_lt(i, j) == True{} : Bool}, +hi: {Core.list_contains(exports_of_entry(Core.entry_at(request, i)), tok) == True{} : Bool}, +hj: {Core.list_contains(exports_of_entry(Core.entry_at(request, j)), tok) == True{} : Bool}) -> Empty:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      exports_unique_no_two(entries, globals, default_token, i, j, tok, hxu, hlti, hltj, hij, hi, hj)

def chosen_before_of_equal_at(+request: Core.AssignNamesRequest, +i: Nat, +j: Nat, +tok: Nat, +hij: {Nat.is_lt(i, j) == True{} : Bool}, +heq: {Core.chosen_at(request, i) == tok : Nat}, +b: Bool, +hb: {b == Nat.is_lt(i, count_pred(j)) : Bool}) -> {Core.chosen_before_loop(request, j, tok) == True{} : Bool}:
  match j b:
    case 0n _:
      Empty.absurd({Core.chosen_before_loop(request, 0n, tok) == True{} : Bool}, not_lt_zero(i, hij))
    case 1n+q True{}:
      +hiltq = Equal.sym(Bool, True{}, Nat.is_lt(i, q), hb)
      +ih = chosen_before_of_equal_at(request, i, q, tok, hiltq, heq, Nat.is_lt(i, count_pred(q)), {==})
      pick_branch_true_right(Nat.is_eq(Core.chosen_at(request, q), tok), Core.chosen_before_loop(request, q, tok), ih)
    case 1n+q False{}:
      +hnotlt = Equal.sym(Bool, False{}, Nat.is_lt(i, q), hb)
      +ieq = eq_of_lt_succ_not_lt(i, q, hij, hnotlt)
      +ceq = Equal.cong(Nat, Nat, x => Core.chosen_at(request, x), i, q, ieq)
      +cqe = Equal.trans(Nat, Core.chosen_at(request, q), Core.chosen_at(request, i), tok, Equal.sym(Nat, Core.chosen_at(request, i), Core.chosen_at(request, q), ceq), heq)
      +refl = nat_eq_refl(Core.chosen_at(request, q))
      +cong2 = Equal.cong(Nat, Bool, y => Nat.is_eq(Core.chosen_at(request, q), y), Core.chosen_at(request, q), tok, cqe)
      +condTrue = Equal.trans(Bool, Nat.is_eq(Core.chosen_at(request, q), tok), Nat.is_eq(Core.chosen_at(request, q), Core.chosen_at(request, q)), True{}, Equal.sym(Bool, Nat.is_eq(Core.chosen_at(request, q), Core.chosen_at(request, q)), Nat.is_eq(Core.chosen_at(request, q), tok), cong2), refl)
      %Equal.sym(Bool, Nat.is_eq(Core.chosen_at(request, q), tok), True{}, condTrue) : {Bool.pick(Unit -> Bool, _, _ => True{}, _ => Core.chosen_before_loop(request, q, tok))(Unit{}) == True{} : Bool}
      {==}

def chosen_pair_distinct(+request: Core.AssignNamesRequest, +i: Nat, +j: Nat, +bi: Bool, +bj: Bool, +hbi: {bi == Core.ideal_is_free(request, i) : Bool}, +hbj: {bj == Core.ideal_is_free(request, j) : Bool}, +hready: {Core.names_ready(request) == True{} : Bool}, +hlti: {Nat.is_lt(i, Core.entry_count(request)) == True{} : Bool}, +hltj: {Nat.is_lt(j, Core.entry_count(request)) == True{} : Bool}, +hij: {Nat.is_lt(i, j) == True{} : Bool}, +hxu: {Core.exports_unique(request) == True{} : Bool}) -> {Nat.is_eq(Core.chosen_at(request, i), Core.chosen_at(request, j)) == False{} : Bool}:
  match bi bj:
    case True{} True{}:
      +ci = Core.chosen_at(request, i)
      +cj = Core.chosen_at(request, j)
      +hfreeI = Equal.sym(Bool, True{}, Core.ideal_is_free(request, i), hbi)
      +hfreeJ = Equal.sym(Bool, True{}, Core.ideal_is_free(request, j), hbj)
      +ceqi = ideal_free_chosen_eq(request, i, hfreeI)
      +ceqj = ideal_free_chosen_eq(request, j, hfreeJ)
      +expiIdeal = ideal_free_exports(request, i, hfreeI)
      +expjIdeal = ideal_free_exports(request, j, hfreeJ)
      +congI = Equal.cong(Nat, Bool, x => Core.list_contains(exports_of_entry(Core.entry_at(request, i)), x), ci, Core.ideal_at(request, i), ceqi)
      +expi = Equal.trans(Bool, Core.list_contains(exports_of_entry(Core.entry_at(request, i)), ci), Core.list_contains(exports_of_entry(Core.entry_at(request, i)), Core.ideal_at(request, i)), True{}, congI, expiIdeal)
      +congJ = Equal.cong(Nat, Bool, x => Core.list_contains(exports_of_entry(Core.entry_at(request, j)), x), cj, Core.ideal_at(request, j), ceqj)
      +expj = Equal.trans(Bool, Core.list_contains(exports_of_entry(Core.entry_at(request, j)), cj), Core.list_contains(exports_of_entry(Core.entry_at(request, j)), Core.ideal_at(request, j)), True{}, congJ, expjIdeal)
      nat_eq_false_of_ne(ci, cj, heq => exports_unique_no_two_req(request, i, j, ci, hxu, hlti, hltj, hij, expi, Equal.trans(Bool, Core.list_contains(exports_of_entry(Core.entry_at(request, j)), ci), Core.list_contains(exports_of_entry(Core.entry_at(request, j)), cj), True{}, Equal.cong(Nat, Bool, x => Core.list_contains(exports_of_entry(Core.entry_at(request, j)), x), ci, cj, heq), expj)))
    case True{} False{}:
      +ci = Core.chosen_at(request, i)
      +cj = Core.chosen_at(request, j)
      +hfreeI = Equal.sym(Bool, True{}, Core.ideal_is_free(request, i), hbi)
      +ceqi = ideal_free_chosen_eq(request, i, hfreeI)
      +expiIdeal = ideal_free_exports(request, i, hfreeI)
      +congI = Equal.cong(Nat, Bool, x => Core.list_contains(exports_of_entry(Core.entry_at(request, i)), x), ci, Core.ideal_at(request, i), ceqi)
      +expi = Equal.trans(Bool, Core.list_contains(exports_of_entry(Core.entry_at(request, i)), ci), Core.list_contains(exports_of_entry(Core.entry_at(request, i)), Core.ideal_at(request, i)), True{}, congI, expiIdeal)
      +expTrueI = export_used_true_of_entry_contains_req(request, i, ci, hlti, expi)
      +hblockJ = Equal.sym(Bool, False{}, Core.ideal_is_free(request, j), hbj)
      +usedFalseJ = blocked_chosen_used_false(request, j, hready, hltj, hblockJ)
      +expFalseJ = export_used_false_of_used_before(request, j, cj, usedFalseJ)
      nat_eq_false_of_ne(ci, cj, heq => noFalseTrue(Equal.trans(Bool, False{}, Core.export_name_used(request, cj), True{}, Equal.sym(Bool, Core.export_name_used(request, cj), False{}, expFalseJ), Equal.trans(Bool, Core.export_name_used(request, cj), Core.export_name_used(request, ci), True{}, Equal.sym(Bool, Core.export_name_used(request, ci), Core.export_name_used(request, cj), Equal.cong(Nat, Bool, x => Core.export_name_used(request, x), ci, cj, heq)), expTrueI))))
    case False{} True{}:
      +ci = Core.chosen_at(request, i)
      +cj = Core.chosen_at(request, j)
      +hfreeJ = Equal.sym(Bool, True{}, Core.ideal_is_free(request, j), hbj)
      +ceqj = ideal_free_chosen_eq(request, j, hfreeJ)
      +expjIdeal = ideal_free_exports(request, j, hfreeJ)
      +congJ = Equal.cong(Nat, Bool, x => Core.list_contains(exports_of_entry(Core.entry_at(request, j)), x), cj, Core.ideal_at(request, j), ceqj)
      +expj = Equal.trans(Bool, Core.list_contains(exports_of_entry(Core.entry_at(request, j)), cj), Core.list_contains(exports_of_entry(Core.entry_at(request, j)), Core.ideal_at(request, j)), True{}, congJ, expjIdeal)
      +expTrueJ = export_used_true_of_entry_contains_req(request, j, cj, hltj, expj)
      +hblockI = Equal.sym(Bool, False{}, Core.ideal_is_free(request, i), hbi)
      +usedFalseI = blocked_chosen_used_false(request, i, hready, hlti, hblockI)
      +expFalseI = export_used_false_of_used_before(request, i, ci, usedFalseI)
      nat_eq_false_of_ne(ci, cj, heq => noFalseTrue(Equal.trans(Bool, False{}, Core.export_name_used(request, ci), True{}, Equal.sym(Bool, Core.export_name_used(request, ci), False{}, expFalseI), Equal.trans(Bool, Core.export_name_used(request, ci), Core.export_name_used(request, cj), True{}, Equal.cong(Nat, Bool, x => Core.export_name_used(request, x), ci, cj, heq), expTrueJ))))
    case False{} False{}:
      +ci = Core.chosen_at(request, i)
      +cj = Core.chosen_at(request, j)
      +hblockI = Equal.sym(Bool, False{}, Core.ideal_is_free(request, i), hbi)
      +hblockJ = Equal.sym(Bool, False{}, Core.ideal_is_free(request, j), hbj)
      +usedFalseI = blocked_chosen_used_false(request, i, hready, hlti, hblockI)
      +usedFalseJ = blocked_chosen_used_false(request, j, hready, hltj, hblockJ)
      +beforeFalseJ = chosen_before_false_loop(request, j, cj, usedFalseJ)
      +beforeTrueI = chosen_before_of_equal_at(request, i, j, ci, hij, {==}, Nat.is_lt(i, count_pred(j)), {==})
      nat_eq_false_of_ne(ci, cj, heq => noFalseTrue(Equal.trans(Bool, False{}, Core.chosen_before_loop(request, j, cj), True{}, Equal.sym(Bool, Core.chosen_before_loop(request, j, cj), False{}, beforeFalseJ), Equal.trans(Bool, Core.chosen_before_loop(request, j, cj), Core.chosen_before_loop(request, j, ci), True{}, Equal.sym(Bool, Core.chosen_before_loop(request, j, ci), Core.chosen_before_loop(request, j, cj), Equal.cong(Nat, Bool, x => Core.chosen_before_loop(request, j, x), ci, cj, heq)), beforeTrueI))))

# ---------- List count conservation and at-most-once counts ----------

def count_shift(+items: +List<Nat>, +tok: Nat, +acc: Nat) -> {Core.nat_list_count_loop(items, tok, acc) == Nat.add(acc, Core.list_count(items, tok)) : Nat}:
  match items:
    case Nil{}:
      Equal.sym(Nat, Nat.add(acc, 0n), acc, add_zero(acc))
    case (+x) <> (+rest):
      +cond = Nat.is_eq(x, tok)
      +d = Core.add_if(cond, 0n)
      +b = Core.list_count(rest, tok)
      +ih = count_shift(rest, tok, Core.add_if(cond, acc))
      +ih2 = count_shift(rest, tok, d)
      +step2 = Equal.cong(Nat, Nat, a => Nat.add(a, b), Core.add_if(cond, acc), Nat.add(acc, d), add_if_shift(cond, acc))
      +step3 = add_assoc(acc, d, b)
      +step4 = Equal.cong(Nat, Nat, y => Nat.add(acc, y), Nat.add(d, b), Core.nat_list_count_loop(rest, tok, d), Equal.sym(Nat, Core.nat_list_count_loop(rest, tok, d), Nat.add(d, b), ih2))
      +t1 = Equal.trans(Nat, Core.nat_list_count_loop(rest, tok, Core.add_if(cond, acc)), Nat.add(Core.add_if(cond, acc), b), Nat.add(Nat.add(acc, d), b), ih, step2)
      +t2 = Equal.trans(Nat, Core.nat_list_count_loop(rest, tok, Core.add_if(cond, acc)), Nat.add(Nat.add(acc, d), b), Nat.add(acc, Nat.add(d, b)), t1, step3)
      Equal.trans(Nat, Core.nat_list_count_loop(rest, tok, Core.add_if(cond, acc)), Nat.add(acc, Nat.add(d, b)), Nat.add(acc, Core.nat_list_count_loop(rest, tok, d)), t2, step4)

def list_count_cons(+x: Nat, +rest: +List<Nat>, +tok: Nat) -> {Core.list_count(x <> rest, tok) == Nat.add(Core.add_if(Nat.is_eq(x, tok), 0n), Core.list_count(rest, tok)) : Nat}:
  count_shift(rest, tok, Core.add_if(Nat.is_eq(x, tok), 0n))

def lt_zero_list_cons(+x: Nat, +rest: +List<Nat>) -> {Nat.is_lt(0n, Core.list_length(x <> rest)) == True{} : Bool}:
  +lc = list_length_cons(x, rest)
  +cong = Equal.cong(Nat, Bool, y => Nat.is_lt(0n, y), Core.list_length(x <> rest), Nat.add(1n, Core.list_length(rest)), lc)
  Equal.trans(Bool, Nat.is_lt(0n, Core.list_length(x <> rest)), Nat.is_lt(0n, Nat.add(1n, Core.list_length(rest))), True{}, cong, {==})

def lt_succ_len_cons(+x: Nat, +rest: +List<Nat>, +q: Nat, +hq: {Nat.is_lt(q, Core.list_length(rest)) == True{} : Bool}) -> {Nat.is_lt(Nat.add(1n, q), Core.list_length(x <> rest)) == True{} : Bool}:
  +lc = list_length_cons(x, rest)
  +cong = Equal.cong(Nat, Bool, y => Nat.is_lt(Nat.add(1n, q), y), Core.list_length(x <> rest), Nat.add(1n, Core.list_length(rest)), lc)
  Equal.trans(Bool, Nat.is_lt(Nat.add(1n, q), Core.list_length(x <> rest)), Nat.is_lt(Nat.add(1n, q), Nat.add(1n, Core.list_length(rest))), True{}, cong, hq)

def count_zero_shift_no_match(+x: Nat, +rest: +List<Nat>, +tok: Nat, hno: @q:Nat -> {Nat.is_lt(q, Core.list_length(x <> rest)) == True{} : Bool} -> {Core.name_at(x <> rest, q) == tok : Nat} -> Empty, q: Nat, hltq: {Nat.is_lt(q, Core.list_length(rest)) == True{} : Bool}, heqrest: {Core.name_at(rest, q) == tok : Nat}) -> Empty:
  +q2 = q
  hno(Nat.add(1n, q2), lt_succ_len_cons(x, rest, q2, hltq), heqrest)

def count_zero_no_match_go(+xs: +List<Nat>, +tok: Nat, hno: @q:Nat -> {Nat.is_lt(q, Core.list_length(xs)) == True{} : Bool} -> {Core.name_at(xs, q) == tok : Nat} -> Empty, +b: Bool, +hb: {b == Nat.is_eq(Core.name_at(xs, 0n), tok) : Bool}) -> {Core.list_count(xs, tok) == 0n : Nat}:
  match xs b:
    case Nil{} _:
      {==}
    case (+x) <> (+rest) True{}:
      +htrueExpr = Equal.sym(Bool, True{}, Nat.is_eq(Core.name_at(x <> rest, 0n), tok), hb)
      +xeq = nat_eq_true_eq(x, tok, htrueExpr)
      Empty.absurd({Core.list_count(x <> rest, tok) == 0n : Nat}, hno(0n, lt_zero_list_cons(x, rest), xeq))
    case (+x) <> (+rest) False{}:
      +hfalseExpr = Equal.sym(Bool, False{}, Nat.is_eq(Core.name_at(x <> rest, 0n), tok), hb)
      hnoRest = count_zero_shift_no_match(x, rest, tok, hno)
      +ih = count_zero_no_match_go(rest, tok, hnoRest, Nat.is_eq(Core.name_at(rest, 0n), tok), {==})
      +lc = list_count_cons(x, rest, tok)
      +cong = Equal.cong(Bool, Nat, cond => Nat.add(Core.add_if(cond, 0n), Core.list_count(rest, tok)), Nat.is_eq(x, tok), False{}, hfalseExpr)
      +hAfter = Equal.trans(Nat, Nat.add(Core.add_if(Nat.is_eq(x, tok), 0n), Core.list_count(rest, tok)), Nat.add(Core.add_if(False{}, 0n), Core.list_count(rest, tok)), 0n, cong, ih)
      Equal.trans(Nat, Core.list_count(x <> rest, tok), Nat.add(Core.add_if(Nat.is_eq(x, tok), 0n), Core.list_count(rest, tok)), 0n, lc, hAfter)

def count_zero_of_no_match(+xs: +List<Nat>, +tok: Nat, hno: @q:Nat -> {Nat.is_lt(q, Core.list_length(xs)) == True{} : Bool} -> {Core.name_at(xs, q) == tok : Nat} -> Empty) -> {Core.list_count(xs, tok) == 0n : Nat}:
  count_zero_no_match_go(xs, tok, hno, Nat.is_eq(Core.name_at(xs, 0n), tok), {==})

def lt_zero_succ(+q: Nat) -> {Nat.is_lt(0n, Nat.add(1n, q)) == True{} : Bool}:
  {==}

def dup_tail_no_match(+x: Nat, +rest: +List<Nat>, +tok: Nat, hdup: @i:Nat -> {Nat.is_lt(i, Core.list_length(x <> rest)) == True{} : Bool} -> {Core.name_at(x <> rest, i) == tok : Nat} -> @j:Nat -> {Nat.is_lt(i, j) == True{} : Bool} -> {Nat.is_lt(j, Core.list_length(x <> rest)) == True{} : Bool} -> {Core.name_at(x <> rest, j) == tok : Nat} -> Empty, xeq: {x == tok : Nat}, q: Nat, hltq: {Nat.is_lt(q, Core.list_length(rest)) == True{} : Bool}, heqrest: {Core.name_at(rest, q) == tok : Nat}) -> Empty:
  +q2 = q
  hdup(0n, lt_zero_list_cons(x, rest), xeq, Nat.add(1n, q2), lt_zero_succ(q2), lt_succ_len_cons(x, rest, q2, hltq), heqrest)

def dup_shift_i(+x: Nat, +rest: +List<Nat>, +tok: Nat, hdup: @i:Nat -> {Nat.is_lt(i, Core.list_length(x <> rest)) == True{} : Bool} -> {Core.name_at(x <> rest, i) == tok : Nat} -> @j:Nat -> {Nat.is_lt(i, j) == True{} : Bool} -> {Nat.is_lt(j, Core.list_length(x <> rest)) == True{} : Bool} -> {Core.name_at(x <> rest, j) == tok : Nat} -> Empty, i: Nat, hlti: {Nat.is_lt(i, Core.list_length(rest)) == True{} : Bool}, hi: {Core.name_at(rest, i) == tok : Nat}, j: Nat, hltij: {Nat.is_lt(i, j) == True{} : Bool}, hltj: {Nat.is_lt(j, Core.list_length(rest)) == True{} : Bool}, hj: {Core.name_at(rest, j) == tok : Nat}) -> Empty:
  +i2 = i
  +j2 = j
  hdup(Nat.add(1n, i2), lt_succ_len_cons(x, rest, i2, hlti), hi, Nat.add(1n, j2), hltij, lt_succ_len_cons(x, rest, j2, hltj), hj)

def list_count_lt_two_go(+xs: +List<Nat>, +tok: Nat, hdup: @i:Nat -> {Nat.is_lt(i, Core.list_length(xs)) == True{} : Bool} -> {Core.name_at(xs, i) == tok : Nat} -> @j:Nat -> {Nat.is_lt(i, j) == True{} : Bool} -> {Nat.is_lt(j, Core.list_length(xs)) == True{} : Bool} -> {Core.name_at(xs, j) == tok : Nat} -> Empty, +b: Bool, +hb: {b == Nat.is_eq(Core.name_at(xs, 0n), tok) : Bool}) -> {Nat.is_lt(Core.list_count(xs, tok), 2n) == True{} : Bool}:
  match xs b:
    case Nil{} _:
      {==}
    case (+x) <> (+rest) True{}:
      +htrueExpr = Equal.sym(Bool, True{}, Nat.is_eq(Core.name_at(x <> rest, 0n), tok), hb)
      +xeq = nat_eq_true_eq(x, tok, htrueExpr)
      hno = dup_tail_no_match(x, rest, tok, hdup, xeq)
      +hrest0 = count_zero_of_no_match(rest, tok, hno)
      +lc = list_count_cons(x, rest, tok)
      +refl = nat_eq_refl(x)
      +congEq = Equal.cong(Nat, Bool, y => Nat.is_eq(x, y), x, tok, xeq)
      +condTrue = Equal.trans(Bool, Nat.is_eq(x, tok), Nat.is_eq(x, x), True{}, Equal.sym(Bool, Nat.is_eq(x, x), Nat.is_eq(x, tok), congEq), refl)
      +ccond = Equal.cong(Bool, Nat, cond => Nat.add(Core.add_if(cond, 0n), Core.list_count(rest, tok)), Nat.is_eq(x, tok), True{}, condTrue)
      +crest = Equal.cong(Nat, Nat, n => Nat.add(Core.add_if(True{}, 0n), n), Core.list_count(rest, tok), 0n, hrest0)
      +t1 = Equal.trans(Nat, Core.list_count(x <> rest, tok), Nat.add(Core.add_if(Nat.is_eq(x, tok), 0n), Core.list_count(rest, tok)), Nat.add(Core.add_if(True{}, 0n), Core.list_count(rest, tok)), lc, ccond)
      +hcount1 = Equal.trans(Nat, Core.list_count(x <> rest, tok), Nat.add(Core.add_if(True{}, 0n), Core.list_count(rest, tok)), 1n, t1, crest)
      +hltEq = Equal.cong(Nat, Bool, n => Nat.is_lt(n, 2n), Core.list_count(x <> rest, tok), 1n, hcount1)
      Equal.trans(Bool, Nat.is_lt(Core.list_count(x <> rest, tok), 2n), Nat.is_lt(1n, 2n), True{}, hltEq, {==})
    case (+x) <> (+rest) False{}:
      +hfalseExpr = Equal.sym(Bool, False{}, Nat.is_eq(Core.name_at(x <> rest, 0n), tok), hb)
      hdupRest = dup_shift_i(x, rest, tok, hdup)
      +ih = list_count_lt_two_go(rest, tok, hdupRest, Nat.is_eq(Core.name_at(rest, 0n), tok), {==})
      +lc = list_count_cons(x, rest, tok)
      +cong = Equal.cong(Bool, Nat, cond => Nat.add(Core.add_if(cond, 0n), Core.list_count(rest, tok)), Nat.is_eq(x, tok), False{}, hfalseExpr)
      +hcountEq = Equal.trans(Nat, Core.list_count(x <> rest, tok), Nat.add(Core.add_if(Nat.is_eq(x, tok), 0n), Core.list_count(rest, tok)), Core.list_count(rest, tok), lc, Equal.trans(Nat, Nat.add(Core.add_if(Nat.is_eq(x, tok), 0n), Core.list_count(rest, tok)), Nat.add(Core.add_if(False{}, 0n), Core.list_count(rest, tok)), Core.list_count(rest, tok), cong, {==}))
      +hltEq = Equal.cong(Nat, Bool, n => Nat.is_lt(n, 2n), Core.list_count(x <> rest, tok), Core.list_count(rest, tok), hcountEq)
      Equal.trans(Bool, Nat.is_lt(Core.list_count(x <> rest, tok), 2n), Nat.is_lt(Core.list_count(rest, tok), 2n), True{}, hltEq, ih)

def list_count_lt_two_of_no_later_dup(+xs: +List<Nat>, +tok: Nat, hdup: @i:Nat -> {Nat.is_lt(i, Core.list_length(xs)) == True{} : Bool} -> {Core.name_at(xs, i) == tok : Nat} -> @j:Nat -> {Nat.is_lt(i, j) == True{} : Bool} -> {Nat.is_lt(j, Core.list_length(xs)) == True{} : Bool} -> {Core.name_at(xs, j) == tok : Nat} -> Empty) -> {Nat.is_lt(Core.list_count(xs, tok), 2n) == True{} : Bool}:
  list_count_lt_two_go(xs, tok, hdup, Nat.is_eq(Core.name_at(xs, 0n), tok), {==})

# ---------- At-most-once assignment ----------

def assign_names_length(+request: Core.AssignNamesRequest) -> {Core.list_length(Core.assign_names(request)) == Core.entry_count(request) : Nat}:
  match request:
    case Core.AssignNamesRequest{+entries, +globals, +default_token}:
      +u0 = Core.collect_exports_loop(entries, Nil{})
      assign_loop_len(entries, globals, default_token, u0, Nil{})

def bound_for_assign(+request: Core.AssignNamesRequest, +idx: Nat, +h: {Nat.is_lt(idx, Core.list_length(Core.assign_names(request))) == True{} : Bool}) -> {Nat.is_lt(idx, Core.entry_count(request)) == True{} : Bool}:
  +le = assign_names_length(request)
  +cong = Equal.cong(Nat, Bool, n => Nat.is_lt(idx, n), Core.list_length(Core.assign_names(request)), Core.entry_count(request), le)
  Equal.trans(Bool, Nat.is_lt(idx, Core.entry_count(request)), Nat.is_lt(idx, Core.list_length(Core.assign_names(request))), True{}, Equal.sym(Bool, Nat.is_lt(idx, Core.list_length(Core.assign_names(request))), Nat.is_lt(idx, Core.entry_count(request)), cong), h)

def assign_names_dup_no_match(+request: Core.AssignNamesRequest, +tok: Nat, +hready: {Core.names_ready(request) == True{} : Bool}, +hxu: {Core.exports_unique(request) == True{} : Bool}, i: Nat, hli: {Nat.is_lt(i, Core.list_length(Core.assign_names(request))) == True{} : Bool}, hiTok: {Core.name_at(Core.assign_names(request), i) == tok : Nat}, j: Nat, hij: {Nat.is_lt(i, j) == True{} : Bool}, hlj: {Nat.is_lt(j, Core.list_length(Core.assign_names(request))) == True{} : Bool}, hjTok: {Core.name_at(Core.assign_names(request), j) == tok : Nat}) -> Empty:
  +i2 = i
  +j2 = j
  +hiEntry = bound_for_assign(request, i2, hli)
  +hjEntry = bound_for_assign(request, j2, hlj)
  +hdist = chosen_pair_distinct(request, i2, j2, Core.ideal_is_free(request, i2), Core.ideal_is_free(request, j2), {==}, {==}, hready, hiEntry, hjEntry, hij, hxu)
  +heq = Equal.trans(Nat, Core.chosen_at(request, i2), tok, Core.chosen_at(request, j2), hiTok, Equal.sym(Nat, Core.chosen_at(request, j2), tok, hjTok))
  +cong = Equal.cong(Nat, Bool, y => Nat.is_eq(Core.chosen_at(request, i2), y), Core.chosen_at(request, i2), Core.chosen_at(request, j2), heq)
  +refl = nat_eq_refl(Core.chosen_at(request, i2))
  +trueProof = Equal.trans(Bool, Nat.is_eq(Core.chosen_at(request, i2), Core.chosen_at(request, j2)), Nat.is_eq(Core.chosen_at(request, i2), Core.chosen_at(request, i2)), True{}, Equal.sym(Bool, Nat.is_eq(Core.chosen_at(request, i2), Core.chosen_at(request, i2)), Nat.is_eq(Core.chosen_at(request, i2), Core.chosen_at(request, j2)), cong), refl)
  falseEqTrueElim(Nat.is_eq(Core.chosen_at(request, i2), Core.chosen_at(request, j2)), hdist, trueProof)
