---
title: A dts-only bundler lowers `export * as Ns` into a namespace export list, and the consumer proof decides whether its declaration set survived
date: 2026-11-28
category: logic-errors
module: api-extractor output (rollup bundler and release trimmer)
problem_type: logic_error
component: output
symptoms:
  - "A bundled entry exports `Ns` as a namespace (`export { ns_d_exports as Ns }`), not as the symbol the source module named"
  - "A consumer that used the source name in a type position gets TS2709 `Cannot use namespace 'Ns' as a type`"
  - "Reported against the monorepo: an Effect channel collapses to `never` in a consumer of the rollup (not reproduced on the probes below)"
root_cause: tool_behavior
resolution_type: design_change
severity: high
applies_when:
  - Bundling declaration files generated from `export * as Ns from './module.js'`
  - Choosing or upgrading the declaration bundler behind the rollup adapter
  - Adding a consumer compile that uses a namespace re-export as both value and type
retire_when: "The consumer proof on the `export * as` corpus passes for every variant with the sentinel repair removed."
tags: [dts-rollup, rolldown-plugin-dts, export-star-as, declaration-merging, ts2709]
---

# A dts-only bundler lowers `export * as Ns` into a namespace export list

## Problem

The rollup adapter bundles each entry point's declarations with a dts-only bundler. For
`export * as Ns from './module.js'` the bundler emits

```ts
declare namespace ns_d_exports {
  export { Thing };
}
declare class Thing { /* ... */ }
interface Thing { /* ... */ }
export { ns_d_exports as Thing };
```

so the bundle's exported name is a namespace. The design ruling for U7 treats that lowering as
unsound for merged declaration sets and mandates a post-bundle repair (KTD5): sentinel re-exports
keep every member the source symbol held, and one AST pass rewrites each lowered namespace to
`declare namespace Ns { export import Member = LocalTarget }` before release-tag trimming.

## What the probes established on rolldown-plugin-dts 0.30.2 / rolldown 1.3.3

All probes bundled pre-emitted `.d.ts` with `dtsOnly: true` and compiled the consumer with
`strict`, `skipLibCheck: false`, `nodenext`. Results:

| Shape | Bundle | Consumer |
| --- | --- | --- |
| class+interface merged under one name, `export * as Ns`, `Ns.Member` in type and value position (incl. `new`, interface method) | namespace export list + both declarations at top level | clean |
| generic interface + generic function merged under one name, `Ns.Member<A>` in type and value position | namespace export list + both declarations | clean |
| two modules each defining a merged `Config`, exported as `A` and `B` | `export { Config$1 as Config }` inside each namespace; both halves of each kept | clean |
| any of the above, `export type X = Ns` | namespace exported under the name | **TS2709 in the bundle** |

The last row is not a bundler delta: the same consumer line against the **unbundled** entry
(`export * as Ns from './ns.js'`) fails with the same TS2709, because an `export * as` alias is a
namespace in the source form too. No probe showed a merged declaration losing a half through the
bundle, so the earlier note that "the probe reproduced TS2709 from the bundle while the unbundled
declarations compiled clean" was wrong and is corrected here.

The divide is therefore open, not closed: the recorded monorepo symptoms (TS2749 on `Ns.Type`, an
Effect channel collapsing to `never`) were not reproduced by these probes. The remaining candidates
are shapes not probed yet — a half-trimmed merged pair, `export *` inside a namespaced barrel, the
`import * as X; export { X }` form, enum+namespace, and trimming with a variant in play.

## Architectural invariants

- **Bundle, then repair, then trim.** The bundler produces self-contained declarations; the repair
  pass restores merged declaration sets; the trimmer applies release tags. A repair that belongs to
  namespace merging never lives in the bundler adapter.
- **A namespace re-export keeps every declaration its symbol held.** The written variant must
  export both halves under the namespace so both `Ns` as a value and `Ns.Member` as a type resolve;
  the sentinel re-exports are how the bundler is made to retain them, and the repair pass rewrites
  the lowered namespace to `export import Member = LocalTarget` so no self-shadowing alias is written.
- **The consumer compile is the proof, not the bundle's text.** A bundler change is accepted only
  when a strict consumer that uses the namespace in both positions compiles, and re-exports every
  binding the variant exports; a fixture that passes before the repair proves nothing and must be
  replaced or narrowed.

## Verification

U7's `release-namespaces.ts` laws pin the repair on generated bundles, and U12's `export * as`
corpus compiles a strict consumer for every fixture and every variant. Each corpus fixture must
fail with the repair removed; on the shapes probed above it does not, so the corpus is not yet
closed and the upstream issue stays unfiled until a fixture reproduces a defect on the pinned
plugin version.
