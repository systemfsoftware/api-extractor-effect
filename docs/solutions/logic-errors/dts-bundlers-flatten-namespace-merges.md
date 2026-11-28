---
title: dts-only bundlers flatten a namespace re-export into a value namespace and drop the merged interface half
date: 2026-11-28
category: logic-errors
module: api-extractor output (rollup bundler and release trimmer)
problem_type: logic_error
component: output
symptoms:
  - "A consumer of a bundled declaration file fails with TS2709, `Cannot use namespace 'Ns' as a type`, where `Ns.Type` worked against the unbundled package"
  - "A namespace member typed by an interface merged under a class of the same name loses that interface after bundling"
  - "An Effect channel collapses to `never` in a consumer of the rollup"
root_cause: tool_behavior
resolution_type: design_change
severity: high
applies_when:
  - Bundling declaration files generated from `export * as Ns from './module.js'`
  - Choosing or upgrading the declaration bundler behind the rollup adapter
  - Adding a consumer compile that uses a namespace re-export as both value and type
retire_when: "The declaration bundler preserves the merged declaration set of a namespace re-export, verified by the strict consumer on a value-and-type fixture."
tags: [dts-rollup, rolldown-plugin-dts, export-star-as, declaration-merging, ts2709, effect-channels]
---

# dts-only bundlers flatten a namespace re-export and drop the merged interface half

## Problem

The rollup adapter bundles each entry point's declarations with a dts-only bundler. Given
`export * as Ns from './module.js'`, the bundler emits

```ts
declare namespace ns_d_exports {
  export { Thing };
}
export { ns_d_exports as Ns };
```

where `Thing` is one declaration from the target module — the class or value — while another
declaration merged under the same name, an interface in the common Effect channel shape,
stays at the top level and is no longer reachable through `Ns`. A consumer that uses the
namespace itself in a type position (`Ns & Run`) hits TS2709, and a consumer that reads
`Ns.Thing` as a type gets only the surviving half.

The package's own multi-file declarations are correct: a strict consumer that re-exports
every binding compiles against them with no diagnostics. The loss happens in bundling, so no
change to the emitter can fix it.

## Failure mechanism

1. A namespace re-export names a *symbol*, and a symbol can hold a merged declaration set
   (value + type) under one name: $\text{symbol}(\text{Thing}) = \{C, I\}$.
2. The bundler reifies the namespace as an export list over declarations it can classify as
   values: $\text{ns} \mapsto \{C\}$.
3. Any use that requires the type half, $I \in \text{ns}$, is unsatisfiable after bundling,
   while the unbundled form satisfies it because both declarations share the name.
4. Nothing in the bundler's output marks the loss, so only a consumer compile that uses the
   namespace as both value and type detects it.

## Architectural invariants

- **Bundle, then repair, then trim.** The bundler produces self-contained declarations; the
  trimmer is where merged declaration sets are restored and release tags are applied. A
  repair that belongs to namespace merging never lives in the bundler adapter.
- **A namespace re-export keeps every declaration its symbol held.** Whatever the bundler
  emits for `Ns`, the written variant must export the class *and* the interface under the
  namespace, so both `Ns` as a value and `Ns.Thing` as a type resolve.
- **The consumer compile is the proof, not the bundle's text.** A bundler change is accepted
  only when a strict consumer that uses the namespace in both positions compiles, and
  re-exports every binding the variant exports.

## Verification

The rollup feature owns a fixture with a re-exported namespace whose target merges a class
and an interface under one name, and compiles a strict consumer that uses the namespace as a
value, as a type member and in a type intersection. The probe that established this defect
bundled the computed-key fixtures and consumed the result with the same consumer shape; it
reproduced TS2709 from the bundle while the unbundled declarations compiled clean.
