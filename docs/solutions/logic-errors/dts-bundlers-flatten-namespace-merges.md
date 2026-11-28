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
retire_when: "The consumer proof on the `export * as` corpus passes for every variant against the org fork."
tags: [dts-rollup, rolldown-plugin-dts, export-star-as, declaration-merging, ts2709]
---

# A dts-only bundler lowers `export * as Ns` into a namespace export list

## Problem

A dts-only bundler turns `export * as Ns from './module.js'` into a namespace export list:

```ts
declare namespace ns_d_exports {
  export { Thing };
}
declare class Thing { /* ... */ }
interface Thing { /* ... */ }
export { ns_d_exports as Thing };
```

so the bundle's exported name is a namespace. Whether a merged declaration's every meaning
survives inside that namespace is the bundler's export-list classification to decide, and the
recorded monorepo symptoms (TS2749 on `Ns.Type`, an Effect channel collapsing to `never`) sit in
that gap.

The owner ruling of 2026-11-28 puts the remaining lowering work in the org fork:
`systemfsoftware/rolldown-plugin-dts`, published as `@systemfsoftware/rolldown-plugin-dts`. This
repository adds no sentinel re-exports and never rewrites the lowered namespace; its
`release-trimming.ts` only trims by release tag. U7 ships on `rolldown-plugin-dts` 0.30.2 behind the
bundler adapter, so swapping to the fork's release is a one-line dependency change once it publishes
(pnpm-release-management needs single-package support first). The memberless `export * as Ns` case
(TS2304) gets no workaround: it belongs to the fork's lowering.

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

The divide is therefore open, not closed: the recorded monorepo symptoms were not reproduced by
these probes. The remaining candidates are shapes not probed yet — a half-trimmed merged pair,
`export *` inside a namespaced barrel, the `import * as X; export { X }` form, enum+namespace —
and the fork's consumer corpus is what will pin them.

## Architectural invariants

- **The bundler owns the lowering; this repository owns the trimming.** A namespace merge is
  repaired where the lowering happens — in the fork — never by sentinel re-exports or a rewrite
  pass in the extractor. A rule that belongs to the bundler does not leak into `release-trimming.ts`.
- **The trimmer only trims.** It drops declarations and namespace members below the variant's
  release tag, drops an `export import` member whose every half is trimmed, drops an emptied
  namespace, drops helpers no retained declaration references, and reports
  `ae-incompatible-release-tags` instead of writing a dangling name.
- **The consumer compile is the proof, not the bundle's text.** A bundler change is accepted only
  when a strict consumer that uses the namespace in both positions compiles and re-exports every
  binding the variant exports; a fixture that passes before the change proves nothing and must be
  replaced or narrowed.

## Verification

U12's `export * as` corpus compiles a strict consumer for every fixture and every variant against
the fork's output: generics, defaults and overloads; type+const whose const type does not mention
the type; class+namespace and enum+namespace; two modules' merged `Config`; both barrel forms; a
half-`@public`/half-`@internal` pair and a fully-`@internal` pair; the computed-key `Workflow` case.
