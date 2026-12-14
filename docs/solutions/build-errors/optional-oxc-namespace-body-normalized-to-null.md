---
title: Normalize an optional OXC namespace body to the model's null sentinel
date: 2026-12-14
category: build-errors
module: api-extractor front-end model builder
problem_type: build_error
component: front_end
severity: high
symptoms:
  - "An oxc-parser minor bump turns the pull request's typecheck red"
  - "TS2345: Argument of type '(TSModuleBlock | undefined)[]' is not assignable to parameter of type 'readonly (TSModuleBlock | null)[]'"
  - "Only one call site breaks; the model schema is unchanged"
root_cause: wrong_api
resolution_type: code_fix
framework_version: "oxc-parser 0.161.0"
tags: [oxc-parser, ast, optionality, typecheck, dependency-update, namespace]
---

# Normalize an optional OXC namespace body to the model's null sentinel

## Problem

The front-end reads oxc's AST and builds the versioned API model. In `oxc-parser` 0.161.0 the parser made `TSModuleDeclaration.body` optional, so a namespace declaration's body is `TSModuleBlock | undefined`. The model builder's namespace context types the same absence as `TSModuleBlock | null`, and `namespaceItemOf` passed the parser's array straight into `namespaceBodyItems`. The typecheck failed with two array types that differ only in `undefined` versus `null`.

The parser's AST types are a public surface. A minor bump can widen them even when no parser behavior the package relies on changed.

## Symptoms

- TS2345 on the argument built by `namespaceItemOf`: `(TSModuleBlock | undefined)[]` is not assignable to `readonly (TSModuleBlock | null)[]`.
- The failure appears in the profile that imports the package source; the package's own model schema is untouched.
- The import block is the tell: `TSModuleBlock` and `TSModuleDeclaration` come from `oxc-parser`, not from `typescript`. A reader who assumes TypeScript widened the type looks in the wrong dependency.

## What Didn't Work

- Treating a Dependabot dependency-group bump as mechanically mergeable. The group carried a parser minor bump whose type change required a source adaptation.
- Widening `namespaceBodyItems` to accept `undefined`. That would push parser optionality into the model layer and force every other body producer to re-handle an absence the internal sentinel already represents.

## Solution

Normalize at the boundary where the AST enters the model builder:

```ts
// before
present.map((node) => node.body)

// after
present.map((node) => node.body ?? null)
```

`namespaceItemOf` then passes an array the namespace context already understands. `namespaceSpacesOf` and `bodyDeclarations` keep reading the same `null` sentinel for an absent block.

## Why This Works

- OXC spells "a namespace declaration with no block" as an absent body; the model builder spells the same state as `null` in `namespaceBodyItems` and `bodyDeclarations`.
- The two spellings are the same state at different layers. Translating once, at the parser-to-model edge, keeps one representation inside the front-end and leaves the model schema independent of the parser's optionality choices.
- `undefined` and `null` are indistinguishable to every downstream consumer that tests for absence, so the normalization changes no behavior.

## Prevention

- Read the type error's import to identify which dependency widened the type before assuming TypeScript is responsible. Here the node types are oxc's.
- When a dependency makes an AST child optional, normalize to the receiving layer's existing sentinel at the call site. Do not widen an internal type to absorb a parser's type change.
- The affected typecheck is the check: CI already runs it on the pull request, and it failed loudly. The gap was assuming a dependency-group bump needed no source change; run the affected typecheck before calling the bump mergeable, and expect a one-line adaptation when a parser minor ships.
