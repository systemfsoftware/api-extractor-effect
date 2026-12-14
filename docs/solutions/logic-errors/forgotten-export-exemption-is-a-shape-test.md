---
title: Upstream reports Effect's helper classes and computed-key TypeIds as forgotten exports; the exemption has to test the shape, not the name
date: 2026-11-28
category: logic-errors
module: api-extractor analysis messages (ae-forgotten-export) and declaration emit
problem_type: logic_error
component: analysis
symptoms:
  - "One measured Effect package drew 144 ae-forgotten-export messages"
  - "A package that exports a class extending a package-private `<Name>_base` helper is reported even though the helper is emitted next to it"
  - "A `const TypeId = '<literal>' as const` used as a computed key in an exported interface is reported, while a `unique symbol` constant is not"
root_cause: tool_behavior
resolution_type: design_change
severity: high
applies_when:
  - Deciding whether a declaration reference is a forgotten export
  - A class factory emits `declare const Foo_base` only to carry the constructor shape
  - A computed property key resolves to a string-literal constant instead of a `unique symbol`
retire_when: The upstream project adopts the same shape test and this repository's exemption becomes pure parity with it.
tags: [ae-forgotten-export, effect-classes, computed-keys, unique-symbol, declaration-emit]
---

# The forgotten-export exemption is a shape test

## Problem

`ae-forgotten-export` fires when an exported declaration references a name the entry point does not
export. Upstream API Extractor exempts only `unique symbol` constants, and its reference resolution
does not look at where the referenced declaration came from. Effect's class factories therefore draw
the message twice over.

The first shape is the helper class. `Effect.Service`-style factories and `Context.Tag` declarations
emit `declare const Foo_base: ...` solely to give `Foo` a constructor type; the helper is not meant
to be exported. Upstream reports `Foo_base` even though it sits in the same declaration file.

The second shape is the computed key. Effect 4 declares `export const TypeId = '@scope/package/Foo'`
and uses it as a computed property key in an exported interface. Upstream treats only `unique symbol`
constants as exempt, so a string-literal constant used the same way reports.

## What we measured and what changed

- Name-based exemptions do not work. A helper is not always called `_base`, and a `TypeId` constant
  is not the only computed key a package declares; matching names would silently exempt real
  forgotten exports. The exemption must inspect the resolved declaration.
- The implementation resolves the reference to its declaration and exempts two shapes: a
  heritage-only constructable base class that the exported class extends (`extends`/`implements`
  carries its meaning), and a computed key whose initializer is a unique symbol or a literal
  constant. The same helper used as a parameter type stays reported, which is the boundary test.
- The computed-key repro that motivated the plan's stop condition found no consumer failure from the
  package's own declaration emit. Bundle probes on `rolldown-plugin-dts` 0.30.2 kept every meaning of
  merged members under `export * as Ns`; the TS2709 that appeared came from a consumer line
  `export type X = Ns`, which fails against unbundled declarations too. The memberless
  `export * as Ns` case (TS2304) belongs to the bundler fork, not to this repository.

## Verification

A property test generates a class with a private helper, an exported class extending it, a
`TypeId` constant used as a computed key, and a same-named helper used as a parameter type, then
asserts the message set equals the generator's recorded expectation. Shape-based exemptions are
refuted by the parameter-type case, which must still report.
