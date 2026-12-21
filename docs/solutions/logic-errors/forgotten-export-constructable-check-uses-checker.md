---
title: Constructability for the forgotten-export exemption is a checker question
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: analysis
symptoms:
  - "A private Foo_base declared as Schema.Class<...> still draws ae-forgotten-export"
  - "A class helper reached through a type alias or a generic class reference is misclassified"
  - "The exemption changes when an otherwise identical type is written with a different type-node shape"
root_cause: logic_error
resolution_type: code_fix
severity: high
applies_when:
  - Deciding whether a non-exported declaration is constructable for heritage use
  - Checking a computed-key declaration for unique-symbol or single-literal type
tags: [ae-forgotten-export, effect-classes, typescript-checker, heritage, computed-keys]
---

# Constructability for the forgotten-export exemption is a checker question

The wrong assumption: inspecting a declaration's type node is enough to tell
whether it carries a constructor signature. A generic class factory such as
`Schema.Class<...>`, an alias to a constructor type, or an imported class type
does not look like a local `class` declaration, and the same declaration can
change shape without changing what the TypeScript checker resolves it to. The
exemption must ask the checker for construct signatures, not match syntax or
identifier spelling.

The same mistake can affect computed keys: a `unique symbol` or single-literal
type is a property of the resolved type, not of the text used in the computed
key. A declaration used in any non-exempt position must still report, and an
unresolvable declaration must not be exempted by default.

How to spot it: write a private helper reached only by `extends` as an imported
or generic class type and compare it with the same helper written as a local
class; write a type alias to a constructor type; check both a string-literal
constant and a non-literal constant used as a computed key. If the answer
depends on how the type is spelled or on a `_base`-style name, the classifier
is syntactic.

What catches it: a case that resolves constructability through the program
checker, plus its negative counterpart where the same helper is also a
parameter type or the key constant is not a literal. Running the same cases
through both declaration routes catches a classifier that only exists on one
route.
