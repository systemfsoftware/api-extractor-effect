---
title: Effect service classes need compiler declaration emit, not isolated declarations
date: 2026-11-28
category: build-errors
module: "@systemfsoftware/api-extractor build (tsconfig.build.json, tsdown dts)"
problem_type: tooling_decision
component: tooling
severity: high
applies_when:
  - Declaring an Effect Context.Service, Schema class or other class-factory export
  - Setting isolatedDeclarations in a build tsconfig
retire_when: "TypeScript's --isolatedDeclarations (TS9021) and oxc-transform support class-factory extends expressions without full typechecking; check TS9021's conditions in the release notes."
tags: [effect, isolated-declarations, tsdown, declaration-emit, lint]
---

# Effect service classes need compiler declaration emit, not isolated declarations

## Context

The lint preset's `effecttsgo(service-not-as-class)` rule requires every `Context.Service` to be declared as a class: `class IsolatedEmitter extends Context.Service<IsolatedEmitter, …>()('…') {}`. The package's services `IsolatedEmitter` and `CompilerEmitter` take that form.

## Cause

`isolatedDeclarations` rejects any `extends` clause whose base is an expression (TS9021), because emitting it needs the checker to name the expression's type. Effect's class factories are exactly such expressions. With `isolatedDeclarations: true` in `tsconfig.build.json`, tsdown's declaration step refuses the build while typecheck and lint pass, so the failure only shows in the merge queue's full build.

## Rule

The package's build tsconfig does not set `isolatedDeclarations`; tsdown emits declarations through the compiler, which writes the factory's type as a non-exported `X_base` constant and `declare class X extends X_base {}`. Never satisfy TS9021 by going back to a `const` service, which the preset refuses. PR CI runs typecheck without declaration emit, so run `pnpm run build` in the package before pushing a change to `tsconfig.build.json` or a new class-factory declaration.
