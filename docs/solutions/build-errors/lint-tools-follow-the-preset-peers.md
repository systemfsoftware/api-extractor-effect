---
title: Lint tool versions follow the lint preset's declared peers, not npm latest
date: 2026-11-28
category: build-errors
module: pnpm catalog and @systemfsoftware/oxlint-config-recommended
problem_type: tooling_decision
component: tooling
severity: medium
applies_when:
  - Bumping oxlint, oxlint-tsgolint or @effect/tsgo
  - Updating @systemfsoftware/oxlint-config-recommended to a new major
retire_when: "The preset stops declaring exact or tilde peers for its lint tools; check its published package.json."
tags: [pnpm, oxlint, oxlint-tsgolint, tsgo, peer-dependencies, lint]
---

# Lint tool versions follow the lint preset's declared peers, not npm latest

## Context

`@systemfsoftware/oxlint-config-recommended` 9.0.3 declares its lint tools as peers: `oxlint` `~1.93.0`, `oxlint-tsgolint` `7.0.2007` exactly, and `@effect/tsgo` `^0.70.0`, which admits only 0.70.0 among published versions. Its rules are written against those versions.

## Cause

A catalog that pins each tool to its npm latest (oxlint 1.95, oxlint-tsgolint 7.0.2009, `@effect/tsgo` 0.74) installs, because pnpm reports unmet peers as warnings and does not fail the install. Lint then runs the preset's rules on tool versions the preset never declared, and the next preset release can break without any change in this repository.

## Rule

Pin `oxlint`, `oxlint-tsgolint` and `@effect/tsgo` in `pnpm-workspace.yaml`'s catalog to the versions the enrolled preset declares as peers. "Latest compatible" for these three means latest within those ranges. Move them when a new preset release moves its peers, in the same PR that bumps the preset. `pnpm peers check` lists any peer still unmet.
