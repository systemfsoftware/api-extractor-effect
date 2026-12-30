---
title: Prove the api-extractor-next release trimming core in Bend
type: feat
status: active
date: 2026-12-30
---

# Prove the api-extractor-next release trimming core in Bend

This is a post-hoc plan record for this change; the implementation and the
stacked proof branch follow it.

## Goal

Move the release-level trimming and reachability closure rule of
`@systemfsoftware/api-extractor-next` into a Bend core, prove its laws for
every input, and run the compiled core in the shipped package. The release
threshold keeps entities at or above the threshold, handles below-threshold
mentions through the kept-below-mention set, and returns reachable entity
indices and trimmed indices that are ordered, in bounds, and free of
duplicates.

## Core package

`packages/api-extractor-next-trimming-core` owns the rule:

- `Core.bend` — the reachability closure, mention, threshold, and trimmed-index
  rules and their operations and types.
- `LAWS.bend` — the frozen laws every input must satisfy.
- `FREEZE.json` — the law and declaration manifest used by the build gate.
- `core.d.mts` — declarations for the compiled module.
- `package.json` — package metadata and the build script. The build checks the
  `LAWS.bend` hash in `FREEZE.json`, then compiles `Core.bend` to
  `dist/Core.mjs`.
- `PROOF.bend` and `ProofLemmas.bend` — the machine-checked proofs of every
  law, added on the stacked proof branch.
- `dist/Core.mjs` — the compiled module produced by the package build (not
  committed).

The proof branch adds the package `proof` script, which runs
`bend PROOF.bend --verdict` and must print `ALL PROOFS CHECK`.

## Package boundary

`@systemfsoftware/api-extractor-next-trimming-core` is its own workspace
package because the Bend compiler turns `Core.bend` into `dist/Core.mjs`, while
`@systemfsoftware/api-extractor-next` is built by the TypeScript compiler and
cannot read `Core.bend`.

## Marshalling boundary

`packages/api-extractor-next/src/rollup-trimming.ts` remains the only
TypeScript trimming code. It walks the API model, builds mention-id lists and
maps, maps entity identifiers and release tags to whole-number tokens, calls
the compiled core's reachability and trimmed-index operations, and maps the
returned indices back to entities. It contains no trimming closure or
threshold comparison logic. The earlier TypeScript copy in
`packages/api-extractor-next/src/trimming/trimmed.ts` is deleted.

The existing exported function names and signatures of `rollup-trimming.ts`
are kept, so `rollup.ts` does not change.

## Toolchain and gate

- The cached Turborepo `proof` task and root `pnpm proof` script come from the
  Bend toolchain in #200; CI runs the proof task in its full job.
- The trimming package's `proof` script joins that task, so its law proofs are
  cached and merge-gating.
- The package build verifies the frozen law hash in `FREEZE.json` before it
  compiles `dist/Core.mjs`; freeze verification therefore fails closed when
  the law file and manifest disagree.
- `.fallowrc.json` declares the trimming-core library boundary and allows
  `@systemfsoftware/api-extractor-next` to import it.

## Files changed

Added:

- `packages/api-extractor-next-trimming-core/Core.bend`
- `packages/api-extractor-next-trimming-core/LAWS.bend`
- `packages/api-extractor-next-trimming-core/FREEZE.json`
- `packages/api-extractor-next-trimming-core/core.d.mts`
- `packages/api-extractor-next-trimming-core/package.json`
- `docs/plans/2026-12-30-1322-feat-bend-trimming-core-plan.md`
- On the proof branch: `packages/api-extractor-next-trimming-core/PROOF.bend`,
  `ProofLemmas.bend`, and the package `proof` script.

Changed:

- `.fallowrc.json` — declare the trimming-core library zone and allow-list it
  for `library/api-extractor-next`.
- `packages/api-extractor-next/package.json` — add the workspace dependency on
  the trimming core.
- `packages/api-extractor-next/src/rollup-trimming.ts` — replace the
  TypeScript closure and threshold rule with the marshalling boundary to the
  compiled core.
- `packages/api-extractor-next/src/__tests__/trimmed.test.ts` — keep the
  trimmed behaviour covered against the shipped package surface.
- `pnpm-lock.yaml` — record the workspace dependency.

Deleted:

- `packages/api-extractor-next/src/trimming/trimmed.ts` — the TypeScript copy
  of the trimmed rule.

## Verification

- `bend PROOF.bend --verdict` in the trimming-core package prints
  `ALL PROOFS CHECK`.
- `pnpm --filter @systemfsoftware/api-extractor-next-trimming-core run proof`
  passes on the proof branch.
- `pnpm --filter @systemfsoftware/api-extractor-next-trimming-core run build`
  checks `FREEZE.json` and compiles `dist/Core.mjs`.
- `pnpm --filter @systemfsoftware/api-extractor-next run typecheck` and the
  focused `src/__tests__/trimmed.test.ts` test pass.
- `pnpm lint:fallow` passes with the trimming-core boundary declared.
- `pnpm proof` runs the cached proof task from the root.
- A packed trimming-core tarball installs and runs under Node alone, with no
  Bend on `PATH`, and executes the compiled module successfully.
