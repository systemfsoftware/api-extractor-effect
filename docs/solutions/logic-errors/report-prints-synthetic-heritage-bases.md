---
title: The report prints a synthetic heritage base referenced by any printed class
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: build-model
symptoms:
  - "The API report prints `class Foo extends Foo_base` but never declares `Foo_base`"
  - "The declaration rollup writes `Foo_base` in full while the API report omits it"
  - "An anonymous default class extends `default_base` and the report leaves the name unresolved"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [reachability, report, rollup, heritage, synthetic-base]
---

# The report prints a synthetic heritage base referenced by any printed class

## The wrong assumption

The report's printed set is the set of printed entities the model reaches by walking namespaces
and their member references. A compiler-generated base such as `Schema` leaves in a class
heritage clause (`const Foo_base: ...; export class Foo extends Foo_base {}`) is referenced
only through that class's heritage edge, and only the compiler can name it: no package can
export `Foo_base` as its own declaration. The reachability walk expanded a namespace's
references but never an ordinary declaration's references, so the base stayed outside the
printed set. The declaration rollup still wrote it because the rollup follows references
differently. The report then printed `class Foo extends Foo_base` with no declaration for
`Foo_base`, so the report was not a self-contained TypeScript file.

## How to spot it

- A package declares a class extending a `Schema` class (or any `Context.ServiceClass`) and
  the report shows the class without the `X_base` const the source compiler emitted.
- The report's `X_base` name is undefined when the report text is compiled, while the
  declaration rollup compiles and declares it.
- An anonymous default export class (`export default class extends default_base {}`) shows the
  same gap as a named class.
- The report matches Microsoft's output only because Microsoft either warned about the
  forgotten export or printed the base while the model's reachability did not include it.
- The synthetic base is reached only through the heritage reference, not through a namespace
  member's signature, so the missing-export check's heritage exemption passes while the report
  still omits it.

## Architectural invariants

- **A synthetic heritage base is part of the printed API whenever its class is printed.** The
  base is a declaration the class signature depends on, and no source file can export it, so
  both the report and the rollup must write its declaration in full and unexported. The report
  cannot print a class whose base name it does not declare.
- **The reachability walk records heritage-base edges explicitly.** For every reached
  declaration, follow only the heritage edge of a class to a target that is a local `const`
  variable named `${classLocalName}_base`. Follow every other reference edge through the
  existing namespace/member and missing-export rules; do not widen reachability to every
  reference, which pulls unexported module objects and their namespaces into the report.
- **The rule is a shape test, not a suffix test.** The target must be a local declaration, a
  `const` variable, and its name must be the declaring class's local name plus `_base`; a
  hand-written class, an interface, or a suffix match on an unrelated name is not exempt.
- **The exemption is one edge.** A heritage base used by a heritage clause is printed
  unexported; a non-heritage use of the same name is still judged by the missing-export rule.
- **Report and rollup agree on what is printed.** Every declaration the report needs to keep a
  printed class self-contained is in the report's printed set, not only in the rollup writer's
  output.

## What would have caught it

- A named class with a compiler-generated `Schema` base, asserting the report contains both
  the class and the unexported `const X_base` declaration, and the rollup declares it too.
- An anonymous default class whose generated base is `default_base`, asserting the report
  declares `default_base` beside the renamed default class.
- A class whose base is referenced only by the heritage clause and whose rollup already
  contains the base: a report-vs-rollup consistency check that compiles both outputs with
  `skipLibCheck: false` catches the missing declaration.
- A negative case for each non-exempt shape: a hand-written non-`const` `X_base`, an interface
  `X_base` used in a member position, and a `X_base` const used outside `extends`; each still
  reports a missing export.
