---
title: A synthetic heritage base is decided by its type and extends edge, never by a `<Class>_base` name
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: build-model and missing-exports
symptoms:
  - "The API report prints `class Foo extends Foo_base` but never declares `Foo_base`"
  - "A hand-written const named `<Class>_base` is treated as a compiler-generated heritage base"
  - "The report reachability and the missing-export check disagree about which heritage bases are exempt"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [heritage, report, missing-exports, typescript-checker]
---

# A synthetic heritage base is decided by its type and extends edge, never by a `<Class>_base` name

## The wrong assumption

A local const whose name is `<Class>_base` and that a class extends is assumed to be a
compiler-generated heritage base. The name is not evidence: any hand-written const can carry
that suffix, and a const with that name may have no construct signature or may be mentioned
without being the class's `extends` operand. The compiler-generated base is identified by two
facts instead: the TypeScript checker resolves the const's type as constructable, and the
reference is the class's `extends` expression edge.

## How to spot it

- A class report prints `class Foo extends Foo_base` while the declaration rollup declares
  `Foo_base`; the report's reachability did not follow the heritage edge.
- A `${Class}_base` const is exempted when its checker type has no construct signatures, or
  when it is only mentioned by a member and the class does not extend it.
- The report reachability and the missing-export check each test the base's name separately,
  or one checks only the name while the other checks only the declaration kind.

## What would have caught it

- Use one shared predicate for report reachability and the missing-export check: the target
  must be a local `const` variable, the reference must be a heritage edge of a class's
  `extends` clause, and the checker must report construct signatures on the target's type.
- Prove the positive and both negatives together: a generated base is printed in full and
  unexported; a non-constructable const named `<Class>_base` used as the `extends` expression
  is still reported as a missing export; a constructable const with that name that the class
  does not extend is still reported.
- Keep the decision in one place so the report and the missing-export check cannot drift.
