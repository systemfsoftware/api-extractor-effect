---
title: oxc-transform 0.160 refuses Effect service classes under isolated declarations, so Effect packages route to the compiler
date: 2026-11-28
category: build-errors
module: api-extractor front-ends (IsolatedEmitter adapter)
problem_type: tooling_decision
component: front_end
symptoms:
  - "The isolated emitter refuses this repository's own package with TS9021 after the oxc-transform bump"
  - "Packages that declare Effect services analyse through the compiler fallback even though their sources are annotated"
root_cause: dependency_behavior_change
resolution_type: routing_fix
severity: medium
applies_when:
  - Bumping oxc-transform or oxc-parser
  - Deciding which modules the isolated fast path can be expected to accept
  - Adding an exported constant or a class-based service to this package
retire_when: "Effect's service declaration stops being a call expression in the class heritage clause, or oxc-transform stops enforcing the isolated-declarations heritage rule."
tags: [isolated-declarations, oxc-transform, effect, context-service, routing, ts9021, ts9010]
---

# oxc-transform 0.160 refuses Effect service classes under isolated declarations

## Problem

`IsolatedEmitter` (oxc-transform's `isolatedDeclarationSync`) is the fast path: it emits
declarations without a type checker. From oxc-transform 0.160 it enforces the real
`--isolatedDeclarations` rules instead of tolerating what 0.150 accepted. Two constructs
this repository uses are refused:

- **TS9021, "Extends clause can't contain an expression."** Effect declares a service as
  `class Foo extends Context.Service<Foo, Shape>()("key") {}`. The heritage clause is a call
  expression, which isolated declarations cannot resolve without a checker.
- **TS9010, "Variable must have an explicit type annotation."** A minted kind's identity,
  `Symbol.for("~org/package/Kind")`, needs the `unique symbol` annotation to be emitted
  without inference.

The result is not a wrong model: routing catches `NotIsolated` and the compiler fallback
produces the same declarations. The defect is that the routing test asserted the fast path
for this repository's package, and every Effect package in the family now pays the fallback
the fast path was built to avoid.

## Failure mechanism

1. The route is decided by `isolatedDeclarationSync`'s diagnostics, not by the compiler:
   $\text{route} = \text{FastPath} \iff \text{diagnostics}(\text{isolatedDeclarationSync}(\text{entry})) = \varnothing$.
2. Every module whose exports include an Effect service class contributes TS9021 for each
   class; any one module in the entry's closure is enough.
3. Once the set of refused constructs is non-empty, the fallback's cost is the program open,
   not the absence of a model: the fallback is exact.

## Architectural invariants

- **The fast path is an optimisation for plain packages, never a contract.** No test may
  assert `FastPath` for a module set that declares Effect services; assert the model and let
  the route be either value, or assert `Fallback` where the construct is named.
- **Exported identity constants carry their annotation.** An exported `Symbol.for(...)`
  constant that brands a kind must be declared `unique symbol`; inference is not available
  to an isolated emitter.
- **A dependency bump that changes a route is a behaviour change.** Record it where the
  route is asserted, so the next bump does not silently reclassify a corpus.

## Verification

The routing feature asserts that this repository's package takes the compiler fallback and
still yields the expected model, and the parity feature compares both routes on fixture
packages whose sources contain no service classes. A package that stops taking the fast path
for a new reason shows up as a changed route, not as a changed model.
