---
title: Enrol every gritlint pack
type: chore
status: active
date: 2026-11-29
---

# Enrol every gritlint pack

## Requirement

Requirement: enrol every gritlint pack now. Every pack that ships with
`systemfsoftware/gritlint` (pinned at `7ac51e520580edbb04c2bcb33079ad4ec59a107f`) is enabled in this
repository and holds over the tree: `cell-architecture`, `source-resolution`, `typecheck-build-mode`,
`tsconfig-roles`, `ts-extensions`, `npm-provenance`. (`build-output-imports` was removed upstream in
gritlint #70, so six packs ship at this commit.)

## Outcome

- `gritlint.json` at the root enables all six packs. `source-resolution` gets this repository's own
  parameters (its development condition is `@systemfsoftware/source`; read the pack README for each
  parameter). The only ignore is the vendored `repos/**` subtrees.
- `gritlint check .` exits 0 on the tree, and the check runs in this repository's lint path (PR CI and
  the merge queue) by running the pinned gritlint flake (`nix run github:systemfsoftware/gritlint/<sha>#gritlint`), never a
  copied script.
- Every violation is fixed in the code or config it names. Expect `ts-extensions` to require removing
  `.ts` extensions from import specifiers and `allowImportingTsExtensions` from tsconfig, and
  `cell-architecture` to require moving drivers out of service modules.

## Does not count

- An ignore, an exclusion or a parameter that exists only to silence a violation.
- Leaving a pack out because its fixes are large.
- A pack rule that forbids correct code is reported (with the exact case) as a gritlint defect in the
  PR body, never worked around here.

## Done when

`nix run github:systemfsoftware/gritlint/7ac51e520580edbb04c2bcb33079ad4ec59a107f#gritlint -- check .`
exits 0; `pnpm lint` and `pnpm typecheck` pass; the PR's CI runs the gritlint check.

## Verified facts

- This repository had no `gritlint.json` before this change.
- gritlint is a public repository.
- PRs #66 and #69 are open on this repository and touch many source files; this change merges first
  and they rebase onto it, re-applying mechanical fixes such as the extension removal.
