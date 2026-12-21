---
title: Analysing a TypeScript source entry per file must still treat namespace re-exports as opaque namespaces
date: 2026-12-21
category: logic-errors
module: front-end analysis and API report
problem_type: logic_error
component: extraction
symptoms:
  - "A package with export * as Ns from a module draws ae-forgotten-export or ae-incompatible-release-tags for types inside the namespace even though upstream reported none"
  - "A namespace re-export renders as a nested export namespace body instead of an alias list"
  - "A configured TypeScript source entry draws ae-wrong-input-file-type"
root_cause: logic_error
resolution_type: code_fix
severity: high
applies_when:
  - Analysing a TypeScript source entry whose modules re-export each other under a namespace
  - Comparing message ids or report text against upstream on packages that use namespace re-exports
tags: [namespace, analysis-messages, api-report, source-entry]
---

# Per-file analysis of a namespace re-export

## The wrong assumption

The front-end accepts a TypeScript source entry and builds the model from per-file declarations. It is tempting to treat every name reachable through `export * as Ns from a module` as an ordinary entry export: add the module's exported items to the entry point, run `ae-forgotten-export` and `ae-incompatible-release-tags` over those items, and render them as a nested namespace body.

Upstream API Extractor does not do that for the declaration shape packages actually publish. Its collector keeps `Ns` as one namespace-import item, exposes the module's local exports as an alias list, and never walks those members as independently exported declarations. Building the report and message surface per file therefore changed both message sets and report text on packages that compiled cleanly with upstream.

## How to spot it

- A package whose source contains `export * as Ns from a module` reports forgotten or incompatible tags on types that are only reachable through `Ns`, while the same package is clean under upstream.
- The report contains a nested `export namespace Ns { ... }` body instead of the alias list `export namespace Ns { export { ... }; }`.
- A configured `.ts` `mainEntryPointFilePath` is reported as `ae-wrong-input-file-type` even though the front end emitted its declarations in-process.

## The fix and its boundary

Keep namespace re-exports opaque to `resolveMessagesWith`: do not flatten `symbolItems` for a namespace symbol into exported items. Mark the model item as a namespace import and render it as the upstream alias list in `formatApiReport`. Accept TypeScript source suffixes in the configured-input check while keeping declaration-file validation for direct declaration analysis.

This is one rule: namespace re-exports are not individually exported declarations in the entry-point analysis, whether the input is a `.d.ts` or a `.ts` source file.

## What would have caught it

A differential fixture whose entry is `export * as Ns from a module`, whose module exports a public type referencing a private declaration and an `@internal` declaration, asserting the upstream message ids (none for the namespace members) and the alias-list report text. The same fixture with `mainEntryPointFilePath` naming the TypeScript source also guards the input-suffix path.
