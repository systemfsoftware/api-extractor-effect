---
title: Prove the api-extractor-next naming core in Bend
type: feat
status: active
date: 2026-12-30
---

# Prove the api-extractor-next naming core in Bend

This is a post-hoc plan record for this change; the implementation and the
proof package follow in the stacked branches.

## Goal

Write the naming rule of `@systemfsoftware/api-extractor-next` once in Bend,
prove it for every input, and run that compiled rule in the shipped package.
Delete the TypeScript copy of the naming rule; the TypeScript package keeps
only the boundary that translates between strings and whole-number tokens.

## Core package

`packages/api-extractor-next-naming-core` owns the rule:

- `Core.bend` — the naming algorithm and its types and operations.
- `LAWS.bend` — the frozen laws every input must satisfy.
- `PROOF.bend` and `ProofAux.bend` — the machine-checked proofs of every law.
- `FREEZE.json` — the law and declaration manifest used by the build gate.
- `core.d.mts` — the declarations for the compiled module.
- `package.json` — package metadata plus the build and proof scripts.
- `dist/Core.mjs` — the compiled module produced from `Core.bend` by the
  package build (not committed).

## Marshalling boundary

`packages/api-extractor-next/src/naming.ts` remains the only TypeScript naming
code. It maps every input string to a positive whole-number token (with `0` as
the no-name sentinel), builds the core request lists and candidate lists, calls
the compiled `assign_names`, and maps chosen tokens back to strings. It contains
no naming order logic. A chosen token that is `0` or absent from the token
table throws an `api-extractor-next invariant` error instead of producing `""`;
the success path is unchanged.

## Toolchain and gate

- The repository-wide Bend toolchain is pinned to a fixed commit in
  `flake.nix` and `flake.lock`; `nix/flake.nix` and `nix/flake.lock` carry the
  same pin for the Nix dev shell.
- `turbo.json` defines a cached `proof` task whose inputs include `**/*.bend`,
  `package.json`, `FREEZE.json`, and the Nix flake files, with no outputs.
- Root `package.json` keeps `test` as `turbo run test` and adds `proof` as
  `turbo run proof`. CI's full job runs `pnpm test && pnpm proof`, so proofs
  stay a cached merge-gating task without coupling every `pnpm test`.

## Files

Added:

- `packages/api-extractor-next-naming-core/Core.bend`
- `packages/api-extractor-next-naming-core/LAWS.bend`
- `packages/api-extractor-next-naming-core/PROOF.bend`
- `packages/api-extractor-next-naming-core/ProofAux.bend`
- `packages/api-extractor-next-naming-core/FREEZE.json`
- `packages/api-extractor-next-naming-core/core.d.mts`
- `packages/api-extractor-next-naming-core/package.json`
- `nix/flake.nix`
- `nix/flake.lock`
- `docs/plans/2026-12-30-1040-feat-bend-naming-core-plan.md`

Changed:

- `flake.nix` and `flake.lock` — add the pinned Bend input and expose it in
  the dev shell and package builds.
- `packages/api-extractor-next/package.json` — add the workspace dependency on
  the naming core.
- `packages/api-extractor-next/src/naming.ts` — replace the TypeScript naming
  rule with the marshalling boundary to the compiled core.
- `pnpm-lock.yaml` — record the workspace dependency.
- `turbo.json` — add the cached `proof` task.
- `package.json` — restore the `test` script and add the `proof` script.
- `.github/workflows/ci.yml` — run the proof task in the full CI job.
- `.fallowrc.json` — declare the naming-core library zone and allow
  `api-extractor-next` to import it.

## Verification

- `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`.
- `bend-laws-tools verify --dir packages/api-extractor-next-naming-core` checks
  the frozen laws, declarations, draft fidelity, and proof verdict.
- `pnpm --filter @systemfsoftware/api-extractor-next run typecheck`, `lint`,
  and `test` pass.
- `pnpm --filter @systemfsoftware/api-extractor-next-naming-core run proof` and
  the root `proof` task check the proofs through the cached Turborepo task.
- A packed naming-core tarball installs and runs under a Node-only environment
  with no Bend or Nix; `assign_names` returns the expected token from the
  compiled `dist/Core.mjs`.
