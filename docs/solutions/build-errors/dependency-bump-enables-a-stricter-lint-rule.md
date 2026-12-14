---
title: Fix the code a bumped lint toolchain newly flags instead of suppressing the rule
date: 2026-12-14
category: build-errors
module: api-extractor e2e lint and the Effect toolchain
problem_type: tooling_decision
component: tooling
severity: medium
applies_when:
  - Updating a lint toolchain or the Effect catalog
  - A lint failure appears on code the pull request did not touch
tags: [effect-tsgo, oxlint, lint-rules, dependency-update, pipeable]
---

# Fix the code a bumped lint toolchain newly flags instead of suppressing the rule

## Context

The `effect-minor-patch` group moves `@effect/tsgo` from 0.73.4 to 0.75.0. `effect-tsgo oxlint` loads that toolchain, so the bump changes the **effective rule set** as well as the versions. The new set enables `effecttsgo(missed-pipeable-opportunity)`, which flags an existing composition in the e2e front-ends integration test: the `refusalFrom` helper wrote `Effect.map(Effect.flip(FrontEnd.analyse(source)), refusalOf)`. The pull request changed only dependency manifests, yet lint failed on code it did not touch.

## Guidance

Fix the flagged expression in the same pull request and keep the new rule. The two forms are equivalent, so the change is behavior-preserving:

```ts
// before
const refusalFrom = (source: FrontEnd.PackageSource) =>
  Effect.map(Effect.flip(FrontEnd.analyse(source)), refusalOf)

// after
const refusalFrom = (source: FrontEnd.PackageSource) =>
  FrontEnd.analyse(source).pipe(Effect.flip, Effect.map(refusalOf))
```

Never set the rule off, add an ignore pattern, or add a disable comment. The family lint preset is never overridden locally, and a rule that flags correct code is reported upstream as a preset defect rather than silenced here. When a bump is suspected of being unsafe, read the new findings on untouched code as evidence that the toolchain widened, not as evidence that the diff regressed.

When the new rules flag many untouched sites — the same group bump produced 99 findings across the package — the rule migration is out of scope for the dependency bump. Hold the toolchain packages at the versions `main` runs, keep the runtime dependency bumps, and let the toolchain upgrade and its migration ship as one separate change. Holding at a version `main` already runs disables no rule and keeps the repository on a tested toolchain; it only keeps a large unrelated refactor out of a version bump.

## Why This Matters

The lint result is a function of the toolchain, not of the diff:

`effective rules = preset(dependency versions)`

A bump can therefore turn a green branch red without changing a line of product code, and the failure names a file the author never opened. Suppressing the rule would hide exactly the coverage the bump added and break the preset law; leaving it red blocks the merge queue. Fixing the call site keeps the coverage, lands the bump, and records that a dependency bump is not mechanically mergeable.

## When to Apply

- Any lint-toolchain or catalog bump, including a Dependabot group that carries `@effect/tsgo`, `oxlint`, or `oxlint-tsgolint`.
- Any lint failure whose reported location is outside the pull request's diff.

## Examples

A group bump whose manifest diff touches only `pnpm-workspace.yaml`, the lockfile, and a package version, while lint fails in a test helper. The fix belongs in the pull request with the bump, next to the dependency change, so the queue never sees a red branch and the rule stays enabled.
