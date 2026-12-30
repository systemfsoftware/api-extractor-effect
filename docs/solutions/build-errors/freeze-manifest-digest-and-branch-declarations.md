---
title: Freeze gates parse laws_sha256 and manifests list only declarations present on the branch
date: 2026-12-30
category: build-errors
module: api-extractor-next-trimming-core FREEZE manifest and package build
problem_type: build_gate
component: build
severity: high
applies_when:
  - Editing a Bend core package build or freeze gate
  - Splitting a core and its proofs across stacked pull requests
  - Rebaking FREEZE.json after a merge
retire_when: "The build and freeze tools enforce structured digest and declaration checks directly."
tags: [freeze, digest, bend, build-gate, stacked-pr]
---

# Freeze gates parse laws_sha256 and manifests list only declarations present on the branch

## Problem

The wrong assumption is that an unanchored substring search for the computed
digest over `FREEZE.json` proves the manifest's law digest matches
`LAWS.bend`. It only proves that the hex string occurs somewhere in the JSON,
where a declaration text or any other field can supply the match.

A second wrong assumption is that a manifest extracted on the proof branch can
be reused on the rules-only branch. The manifest records declaration files
from the branch where it was baked, so the rules-only checkout can name
`ProofLemmas.bend` while that file is absent.

## How to spot it

- A build gate pipes `sha256sum` into `grep` over a JSON manifest instead of
  parsing the `laws_sha256` field.
- A manifest entry names a declaration file that does not exist in the same
  tree.
- A stacked split carries a proof-branch manifest downward, or a merge brings
  proof files back without rebaking the manifest.
- Rebaking after a split fails because declarations disappear, or the proof
  branch verifies against stale declarations.

## What would have caught it

- Parse `FREEZE.json`; fail unless `laws_sha256` is a string and equals the
  computed SHA-256 of `LAWS.bend`.
- Reject a manifest whose declaration files are missing from the checkout.
- Bake each branch's manifest from the files present at that head; after
  merging a base branch back into a proof branch, bake again before proving
  or verifying.

## Architectural invariants

- **Digest checks bind the field.** A law digest gate reads the named
  `laws_sha256` field and compares it with the computed digest; a malformed or
  missing field fails.
- **Manifests describe their own checkout.** The declarations recorded in a
  branch's manifest all resolve to files present on that branch.
- **A split bakes at each layer.** The rules-only branch holds the rules
  manifest; the proof branch merges that head and bakes the manifest with its
  proof declarations.
