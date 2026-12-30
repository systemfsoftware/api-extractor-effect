# Laws and proofs for the listing step: every reachable declaration is printed, and none is printed twice.

import Base
import ./listing.bend as Listing

def disc(b: Bool) -> Type:
  match b:
    case False{}:
      Unit
    case True{}:
      Empty

def no0(e: {False{} == True{} : Bool}) -> Empty:
  %e : disc(_)
  Unit{}

def no(-A: Type, e: {False{} == True{} : Bool}) -> A:
  Empty.absurd(A, no0(e))

def no_tf(-A: Type, e: {True{} == False{} : Bool}) -> A:
  no(A, Equal.sym(Bool, True{}, False{}, e))

def same_refl(+a: Nat) -> {Listing.same(a, a) == True{} : Bool}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      same_refl(p)

def same_sound(+a: Nat, +b: Nat, e: {Listing.same(a, b) == True{} : Bool}) -> {a == b : Nat}:
  match a:
    case 0n:
      match b:
        case 0n:
          {==}
        case 1n+q:
          no({0n == 1n+q : Nat}, e)
    case 1n+p:
      match b:
        case 0n:
          no({1n+p == 0n : Nat}, e)
        case 1n+q:
          %same_sound(p, q, e) : {1n+p == 1n+_ : Nat}
          {==}

def has_cong(+a: Nat, +b: Nat, e: {a == b : Nat}, +xs: +List<Nat>) -> {Listing.has(a, xs) == Listing.has(b, xs) : Bool}:
  %e : {Listing.has(a, xs) == Listing.has(_, xs) : Bool}
  {==}

def not_false_true(+b: Bool, e: {Bool.not(b) == False{} : Bool}) -> {b == True{} : Bool}:
  match b:
    case False{}:
      no_tf({False{} == True{} : Bool}, e)
    case True{}:
      {==}

def mem_false_same(+x: Nat, +h: Nat, +t: +List<Nat>, b: Bool, sb: {Listing.same(x, h) == b : Bool}, hth: {Listing.has(h, t) == True{} : Bool}) -> {Listing.has(x, t) == Bool.or(b, Listing.has(x, t)) : Bool}:
  match b:
    case False{}:
      {==}
    case True{}:
      Equal.trans(Bool, Listing.has(x, t), Listing.has(h, t), True{}, has_cong(x, h, same_sound(x, h, sb), t), hth)

def mem_step(+x: Nat, +h: Nat, +t: +List<Nat>, b: Bool, hb: {Bool.not(Listing.has(h, Listing.listed(t))) == b : Bool}, ih: {Listing.has(x, Listing.listed(t)) == Listing.has(x, t) : Bool}, ihh: {Listing.has(h, Listing.listed(t)) == Listing.has(h, t) : Bool}) -> {Listing.has(x, Listing.keep(b, h, Listing.listed(t))) == Listing.has(x, Con{h, t}) : Bool}:
  match b:
    case True{}:
      %Equal.sym(Bool, Listing.has(x, Listing.listed(t)), Listing.has(x, t), ih) : {Bool.or(Listing.same(x, h), _) == Bool.or(Listing.same(x, h), Listing.has(x, t)) : Bool}
      {==}
    case False{}:
      %Equal.sym(Bool, Listing.has(x, Listing.listed(t)), Listing.has(x, t), ih) : {_ == Bool.or(Listing.same(x, h), Listing.has(x, t)) : Bool}
      mem_false_same(x, h, t, Listing.same(x, h), {==}, Equal.trans(Bool, Listing.has(h, t), Listing.has(h, Listing.listed(t)), True{}, Equal.sym(Bool, Listing.has(h, Listing.listed(t)), Listing.has(h, t), ihh), not_false_true(Listing.has(h, Listing.listed(t)), hb)))

law listed_keeps_membership:
  for +xs: +List<Nat>
  for +x: Nat
  {Listing.has(x, Listing.listed(xs)) == Listing.has(x, xs) : Bool}

def listed_keeps_membership(xs, x):
  match xs:
    case Nil{}:
      {==}
    case Con{+h, +t}:
      mem_step(x, h, t, Bool.not(Listing.has(h, Listing.listed(t))), {==}, listed_keeps_membership(t, x), listed_keeps_membership(t, h))

def no_duplicates(+xs: +List<Nat>) -> Bool:
  match xs:
    case Nil{}:
      True{}
    case Con{+h, +t}:
      Bool.and(Bool.not(Listing.has(h, t)), no_duplicates(t))

def nodup_step(+h: Nat, +rest: +List<Nat>, b: Bool, hb: {Bool.not(Listing.has(h, rest)) == b : Bool}, ih: {no_duplicates(rest) == True{} : Bool}) -> {no_duplicates(Listing.keep(b, h, rest)) == True{} : Bool}:
  match b:
    case True{}:
      %Equal.sym(Bool, Bool.not(Listing.has(h, rest)), True{}, hb) : {Bool.and(_, no_duplicates(rest)) == True{} : Bool}
      ih
    case False{}:
      ih

law listed_has_no_duplicates:
  for +xs: +List<Nat>
  {no_duplicates(Listing.listed(xs)) == True{} : Bool}

def listed_has_no_duplicates(xs):
  match xs:
    case Nil{}:
      {==}
    case Con{+h, +t}:
      nodup_step(h, Listing.listed(t), Bool.not(Listing.has(h, Listing.listed(t))), {==}, listed_has_no_duplicates(t))
