---
title: Dependency pins land on the latest version older than the release-age cutoff, not on npm latest
date: 2026-11-28
category: build-errors
module: pnpm workspace catalog (pnpm-workspace.yaml)
problem_type: config_error
component: tooling
symptoms:
  - "pnpm install refuses a plan-mandated version, listing it as published within the minimumReleaseAge cutoff"
  - "A lockfile update fails while the plan names a version that is days old"
  - "The plan's oracle version differs from the catalog pin with no code difference between them"
root_cause: policy_gate
resolution_type: dependency_pin
severity: low
applies_when:
  - Bumping any catalog or direct dependency
  - Following a plan that names an exact package version
  - An install lists packages as too new for the workspace
retire_when: "The workspace drops minimumReleaseAge, or the plan targets versions already older than its window."
tags: [pnpm, minimum-release-age, supply-chain, catalog, dependency-pins, api-extractor]
---

# Dependency pins land on the latest version older than the release-age cutoff

## Problem

The workspace sets `minimumReleaseAge` to three days, so pnpm refuses any version published
inside that window. "Latest compatible" for the enrolled toolchain therefore means the latest
version already older than the cutoff, and a plan that names a just-published version cannot
be satisfied as written.

The concrete case: the parity plan names `@microsoft/api-extractor` 7.60.2 for its oracle,
published the day before the work ran; its only delta over 7.60.1 is patch bumps of
`@rushstack` packages, and the emit and message surface is identical. `vite` and `rolldown`
hit the same gate at their newest minors.

## Failure mechanism

1. The gate admits a version only when
   $\text{now} - \text{published}(v) \ge \text{minimumReleaseAge}$.
2. For a version inside the window, resolution has two outcomes: fail, or fall back to the
   newest candidate that satisfies the age fraction.
3. A plan naming the gated version is unsatisfiable without an exception, and an exception
   for a third-party package removes the hold the gate exists to provide.

## Architectural invariants

- **Pin the latest aged version and record the intended bump.** When the plan's target is
  inside the window, pin the newest version outside it and say so where the pin lives and in
  the PR, naming what the delta is; a version bump later is mechanical.
- **Never widen the exception list for a third-party package.** `minimumReleaseAgeExclude`
  holds first-party scopes; adding a vendor to reach a fresh release trades a supply-chain
  hold for a same-day pin.
- **A version-sensitive oracle needs its own check.** When a parity oracle cannot be the
  plan's exact version, the fixture corpus and the message surface are what the comparison
  rests on, so name the substituted version in the PR next to the oracle claim.

## Verification

A freshly resolved install is the check: the lockfile records the pinned versions, and its
diff shows the aged choice. The gate reports every refused package with its publish time and
the cutoff, which is the evidence to quote when a plan's version cannot be taken.
