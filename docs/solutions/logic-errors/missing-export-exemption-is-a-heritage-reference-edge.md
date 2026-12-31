---
title: A missing-export exemption belongs to one reference edge, not a name
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor-next"
problem_type: logic_error
component: missing-exports
symptoms:
  - "A hand-written class named Foo_base passes when class Foo extends it"
  - "An unexported interface or const named Foo_base passes when only a member mentions it"
  - "A const Foo_base used in a class extends clause also passes every other mention"
  - "A heritage-constrained exemption can still report Foo_base through its own declaration name"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [missing-exports, heritage, class-extends, facts]
---

# A missing-export exemption belongs to one reference edge, not a name

## The wrong assumption

An unexported `X_base` helper is exempt whenever any class declaration mentions it. That tests the target's name, not the reference that reaches it: a hand-written class, an interface used only by a member, or a const used outside `extends` all pass. Exempting the entity also hides every other use of that same entity. Exempting only the heritage reference exposes the declaration's own name unless self-references are ignored.

## How to spot it

- An unexported declaration named `Foo_base` passes with a non-const declaration, a non-heritage mention, or both a heritage and another use.
- A class extending a const `Foo_base` reports `Foo_base` in its own declaration when only the heritage edge is exempt.
- The check looks up a name or declaration kind from source text instead of a per-reference fact.

## What would have caught it

- Record on each reference fact whether it is the `extends` expression reference of a class declaration, and record on each declaration fact whether a variable declaration is `const`.
- Exempt only that reference edge when the target is a local `const` variable whose type the checker reports as constructable; judge every other mention of the same entity normally.
- Skip an entity's own declaration name while walking its content, so a heritage-only helper does not report itself.
- Test these cases together: hand-written class base, member-only interface and const bases, a base used in both `extends` and an interface member, a heritage-only const, a heritage-only const whose type mentions an unexported declaration, and two files exporting the same type name.
