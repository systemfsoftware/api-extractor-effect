---
title: Monorepo adoption assumptions corrected by the API Extractor trial
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: extraction
symptoms:
  - "Rollups for packages with runtime dependencies bundle those dependencies instead of importing them"
  - "External references lose their import lines and external re-exports are refused"
  - "Report-routed messages fail a non-local run"
root_cause: logic_error
resolution_type: code_fix
severity: high
applies_when:
  - Adopting @systemfsoftware/api-extractor on packages with runtime dependencies or external re-exports
tags: [rollup, messages, report, external-imports]
---

# Monorepo adoption assumptions corrected by the trial

## Rollup imports stay imports unless bundled

The wrong assumption: the rollup adapter may resolve every bare import. In `@systemfsoftware/api-extractor`, the rolldown adapter behind `Extractor` left `external` unset, so dependencies were inlined.

How to spot it: a package with runtime dependencies gets their declarations copied into its rollup; a consumer re-exporting the rollup pulls in the dependency's types.

What catches it: a consumer compile that re-exports the rollup and checks dependency imports remain external. Bare specifiers stay external unless their package is in `bundledPackages`.

## External references and re-exports belong in the model and report

The wrong assumption: external re-exports are unsupported and report imports can be derived from printed items alone. `FrontEnd.buildModel` now records `EntryPoint.reExports`, and `FrontEnd.formatApiReport` collects external imports from visible items, forgotten locals when included, and re-exports, with deterministic sorting and visibility filters.

What catches it: a model-and-report scenario with an external re-export and `export * as Ns`, asserting the import clauses, re-export line and namespace alias list.

## Report-routed messages and automatic types

`FrontEnd.resolveMessages` now excludes messages routed to the API report from console failure counts, and `FrontEnd.formatApiReport` drops `logLevel: 'none'` warnings from report output. `FrontEnd.buildModel`'s compiler-backed path loads directory entries from effective type roots into automatic `types`, sorted, ignoring regular files and hidden entries.

What catches it: a run with `addToApiReportFile` on an error-level message, and a consumer whose `typeRoots` directory contains a regular file.

## Model wire version

Adding namespace-import and external-re-export fields changed the model schema, so `ApiModel` enforces `API_MODEL_SCHEMA_VERSION` 5 and refuses older wire versions.
