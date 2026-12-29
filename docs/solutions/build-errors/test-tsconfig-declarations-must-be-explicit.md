---
title: Test tsconfigs must spell out declaration flags when extending package presets
date: 2026-12-29
category: build-errors
module: test package tsconfigs and gritlint tsconfig-test-declarations
problem_type: config_error
component: tooling
symptoms:
  - "gritlint tsconfig-roles/tsconfig-test-declarations refuses a test tsconfig that sets noEmit and extends shared presets by package name"
root_cause: config_error
resolution_type: config_fix
severity: medium
tags: [tsconfig, gritlint, declaration, composite, test-project, pnpm]
---

# Test tsconfigs must spell out declaration flags when extending package presets

## Wrong assumption

A test project that extends shared TypeScript presets by package name and sets `noEmit: true`
does not need its own declaration flags. The presets already leave declaration emit off, and
`noEmit` prevents output, so removing `composite` or omitting the flags looks equivalent to
saying `false`.

## Failure

The `tsconfig-roles/tsconfig-test-declarations` rule cannot read `extends` entries written as
package specifiers. It evaluates only the test project's own `compilerOptions`, so it sees no
explicit declaration posture and refuses the project. Setting `noEmit: true` does not state
whether the project emits declarations or build information; relying on inherited values is
invisible to the rule. A preset that enables `isolatedDeclarations` has the same failure
because that option requires `declaration`.

## How to spot it

Look for a test project whose `extends` names a package entry and whose `compilerOptions`
lacks `composite`, `declaration` and `emitDeclarationOnly`. The symptom is a gritlint
`tsconfig-test-declarations` refusal even though `tsc` accepts the project and its presets
appear to disable declaration emit.

## Rule

Every test tsconfig writes the declaration posture in its own `compilerOptions`:

```json
{
  "compilerOptions": {
    "composite": false,
    "declaration": false,
    "emitDeclarationOnly": false
  }
}
```

If an extended preset enables `isolatedDeclarations`, set that to `false` too. Keep the
solution tsconfig's reference to the test project; non-composite test projects still work as
referenced projects when the reference remains.

## What would have caught it

A gritlint run on the changed project would have caught it before CI: typecheck and lint do
not enforce this rule, and `tsc` resolves the inherited presets while gritlint does not.
