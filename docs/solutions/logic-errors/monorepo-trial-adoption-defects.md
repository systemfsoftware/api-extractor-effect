---
title: Monorepo adoption assumptions corrected by the API Extractor trial
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: extraction
symptoms:
  - "A package with export * as Ns draws ae-forgotten-export or ae-incompatible-release-tags inside the namespace while upstream reports none"
  - "Rollups for packages with runtime dependencies bundle those dependencies instead of importing them"
  - "A configured TypeScript source entry draws ae-wrong-input-file-type"
  - "Report-routed messages fail a non-local run, and external references lose their import lines"
root_cause: logic_error
resolution_type: code_fix
severity: high
applies_when:
  - Adopting @systemfsoftware/api-extractor on packages with namespace re-exports, runtime dependencies, or TypeScript source entries
tags: [namespace, rollup, messages, report, schema-version]
---

# Monorepo adoption assumptions corrected by the trial

## Namespace re-exports are opaque to entry analysis

The wrong assumption: every name reachable through `export * as Ns from a module` is an ordinary entry export. In `@systemfsoftware/api-extractor`, `FrontEnd.resolveMessagesWith` flattened namespace members into exported items, so types inside the namespace drew `ae-forgotten-export` and `ae-incompatible-release-tags` that upstream never reports.

How to spot it: extra messages on types that are only reachable through the namespace, while the same package is clean under upstream; a nested namespace body in the report instead of `export namespace Ns { export { ... }; }`.

What catches it: a differential fixture whose namespace module exports a public type referencing private and internal declarations, asserting upstream message ids and the alias-list report text. `FrontEnd.buildModel` marks namespace items with `namespaceImport`, and `FrontEnd.formatApiReport` renders the alias list with visible members only.

## Source and declaration entries are both valid inputs

The wrong assumption: configured `mainEntryPointFilePath` must end in a declaration suffix. `FrontEnd.resolveMessagesWith` now accepts TypeScript source suffixes alongside declaration suffixes in its configured-input check, because the front end emits declarations in process.

What catches it: an analysis scenario with a configured `.ts` entry asserting no `ae-wrong-input-file-type`.

## Rollup imports stay imports unless bundled

The wrong assumption: the rollup adapter may resolve every bare import. `Extractor`'s rolldown adapter left `external` unset, so dependencies were inlined. Bare specifiers are now external unless their package is in `bundledPackages`.

What catches it: a consumer compile that re-exports the rollup and checks dependencies remain external.

## External references and re-exports belong in the model and report

The wrong assumption: external re-exports are unsupported and report imports can be derived from printed items alone. `FrontEnd.buildModel` now records `EntryPoint.reExports`, and `FrontEnd.formatApiReport` collects external imports from visible items, forgotten locals when included, and re-exports, with deterministic sorting and visibility filters.

What catches it: a model-and-report scenario with `export { it } from '@pkg/vitest'` and `export * as Ns`, asserting the import clauses, re-export line and namespace alias list.

## Automatic types and report-routed messages

`FrontEnd.buildModel`'s compiler-backed path now loads directory entries from effective type roots into automatic `types` (sorted, files excluded), while `FrontEnd.formatApiReport` and `FrontEnd.resolveMessages` exclude messages routed to the API report from console failure counts and drop `logLevel: 'none'` warnings from the report.

What catches it: a consumer with `types` omitted in a `typeRoots` directory containing a regular file, and a run where `addToApiReportFile` is set on an error-level message.

## Model wire version

Adding namespace-import and external-re-export fields changed the model schema, so `ApiModel` enforces `API_MODEL_SCHEMA_VERSION` 5 and refuses older wire versions; existing test fixtures use older values only to exercise the formatter and are not decoded as current models.
