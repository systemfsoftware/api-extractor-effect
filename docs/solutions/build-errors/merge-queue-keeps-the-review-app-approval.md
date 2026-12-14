---
title: The merge queue condition keeps the review app's approval while the org policy is in its approval phase
date: 2026-11-28
category: build-errors
module: .mergify.yml queue_rules
problem_type: tooling_decision
component: ci
severity: high
applies_when:
  - Editing .mergify.yml queue_conditions
  - Removing a named account from a queue or merge condition
retire_when: "The org's shared Mergify policy (systemfsoftware/.github .mergify.yml, review_gate anchor) switches to its review-gate check phase."
tags: [mergify, merge-queue, review-gate, ci]
---

# The merge queue condition keeps the review app's approval while the org policy is in its approval phase

## Context

This repository's `.mergify.yml` extends the org's shared policy in `systemfsoftware/.github`. That policy's merge authority (`review_gate`) is currently an approval by the review app or the maintainer bot. Each queue rule here lets a PR in through `check-success = review-gate` or an `approved-reviews-by` approval from the review app.

## Cause

The review gate's check run is named `harness / review-gate`. Mergify's `check-success = review-gate` compares the full check name, so it never matches that run. The approval line is the only branch that admits a reviewed PR; removing it leaves no reviewed PR able to enter the queue.

## Rule

Keep the review app's `approved-reviews-by` line in both queue rules until the org policy moves to its check phase, and then change it to the exact check name. The account it names is public: it appears on every pull request it approves, so naming it does not breach the public-repository pack.
