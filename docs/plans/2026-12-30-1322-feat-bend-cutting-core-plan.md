---
title: Prove the api-extractor-next cutting core in Bend
type: feat
status: active
date: 2026-12-30
---

# Prove the api-extractor-next cutting core in Bend

This is a post-hoc plan record for this change; the implementation and the
proof package follow in the stacked branches.

## Goal

Move the cutting rules of `@systemfsoftware/api-extractor-next` — binding
synthetic-name selection, gap append, piece append and coalescing, and the
child-walk cut plan — into one proved Bend core, and run that compiled core
from the shipped package. Delete the TypeScript copies of the moved rules; the
TypeScript package keeps the host boundary for AST reads, text slicing, and
token and handle marshalling.

## Core package

`packages/api-extractor-next-cutting-core` owns the rules:

- `Core.bend` — the cutting algorithms, types, and operations.
- `LAWS.bend` — the frozen laws every input must satisfy.
- `PROOF.bend` and `ProofLemmas.bend` — the machine-checked proofs of every
  law and their supporting lemmas.
- `FREEZE.json` — the law and declaration manifest used by the build gate.
- `core.d.mts` — the declarations for the compiled module.
- `package.json` — package metadata plus the build and proof scripts.
- `dist/Core.mjs` — the compiled module produced from `Core.bend` by the
  package build (not committed).

## Marshalling boundary

The exported TypeScript names and signatures in `api-extractor-next` stay
unchanged:

- `cut-bindings.ts` collects binding-pattern parameters and already-named
  parameter tokens, asks the compiled core for the chosen synthetic-name
  tokens, and maps them back to names. It contains no name-order logic.
- `cut-pieces.ts` maps piece text to positive whole-number tokens, registers
  non-text pieces as handles, calls the compiled gap and piece append rules,
  and decodes the returned list back to `RawPiece` values.
- `cut.ts` reads the host AST into `CutEvent` values (skip-JSDoc markers and
  placed-child spans with skip-gap and anonymous-piece data), calls the
  compiled `cut_plan`, maps the returned actions into gap, piece-list, and
  anonymous items, and calls `assemble_cut_items` to produce the final ordered
  pieces and trailing skip-gap flag. It contains no cut-order state machine.

The declaration-kind lookup, the special local-name lookup, and doc-comment
stripping stay host code. Unknown tokens or piece handles returned by the
compiled core throw an `api-extractor-next invariant` error instead of
silently producing wrong text.

## Toolchain and gate

- The Bend toolchain is pinned by the repository flake files inherited from the
  toolchain base (`flake.nix`, `flake.lock`, `nix/flake.nix`, and
  `nix/flake.lock`).
- `turbo.json` provides a cached `proof` task over the Bend files, package
  metadata, `FREEZE.json`, and the flake files, with no outputs.
- Root `package.json` adds `proof` as `turbo run proof`, and the full CI job
  runs proofs alongside the tests.
- The package build checks that `FREEZE.json` contains the current
  `LAWS.bend` digest before compiling `Core.bend` to `dist/Core.mjs`.
- `bend-laws-tools verify` checks frozen declarations, draft fidelity, and the
  proof verdict for the cutting core.

## Files

Added:

- `packages/api-extractor-next-cutting-core/Core.bend`
- `packages/api-extractor-next-cutting-core/LAWS.bend`
- `packages/api-extractor-next-cutting-core/PROOF.bend`
- `packages/api-extractor-next-cutting-core/ProofLemmas.bend`
- `packages/api-extractor-next-cutting-core/FREEZE.json`
- `packages/api-extractor-next-cutting-core/core.d.mts`
- `packages/api-extractor-next-cutting-core/package.json`
- `docs/plans/2026-12-30-1322-feat-bend-cutting-core-plan.md`

Changed:

- `packages/api-extractor-next/package.json` — add the workspace dependency on
  the cutting core.
- `packages/api-extractor-next/src/cut-bindings.ts` — replace the TypeScript
  synthetic-name selection with the marshalling boundary.
- `packages/api-extractor-next/src/cut-pieces.ts` — replace the TypeScript gap
  and piece append rules with the marshalling boundary.
- `packages/api-extractor-next/src/cut.ts` — replace the TypeScript child-walk
  state machine with the cut-plan and item-assembly boundary.
- `pnpm-lock.yaml` — record the workspace package and dependency.
- `.fallowrc.json` — declare the cutting-core library zone and allow
  `api-extractor-next` to import it.

## Verification

- `bend Core.bend --check-only` checks the core compiles.
- `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`.
- `bend-laws-tools verify --dir packages/api-extractor-next-cutting-core --ask-id <law-draft-id>`
  checks the frozen laws, declarations, draft fidelity, and proof verdict.
- `pnpm --filter @systemfsoftware/api-extractor-next-cutting-core run build`
  checks `FREEZE.json` and compiles `dist/Core.mjs`.
- `pnpm proof` runs the cached proof task.
- `pnpm --filter @systemfsoftware/api-extractor-next typecheck` and `lint`
  pass.
- `pnpm --filter @systemfsoftware/api-extractor-next exec vitest run` over the
  affected extract, Microsoft-gap, report, trimmed, and ordering test files
  passes.
- `pnpm lint:fallow` reports no boundary or dependency issues.
- A packed cutting-core tarball installs and runs under a Node-only environment
  with no Bend or Nix; the compiled module handles binding rename requests, gap
  and piece append, cut planning, and item assembly.
