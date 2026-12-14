---
title: The program handle owns each emission's lifetime, and its emit keys follow the package's declaration directory
date: 2026-11-28
category: logic-errors
module: api-extractor front-ends (TypeScriptProgram kind, CompilerEmitter adapter)
problem_type: logic_error
component: front_end
symptoms:
  - "A run fails with `api: client error: snapshot 1 not found` after opening a program"
  - "A run fails with `yield* … is not iterable` where the opened program's diagnostics are read"
  - "The compiler emits declarations but the entry point is reported as having none when the package tsconfig sets declarationDir or outDir"
root_cause: resource_lifetime
resolution_type: code_fix
severity: high
applies_when:
  - Opening, using or releasing a TypeScript program through the async compiler API
  - Mapping the compiler's in-memory emit output onto package-relative declaration paths
  - Adding a second consumer of the program handle
retire_when: "The TypeScript async API treats program instances as plain values that outlive their snapshot, or returns emit output keyed by source file."
tags: [typescript-async, tsgo, program, snapshot, emit, declaration-dir, resource-lifetime]
---

# The program handle owns each emission's lifetime

## Problem

`typescript/async` is an RPC client to a compiler service. Three of its properties decide the
shape of the handle, and ignoring any of them fails the run rather than degrading it:

- **Programs are snapshot-backed.** A program belongs to the snapshot that produced it; once
  the program is released, its snapshot is gone, and every later call on it fails with
  `snapshot 1 not found`.
- **The opened record is lazy.** Diagnostics and declaration emit are effects evaluated when
  they are consumed, not values computed when the program opens.
- **Emit keys are declaration paths.** `Program.getDeclarationEmit` reports its output keyed
  by the emitted declaration path, which follows the package's own `declarationDir` or
  `outDir`, not by the source file.

Combining the first two with a use-callback release — acquire, return a record of effects,
release in the callback — releases the program before anything reads it. The first read
fails. Combining the third with package-relative consumers — the entry-point closure, which
addresses declarations relative to the package root — makes the emitted entry unreachable
whenever the package redirects its declaration output.

## Failure mechanism

1. A program's usable interval is its snapshot's interval:
   $\text{usable}(p) = [\text{acquire}(p), \text{release}(p))$.
2. A handle that returns lazy effects extends the interval its callers need:
   $\text{needed}(p) = [\text{acquire}(p), \text{last effect run})$, which is strictly wider
   than a use-callback's interval.
3. A release bound to the callback truncates $\text{usable}$ below $\text{needed}$ for every
   caller that reads after opening.
4. Independently, a key transform
   $\text{relative}(\text{packageRoot}, \text{key})$ is defined only when the key lies under
   the package root; a redirected declaration directory puts keys outside it, and the
   transform yields nothing.

## Architectural invariants

- **Release binds to the caller's scope, not to the opening call.** The handle opens each
  program with `Effect.acquireRelease`, so the program is released when the effect that
  opened it finishes; nothing the record exposes can outlive that.
- **The handle, not the caller, owns the compiler vocabulary.** It supplies the opened
  record's diagnostics and emit as effects, the error severity predicate, and the working
  directory it was opened with; callers never reach into the raw program.
- **In-memory emit is placed beside the sources.** The emit options clear `outDir` and
  `declarationDir` so every emitted key is the source path with a declaration extension, and
  the package-relative transform is total. A package's own declaration layout is a packaging
  choice; it must not change what the analysis sees.
- **One compiler service per layer, one program per emission.** The service outlives the
  layer; the program does not outlive the emission that asked for it.

## Verification

The routing feature exercises both a fast-path package and a fallback package and re-reads
the same declarations afterwards, which fails loudly if a program was released early. The
parity feature covers packages whose tsconfig sets a declaration directory, which fails if
emit keys are not placed beside the sources. The emitted-key rule is also observable without
the compiler: an emit output's keys are declaration paths, so a unit asserting the key set
for a package with a redirected declaration directory pins the invariant.
