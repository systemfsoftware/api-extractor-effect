# The listing step: turn the ranks of reachable declarations into the printed list, losing none and printing none twice.
# The TS model ranks entities by their report sort key before calling this; the result is ordered the same way.

import Base

def same(+a: Nat, +b: Nat) -> Bool:
  match a:
    case 0n:
      match b:
        case 0n:
          True{}
        case 1n+q:
          False{}
    case 1n+p:
      match b:
        case 0n:
          False{}
        case 1n+q:
          same(p, q)

def has(+x: Nat, +xs: +List<Nat>) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case Con{+h, +t}:
      Bool.or(same(x, h), has(x, t))

def keep(+b: Bool, +h: Nat, +rest: +List<Nat>) -> +List<Nat>:
  match b:
    case True{}:
      Con{h, rest}
    case False{}:
      rest

def listed(+xs: +List<Nat>) -> +List<Nat>:
  match xs:
    case Nil{}:
      Nil{}
    case Con{+h, +t}:
      +rest = listed(t)
      keep(Bool.not(has(h, rest)), h, rest)
