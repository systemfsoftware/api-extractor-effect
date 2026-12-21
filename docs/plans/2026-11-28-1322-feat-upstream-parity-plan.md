---
title: Upstream parity, TypeScript 7.1 and Effect rollups - Plan
type: feat
date: 2026-11-28
topic: upstream-parity
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Upstream parity, TypeScript 7.1 and Effect rollups - Plan

## Goal Capsule

- **Objective:** a maintainer of a TypeScript or Effect package runs `api-extractor run` against an unchanged `api-extractor.json` and gets every output upstream `@microsoft/api-extractor` 7.60.2 produces, including `.d.ts` rollups a strict consumer typechecks against, so that no package in `systemfsoftware/systemfsoftware` turns off a valid feature because its API tool cannot handle it.
- **Means:** the extraction pipeline rebuilt as cells over one TypeScript 7.1 program handle (KTD1, KTD2); rollups bundled by rolldown and `rolldown-plugin-dts`, then trimmed by release tag (KTD5).
- **Authority:** this plan's Requirements, then `AGENTS.md` and `repos/constitution/`, then the enrolled compound packs, then the origin plans `docs/plans/2026-10-10-1146-feat-effect-api-extractor-plan.md` and `docs/plans/2026-10-14-0214-feat-front-ends-plan.md`. Where an origin plan's Scope Boundaries exclude rollups or `.api.json`, R1 supersedes them.
- **Execution profile:** four PRs. PR1 changes this repository's graders. PR2 is this repository's parity work and released `@systemfsoftware/api-extractor` 0.2.0. PR5 moves this repository to TypeScript 7.1 stable, fixes what the monorepo trial run finds, and releases a patch. PR4 adopts the tool in `systemfsoftware/systemfsoftware`.
- **Stop conditions:** stop and report if TypeScript 7.1 stable removes a `typescript/async` capability the program handle uses (U17), or if a monorepo package fails in a way neither this repository nor the declaration-bundler fork can fix (U18).
- **Who finishes:** the implementing agent lands each PR through its repository's merge queue, confirms the PR5 release on npm before PR4 installs it, and checks every adopted package's `build`, `attw` and `test:types` on the monorepo's `main`.

---

## Product Contract

### Summary

Build the rest of API Extractor: read `api-extractor.json` and `tsdoc.json`, produce the `.api.md` report, the trimmed `.d.ts` rollups, the `.api.json` doc model and `tsdoc-metadata.json`, emit all 19 `ae-*` messages, and ship `run` and `init`. Move the engine to TypeScript 7.1 and current dependencies, bring the code into line with every enrolled compound pack, and restructure the pipeline as cells. Then make it the monorepo's `api:check` engine and remove every setting there that exists only because upstream cannot handle the package.

### Problem Frame

Upstream API Extractor bundles TypeScript 6.0.3 and has no TypeScript 7 support, while the org builds with TypeScript 7. Its `ae-forgotten-export` fires on every `declare const Foo_base` that Effect's class factories produce and on Effect 4's string-literal `TypeId` constants used as computed keys; it exempts only `unique symbol` constants. One measured Effect package drew 144 such messages. Its rollup keeps every meaning of a merged member under `export * as Ns`, but a memberless `export * as Ns` fails with TS2304; a consumer's own `export type X = Ns` line fails the same way unbundled (TS2709), so no bundler defect explains it.

The monorepo works around this in many places: 7 of its 12 configured packages disable `dtsRollup`, `effect-cell-types` publishes tsdown's declarations instead, `differential-spec` lowers `ae-forgotten-export` to `warning`, and all 12 `tsconfig.api.json` files clear `customConditions` so TypeScript 6 does not resolve workspace sources. Two of them also extend the base preset directly for the same reason, and each package hand-wires `exports.types` through tsdown's `customExports`.

This package now writes upstream's outputs (0.2.x), but the monorepo still runs upstream 7.60.2, which pulls TypeScript 6.0.3 into its lockfile. The monorepo's own TypeScript 7.0.2 and `effect` 4.1.4 sit below this package's peers.

### Key Decisions

- **Pin TypeScript `7.1.0-beta` now, not the RC or stable** (session-settled: user-directed — chosen over waiting for the 2026-12-01 RC: the 7.1 API is needed now). Governs R8.
- **Parity means upstream's whole output set and CLI.** Governs R1–R5.
- **Cell architecture for the whole pipeline** (session-settled: user-directed — chosen over keeping the current front-end module layout). Governs R10.
- **Every monorepo setting that exists because upstream cannot handle valid code is removed** (session-settled: user-directed — chosen over adopting only the rollup switch: a valid setting turned off for the old tool's sake is a defect). Governs R11, R12.
- **Effect helpers are recognised by shape, never by name.** Governs R6.
- **Move to TypeScript 7.1 stable once it is older than the release-age window.** The beta pin was a bridge; stable 7.1.2 is out. Governs R8.

Product Contract preservation: changed: R8 — the pin moves from the beta to the newest aged 7.1 release, as the former deferred item planned; Success Criteria — the monorepo half names checks the monorepo already runs, since it has no per-package rollup consumer typecheck.

### Requirements

- R0. If this unit fixed a defect or solved a problem whose cause no file in the diff already explains, the PR adds a `docs/solutions/` file that names that cause and where it lives by package and exported symbol (not a line number or code path, which rot); a file that only restates the PR title does not meet this.

**Parity with upstream**

- R1. `api-extractor run` reads an upstream `api-extractor.json`, including `extends` chains, the `<projectFolder>`, `<packageName>` and `<unscopedPackageName>` tokens and every top-level key upstream 7.60.2's schema defines, and reads `tsdoc.json` beside it. A package with no `mainEntryPointFilePath` keeps the existing exports mode, where every subpath export is an entry point.
- R2. It writes the `.api.md` report with `reportVariants`, `tagsToReport` and `includeForgottenExports`, and honours `reportFolder` against `reportTempFolder`: a run without `--local` fails when the report changed, and a `--local` run copies it.
- R3. It writes the `.d.ts` rollup in untrimmed, alpha, beta and public variants, one per entry point, honouring `omitTrimmingComments` and `bundledPackages`; writes the `.api.json` doc model in `@microsoft/api-extractor-model`'s format; and writes `tsdoc-metadata.json`.
- R4. It emits all 19 upstream `ae-*` message ids under upstream's `messages` configuration (`logLevel`, `addToApiReportFile`), with the same ids and symbols upstream reports on the same declarations, except where R6 says otherwise.
- R5. `api-extractor init` writes upstream's default config template; `run` accepts `--config`, `--local`, `--verbose` and `--diagnostics`.

**Effect declarations**

- R6. A non-exported declaration whose every use is an `extends` operand and whose type is constructable, or whose type is a `unique symbol` or single literal and whose every use is a computed property key or its `typeof` query, draws no `ae-forgotten-export`; any other use of a non-exported declaration still does.
- R7. Every rollup variant keeps each non-exported declaration its retained exports reach, keeps `export * as Ns` usable as both value and type, and a strict consumer that re-exports every binding compiles against it with no diagnostics.

**Toolchain**

- R8. The package builds, typechecks, lints and tests on the newest TypeScript 7.1 release older than the workspace's release-age window, and the extractor uses `typescript/async` in-process with no child process.
- R9. Every catalog and direct dependency is at its latest version compatible with R8, and every rule in the enrolled compound packs that applies to this repository holds.
- R10. The pipeline is cells, workflows, services and handles under the cell-architecture pack, and importing the package loads no compiler, parser or bundler driver.

**Adoption**

- R11. In `systemfsoftware/systemfsoftware`, `api-extractor-quiet` runs this package, and every package that configures API Extractor has `dtsRollup` enabled, `ae-forgotten-export` at `error`, no `tsdoc-*` message turned off, no `tsconfig.api.json`, one config per package, and `exports.types` pointing at the rollup this tool writes.
- R12. Each workaround the sweep listed as caused by upstream (Sources) is removed, and each item it left unclear is resolved as a workaround (removed) or a legitimate setting (kept, with the reason recorded beside it).

### Acceptance Examples

- AE1. **Covers R6, R7.** **Given** `declare const Foo_base: Schema.Class<…>` and `export declare class Foo extends Foo_base {}`, **when** the entry point exports only `Foo`, **then** no message names `Foo_base` and every rollup variant declares `Foo_base` before `Foo`.
- AE2. **Covers R6.** **Given** `declare const TypeId = "~pkg/Thing"` used only as `readonly [TypeId]: typeof TypeId`, **when** it is not exported, **then** no message names it and every rollup variant declares it.
- AE3. **Covers R6, R4.** **Given** that `Foo_base` is also a parameter type of an exported function, **then** `ae-forgotten-export` names `Foo_base`.
- AE4. **Covers R7.** **Given** an entry with `export * as Workflow from './workflow.js'` where `workflow.ts` exports a value and a type both named `Workflow`, **then** a consumer of the rollup can write `Workflow.Workflow<C, D, E>` with no TS2749.
- AE5. **Covers R2.** **Given** a committed report that differs from the new one, **when** `run` executes without `--local`, **then** it exits non-zero and writes the new report to `reportTempFolder` only.
- AE6. **Covers R3, R4.** **Given** a `@public` export whose signature names an `@internal` type, **when** the public variant is written, **then** `ae-incompatible-release-tags` is reported and the run does not write a rollup with a dangling name.

### Success Criteria

- The Tier 1 differential (U12) shows byte-equal `.api.md`, equal message sets and equal normalised `.api.json` with upstream 7.60.2 on its corpus of non-Effect fixtures.
- On the monorepo's `main`, every adopted package passes `build` (which runs `api:check`), `attw`, and `test:types` where it has one, against its rollup.
- U18 records a clean strict-consumer compile (KTD10) against every adopted package's rollup.
- A search of the monorepo's `main` finds no `customConditions: []`, `tsconfig.api.json`, disabled `dtsRollup`, lowered `ae-forgotten-export` or `@microsoft/api-extractor`.

### Scope Boundaries

- Not in scope: `@microsoft/api-documenter` or any site generation from `.api.json`.
- Not in scope: bundling a private TypeScript copy; the package uses the consumer's `typescript` peer.
- Not in scope: interactive prompts in `init`.
- Kept, not workarounds: `docModel` and `tsdocMetadata` off in monorepo packages that have no consumer for them; `ae-missing-release-tag` and `ae-internal-missing-underscore` off where packages use no release tags; `api-extractor-quiet`'s success-line filter. The tool supports all of them; the packages choose not to use them.
- Considered and not built: an option to turn the R6 exemption off; no package wants upstream's behaviour, and the Tier 2 test lists the expected deltas.
- Considered and not built: our own `.d.ts` bundler (KTD5).
- Considered and not built: a `tsc` subprocess fallback beside the in-process program (KTD2).
- Considered and not built: a rollup idempotence law; a rollup is never fed back to the rollup.
- Considered and not built: a driver-import lint rule in the monorepo's family plugin (the former U16). Nobody asked for that check, and U2's import test already holds R10's no-driver-at-import property. A driver import that regresses on `main` would change this.
- Considered and not built: a committed per-package rollup consumer typecheck in the monorepo. `test:types` and `attw` already consume the types entry, KTD10's committed form lives in this repository's e2e app, and U18 records the per-package compile once (KTD17).
- Considered and not built: building the report and model from the bundled `.d.ts`. The per-file builder already models `export * as ns` as a namespace item (`packages/api-extractor/tests/front-end-namespaces.integration.test.ts`), and messages keep their source locations without a source-map step. A report that drifts from the rollup on a real package would change this.

#### Deferred to Follow-Up Work

- Moving other systemfsoftware repositories off upstream API Extractor; PR4 covers the monorepo only.

### Sources

- Upstream 7.60.2 schema, CLI and message ids: `@microsoft/api-extractor@7.60.2` `lib-commonjs/schemas/api-extractor.schema.json`, `lib-commonjs/cli/RunAction.js`, `lib-dts/api/ExtractorMessageId.d.ts`; it depends on `typescript` 6.0.3 exactly.
- Upstream exempts `unique symbol` constants from `ae-forgotten-export` (`lib-commonjs/enhancers/ValidationEnhancer.js`) and emits non-exported reached declarations in its rollup (`generators/DtsRollupGenerator.js`).
- TypeScript 7.1.0-beta (published 2026-10-20) exports `./sync`, `./async`, `./fs`, `./path`, `./ast*`, and no `./unstable/*`; `Program` gains `getDeclarationEmit` and `getDeclarationDiagnostics`.
- TypeScript 7.1.2 (published 2026-12-17T21:07Z) exports the same entry points; 7.0.2 exports them only under `./unstable/*`. This workspace's `minimumReleaseAge` is 4320 minutes (`docs/solutions/build-errors/dependency-pins-wait-out-minimum-release-age.md`).
- Monorepo `main` on 2026-12-20: the default `typescript` catalog is `^7.0.2` and the `typescript-api` catalog pins `~7.0.2` (lock 7.0.2), `effect` is `^4.1.4` in the default and `peers` catalogs (lock 4.1.4), and `@microsoft/api-extractor` is `^7.60.2` (its lock entry pulls `typescript@6.0.3`). `minimumReleaseAgeExclude` covers `@systemfsoftware/*`, `effect` and `@effect/*`. Twelve packages carry `api-extractor.json`, and every `build` is `tsdown && pnpm api:check`.
- Monorepo learnings: `docs/solutions/build-errors/exports-types-rollup-drift.md` (build writes every file `exports.types` names) and `docs/solutions/build-errors/api-extractor-bump-rewrites-api-reports.md` (regenerate reports, choose each intent's bump from the packed tarball).
- Report follow-up from PR #69: warnings on a member of an enum nested in a namespace are keyed `E.A`, not `Ns.E.A` (`enumLinesOf` in `packages/api-extractor/src/output/api-report.ts`).
- `@systemfsoftware/rolldown-plugin-dts` 0.30.3 bundles declaration files, peers `rolldown` `^1.2.0` and `typescript` `~7.1.0-0`; rolldown 1.3.3 is pinned.
- Effect 4 declares string-literal type ids: `effect/dist/Schema.d.ts` `declare const TypeId = "~effect/Schema/Schema"`.
- TS2527/TS4023 on unexported computed keys in declaration emit: microsoft/TypeScript#64812 (open).
- The monorepo's `export * as Ns` limitation: `packages/effect-cell-types/tsdown.config.ts` in `systemfsoftware/systemfsoftware`; `customConditions` reason: `docs/solutions/build-errors/exports-types-rollup-drift.md` there.
- Current code: `ae-forgotten-export` in `packages/api-extractor/src/front-end/resolve-messages.ts` (`scanOf` never visits property keys); `.d.ts` entry points already pass through emit unchanged (`oxc-isolated-emitter.ts`, `typescript-7-compiler.ts`); `oxc-parser` is value-imported at module load by `declaration-graph.ts`, `resolve-messages.ts`, `build-model.ts`, `canonical-type-text.ts` and `type-expr-of.ts`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One scoped TypeScript program handle per run, opened by the blueprint.** `typescript-program.handle.ts` is the only module that loads `typescript/async`; it owns the API, snapshot, program and checker, and the blueprint opens it in the run's scope and passes it to the cells that read it. (pack: cell-architecture, handles-are-scoped-values.md; pack: cell-architecture, scopes-close-at-the-run-edge.md)
- KTD2. **In-process declaration emit replaces the `tsc` subprocess.** The TypeScript emitter delegates to the handle's `getDeclarationDiagnostics` and `getDeclarationEmit` and is renamed `typescript-declaration-emitter.ts`. `oxc-parser` and `oxc-transform` load inside their adapters' layers, and the five front-end modules that parse take the parser from a `DeclarationParser` service. (pack: effect-architecture, adapters-load-their-driver-when-their-layer-builds.md; pack: effect-architecture, adapters-are-named-for-their-driver.md)
- KTD3. **TypeScript is pinned exactly in the catalog, with no peer exception once the pin is stable.** The prerelease pins needed `peerDependencyRules.allowedVersions` because tsdown's `^5 || ^6 || ^7` excludes prereleases; U17 pins stable 7.1.2 and deletes that exception. The published peer range `>=7.1.0-beta <8` stays, because it already admits every 7.1 release.
- KTD4. **R6 is decided from the program, not from names.** The heritage case asks the checker for construct signatures on the declaration's type and checks every reference sits in an `extends` clause; the key case asks for a `unique symbol` or single literal type and checks every reference sits in a computed property name or its `typeof` query. `scanOf` is extended to visit computed keys and `typeof` operands on property, method and index signatures.
- KTD5. **The org's declaration-bundler fork lowers namespaces; this repo only trims.** The rollup adapter runs `rolldown` with `@systemfsoftware/rolldown-plugin-dts` 0.30.3 in `dtsOnly` mode over each entry point's declarations, in memory, with `bundledPackages` as the inline set and every other bare specifier external. The driver stays behind the bundler adapter. The driver, not this repo, owns the lowering of `export * as Ns from './m.js'` (and the `import * as Ns from './m.js'; export { Ns }` form): it keeps every meaning of a merged member inside the namespace (`export import Member = Local`), so a class and its merged interface, or a generic function and its interface, both survive under `Ns`. This repository adds no sentinel re-exports and never rewrites the lowered namespace; it consumes the fork's output as published. `release-trimming.ts` then does one thing: trim by release tag. It drops declarations and namespace members below each variant's release tag, drops an `export import` member whose every half is trimmed, drops an emptied namespace, drops helpers no retained declaration references, and reports `ae-incompatible-release-tags` instead of writing a dangling name. Rolldown's `$<n>` suffixes on unexported helpers are normalised where such a helper reaches a report through `includeForgottenExports`; exported names are never rewritten. The merged-declaration consumer corpus in U12 is the proof for the fork's lowering. U7 is built last, and if the fork's release is not on npm when U7 is reached, the run stops before U7 and reports.
- KTD6. **The four outputs are formatters the write phase calls.** `ApiModel` gains release tags, parsed TSDoc and canonical references, with `API_MODEL_SCHEMA_VERSION` bumped. The report, doc model and tsdoc metadata format from the model; the rollup formats from the trimmed bundle. Every JSON output goes through `canonicalJson`. (pack: cell-architecture, presentation-is-a-formatter-the-write-phase-calls.md)
- KTD7. **Whether the report changed is decided before the write phase.** `report-outcome.workflow.ts` takes the new report text, the committed text and `--local`, and returns a tagged `Unchanged`, `Changed` or `New` outcome; the write cell acts on it with no branching of its own.
- KTD8. **TSDoc uses `@microsoft/tsdoc` and `@microsoft/tsdoc-config`.** `tsdoc.json` beside the config is loaded, with upstream's AEDoc tags as the base.
- KTD9. **Differential proof runs in two tiers, in the e2e app.** Upstream compiles with TypeScript 6.0.3, so raw-source comparison mixes compiler print changes with extractor bugs. Tier 1 feeds both tools the same pre-emitted `.d.ts` of non-Effect fixtures and requires equal outputs. Tier 2 runs both on Effect fixtures and allows only R6 deltas. Both run upstream on real files, so they live in `apps/api-extractor-e2e`. (pack: testing, io-runs-in-microvms-never-on-the-host.md; pack: e2e-testing, e2e-is-its-own-package-on-real-processes.md)
- KTD10. **Rollup correctness is a strict consumer that re-exports everything.** For each variant, a consumer program with `strict`, `declaration` and `skipLibCheck: false` re-exports every value and type the rollup exports and reports no diagnostics. Release-tag variants nest: public ⊆ beta ⊆ alpha ⊆ untrimmed. Cross-program assignability is not used, because each `unique symbol` declaration is a distinct type.
- KTD11. **Analysis resolves dependencies by their published types.** The handle opens the program with the package's own tsconfig, but resolves other packages without custom export conditions, so a workspace dependency's `.ts` source condition never becomes input. Packages need no `tsconfig.api.json`.
- KTD12. **The 19 message ids are a closed literal union.** Every per-id table is exhaustive over it, so a missing id fails typecheck.
- KTD13. **Graders change in their own PR.** The lint preset major and the lint tool versions it peers form PR1, per `SF-GATE-5` (`repos/constitution/CODING_STANDARDS.md`). This plan adds no lint rule: U2's import test holds R10's no-driver-at-import property.
- KTD14. **Pack enrolment keeps `ref: main`,** as `systemfsoftware/systemfsoftware` declares it.
- KTD15. **Monorepo packages give the extractor their source entry, and tsdown stops emitting declarations.** Each adopted config's `mainEntryPointFilePath` names the file its tsdown `entry` names, and `compiler.tsconfigFilePath` names its `tsconfig.build.json`. tsdown's `dts` is off, so the fork lowers each `export * as Ns` once (KTD5). Rejected: keeping tsdown's `dist/index.d.ts` as input, which leaves upstream `rolldown-plugin-dts`'s lowering in the published types and puts the fork's fix out of reach.
- KTD16. **The monorepo trial runs before PR5 releases.** U18 installs PR5's packed build into a scratch checkout of the monorepo and runs U14's configuration on every package. Defects then land in PR5 with a fixture here, not as a string of patch releases. The trial runs builds and `api-extractor run` only; test suites stay on CI (`SF-WRK-4`).
- KTD17. **Adoption adds no monorepo check.** The monorepo proves adoption with checks it already runs: `api:check` inside `build`, `attw`, and `test:types` where a package has one. KTD10's strict-consumer compile runs once per package in U18 as recorded evidence; its committed form stays in this repository's e2e app.
- KTD18. **The monorepo's toolchain floor moves inside PR4.** TypeScript 7.1 and an `effect` this package's peer accepts land with the adoption (U20), skipping any part a dependency PR already put on `main`. The monorepo's release-age window does not hold `effect` or `@systemfsoftware/*`, and TypeScript 7.1.2 is already past it.

### High-Level Technical Design

The run is a blueprint composing four cells; workflows decide, the write cell formats and writes.

```mermaid
flowchart LR
  CLI[run / init] --> BP[extract-package.blueprint]
  BP -->|opens| H[(typescript-program.handle)]
  BP --> L[load-extraction-input.cell]
  L -->|ExtractionSpec| E[emit-declarations.cell]
  E -->|Declarations| X[extract-surface.cell]
  X -->|model, messages, rollups, report outcome| W[write-artifacts.cell]
  H -.-> E
  H -.-> X
  X --- BM[build-model.workflow]
  X --- RM[resolve-messages.workflow]
  X --- RO[report-outcome.workflow]
  X --- RB[rolldown-rollup adapter + trimmer]
  W --- F[report, rollup, doc model, tsdoc metadata formatters]
  W --> AW[artifact-writer.service]
```

R6's decision for one referenced, non-exported declaration:

```mermaid
flowchart TD
  A[referenced non-exported declaration] --> B{every reference in an extends clause?}
  B -->|yes| C{type has construct signatures?}
  C -->|yes| OK[no message]
  B -->|no| D{type is unique symbol or one literal?}
  C -->|no| D
  D -->|yes| G{every reference a computed key or its typeof?}
  G -->|yes| OK
  D -->|no| MSG[ae-forgotten-export]
  G -->|no| MSG
```

### Output Structure

New or renamed files under `packages/api-extractor/src/` (existing schema, diff and verdict files stay):

```text
pipeline/extract-package.blueprint.ts
pipeline/load-extraction-input.cell.ts
pipeline/emit-declarations.cell.ts
pipeline/extract-surface.cell.ts
pipeline/write-artifacts.cell.ts
pipeline/report-outcome.workflow.ts
input/api-extractor-file.schema.ts
input/extraction-input.service.ts
input/node-extraction-input.ts
front-end/typescript-program.handle.ts
front-end/typescript-declaration-emitter.ts      (was typescript-7-compiler.ts)
front-end/declaration-parser.service.ts
front-end/oxc-declaration-parser.ts
front-end/build-model.workflow.ts                (was build-model.ts)
front-end/resolve-messages.workflow.ts           (was resolve-messages.ts)
output/rollup-bundler.service.ts
output/rolldown-rollup-bundler.ts
output/release-trimming.ts
output/api-report.ts
output/doc-model.ts
output/tsdoc-metadata.ts
output/artifact-writer.service.ts
output/node-artifact-writer.ts
cli/main.ts
```

`src/FrontEnd.ts` is removed; `src/mod.ts` exports `ApiModel`, `Verdict` and a new `Extractor` namespace over the blueprint.

### Assumptions

- TypeScript 7.1.2 keeps the `typescript/async` calls the program handle makes under `7.1.0-dev.20261202.1`. U17's CI confirms this first.
- The front end accepts a `.ts` `mainEntryPointFilePath` and emits its declarations in-process (KTD2). U18 confirms it on every monorepo package.
- A monorepo package that exports a memberless `export * as Ns` hits the fork's TS2304 case (this repository's `docs/solutions/logic-errors/dts-bundlers-flatten-namespace-merges.md`). U18 finds out whether any package does.

### Sequencing

PR1 lands first so PR2's code is written against the new preset. In PR2, U2 runs first because its repro can stop the plan, then U3 so every later test uses the in-memory harness, then U4 through U6 and U8 through U11, then U7 and the rollup half of U12 last, then the rest of U12 and U13. U7 builds on `@systemfsoftware/rolldown-plugin-dts` 0.30.3 behind the adapter and adds no workaround for the memberless `export * as Ns` case.

In PR5, U17 and U19 come first, then U18 runs against PR5's packed build, and U18's fixes join PR5 before it merges. PR4 starts once PR5's release is on npm: U20, then U14.

```mermaid
flowchart TB
  U17[U17 TypeScript 7.1.2 pin] --> U18
  U19[U19 namespaced enum warnings] --> U18
  U18[U18 trial on a scratch monorepo checkout] -->|defect| FIX[fixture + fix in PR5]
  FIX --> U18
  U18 -->|fork lowering defect| FORK[fix and release in the declaration-bundler fork]
  FORK --> U18
  U18 -->|all 12 packages clean| REL[PR5 merges, patch release on npm]
  REL --> U20[U20 monorepo toolchain floor]
  U20 --> U14[U14 adoption and workaround removal]
```

---

## Implementation Units

| U-ID | Title | Files touched | Depends on |
| --- | --- | --- | --- |
| U15 | Grader updates | `pnpm-workspace.yaml`, source files | none |
| U1 | TypeScript 7.1 and dependency refresh | `pnpm-workspace.yaml`, `package.json` files, `flake.lock` | U15 |
| U2 | Program handle, in-process emit, computed-key repro | `src/front-end/*` | U1 |
| U3 | In-memory test harness and public-name scrub | `tests/**`, `docs/**`, `README.md` | U2 |
| U4 | Extractor input | `src/input/*` | U3 |
| U5 | Model: release tags, TSDoc, canonical references | `src/model/api-model.schema.ts`, `src/front-end/build-model.workflow.ts` | U3 |
| U6 | All 19 messages and the Effect exemption | `src/front-end/resolve-messages.workflow.ts`, `analysis-message.schema.ts` | U5 |
| U7 | Rollup bundler and trimmer | `src/output/rollup-bundler.service.ts`, `rolldown-rollup-bundler.ts`, `release-trimming.ts` | U5, U6; fork release |
| U8 | Report formatter | `src/output/api-report.ts` | U5, U6 |
| U9 | Doc model and tsdoc metadata | `src/output/doc-model.ts`, `tsdoc-metadata.ts` | U5 |
| U10 | Cells, blueprint and writer | `src/pipeline/*`, `src/output/*writer*`, `src/mod.ts` | U4, U6, U7, U8, U9 |
| U11 | CLI | `src/cli/main.ts`, `package.json` | U10 |
| U12 | Differential and rollup proof | `apps/api-extractor-e2e/**` | U11, U7 |
| U13 | Docs, learning and release | `README.md`, `.changeset/*`, `docs/solutions/*` | U12 |
| U17 | TypeScript 7.1 stable | `pnpm-workspace.yaml`, `pnpm-lock.yaml` | U13 |
| U19 | Namespaced enum member warnings | `src/output/api-report.ts` | U13 |
| U18 | Monorepo trial run | fixtures and fixes where each defect lives | U17, U19 |
| U20 | Monorepo toolchain floor | (monorepo) `pnpm-workspace.yaml`, `pnpm-lock.yaml` | U18 released |
| U14 | Monorepo adoption and workaround removal | (monorepo) 12 packages, `packages/toolchain/tsdown-config` | U18 released, U20 |

Paths are relative to `packages/api-extractor/` unless they start at a repository root or say "(monorepo)".

### PR1: Graders in api-extractor-effect

Waits on: nothing.

### U15. Grader updates

- **Goal:** the lint preset and the lint tools it peers are current.
- **Requirements:** R9.
- **Dependencies:** none.
- **Files:** `pnpm-workspace.yaml` (`@systemfsoftware/oxlint-config-recommended` 9.x and the `oxlint`, `oxlint-tsgolint` and `@effect/tsgo` versions its peers declare), `packages/api-extractor/oxlint.config.ts` only for a config shape change, source files the new preset rejects.
- **Approach:** pin the lint tools to the preset's declared peers, not to npm latest. Fix code the preset rejects and never disable a rule. `.mergify.yml` keeps its existing approval condition for the merge queue.
- **Execution note:** prove the gate per `SF-GATE-5`: CI shows the new preset passing the clean tree, and the PR body shows one case it refuses.
- **Test expectation:** none -- grader change; CI's lint job and the recorded refusal are the proof.
- **Verification:** lint passes on CI and the merge queue still merges a reviewed PR.

### PR2: Upstream parity in api-extractor-effect

Waits on: PR1, merge order only. It is separate because `SF-GATE-5` keeps grader edits out of feature PRs.

### U1. TypeScript 7.1 and dependency refresh

- **Goal:** the workspace installs and builds on `typescript` `7.1.0-beta` with every other dependency at its latest compatible version.
- **Requirements:** R8, R9.
- **Dependencies:** U15.
- **Files:** `pnpm-workspace.yaml`, `package.json`, `packages/api-extractor/package.json`, `apps/api-extractor-e2e/package.json`, `apps/api-extractor-profile/package.json` if CI typechecks it, `pnpm-lock.yaml`, `flake.lock`.
- **Approach:**
  1. Pin `typescript` exactly `7.1.0-beta` and add the KTD3 exception.
  2. Bump `effect` and `@effect/platform-node` to 4.1.7, `@effect/tsgo` to 0.74.1 (keeping the override this repository's `docs/solutions/build-errors/tsgo-override-preserves-lint-preset.md` describes), `@microsoft/api-extractor` to 7.60.2, `@microsoft/tsdoc` to 0.17.1, `oxc-parser` and `oxc-transform` to 0.160.0, `tsdown` to 0.23.7, `turbo`, `vite`, `vitest`, `@types/node` and the `@systemfsoftware/*` packages.
  3. Add `rolldown` 1.3.x, `@microsoft/tsdoc-config` and, as a dev dependency, `@microsoft/api-extractor-model`; U7 adds `@systemfsoftware/rolldown-plugin-dts` 0.30.3.
  4. Update the family flake inputs.
- **Execution note:** packaging; prove it with install, typecheck and lint on CI.
- **Test expectation:** none -- dependency change; the existing suite on CI is the proof.
- **Verification:** CI's install, typecheck, lint and test jobs pass with the lockfile resolving `typescript@7.1.0-beta`.

### U2. Program handle, in-process emit, computed-key repro

- **Goal:** declaration emit and symbol resolution run in-process on one scoped program, no module loads a driver at import, and the computed-key failure is located.
- **Requirements:** R7, R8, R10.
- **Dependencies:** U1.
- **Files:** create `src/front-end/typescript-program.handle.ts`, `declaration-parser.service.ts`, `oxc-declaration-parser.ts`; rename `typescript-7-compiler.ts` to `typescript-declaration-emitter.ts`; modify `oxc-isolated-emitter.ts`, `declaration-emitter.service.ts`, `declaration-graph.ts`, `resolve-messages.ts`, `build-model.ts`, `canonical-type-text.ts`, `type-expr-of.ts`; tests in `tests/front-end-routing.integration.test.ts`, `tests/front-end-refusals.integration.test.ts`; fixture `tests/__fixtures__/computed-key-repro/`.
- **Approach:** per KTD1, KTD2 and KTD11. The emitter returns the same `Declarations` shape as today, so routing is unchanged, and `.d.ts` entry points keep passing through. Delete the temp-dir and `tsc` spawn code.
- **Execution note:** first build the reduced repro — a `unique symbol` and a string-literal `TypeId` declared in one module, used as a computed key on a type exported through a second module, with invented names. Run declaration emit on it, bundle it, and compile a consumer. If the consumer failure is in the package's own declaration emit, apply the stop condition.
- **Patterns to follow:** `Handle.make` and scoped handles in `@systemfsoftware/effect-cell-types`; the existing `CompilerEmitter` tag.
- **Test scenarios:**
  - A package that is not isolated-declarations-clean routes to the TypeScript emitter and yields declarations that typecheck as the existing fixtures' do.
  - A package with a type error yields `CompilerRejected` carrying the program's diagnostics.
  - Two entry points that share a module yield one shared declaration file.
  - A workspace dependency whose exports carry a source condition resolves to its declaration file, not its `.ts` source.
  - Importing the package entry loads none of `typescript`, `oxc-parser` or `oxc-transform` until a layer that needs them builds.
- **Verification:** the existing front-end features pass on 7.1, no source file references `typescript/unstable` or spawns a process, and the repro's outcome is recorded in the PR.

### U3. In-memory test harness and public-name scrub

- **Goal:** package tests touch no host file system, and public files name nothing non-public.
- **Requirements:** R9.
- **Dependencies:** U2.
- **Files:** `packages/api-extractor/tests/__fixtures__/upstream-messages.ts` and the package tests that write host temp dirs; `docs/plans/2026-10-10-1146-feat-effect-api-extractor-plan.md`, `docs/plans/2026-10-14-0214-feat-front-ends-plan.md`, `docs/solutions/build-errors/cold-ci-jobs-download-the-vendored-subtrees.md`; `README.md`.
- **Approach:**
  1. Package fixtures load through an in-memory file system that the handle (through `typescript/fs`) and the package reader accept. The upstream oracle, which runs upstream on real files, moves to `apps/api-extractor-e2e`. (pack: testing, io-runs-in-microvms-never-on-the-host.md)
  2. Replace internal review tools, model names and run ids in public docs with neutral wording. (pack: public-repository, names-are-public-or-placeholders.md)
  3. Fix the three README links to the missing `docs/front-ends.md`.
- **Execution note:** if `typescript/async` does not accept a virtual file system, the affected scenarios move to the e2e app.
- **Test expectation:** none -- relocates existing tests; their scenarios stay the same.
- **Verification:** no test under `packages/api-extractor/tests` writes outside memory, and a search of public files finds no non-public name.

### U4. Extractor input

- **Goal:** `api-extractor.json` and `tsdoc.json` decode into the run's extraction spec as upstream resolves them.
- **Requirements:** R1.
- **Dependencies:** U3.
- **Files:** create `src/input/api-extractor-file.schema.ts`, `extraction-input.service.ts`, `node-extraction-input.ts`; test `tests/extraction-input.integration.test.ts`; fixtures `tests/__fixtures__/config/`.
- **Approach:** the file's wire shape is the schema's encoded side (pack: schema-modelling, foreign-wire-shapes-are-the-encoded-side.md); decoding applies `extends` depth-first, expands tokens and fills upstream's defaults from `api-extractor-defaults.json`. `tsdoc.json` loads through `@microsoft/tsdoc-config` (KTD8). No config yields the exports-mode spec, one entry per subpath export.
- **Patterns to follow:** `package-source.schema.ts`, `read-package.ts`.
- **Test scenarios:**
  - A config that `extends` a base overrides `apiReport.enabled` and inherits the rest.
  - `<unscopedPackageName>` in `reportFileName` expands from a scoped package name.
  - An unknown top-level key is refused, naming the key.
  - A cycle in `extends` is refused, naming both files.
  - A `tsdoc.json` defining `@category` makes that tag known to the run.
  - No config file yields one entry per subpath export.
- **Verification:** each fixture resolves to the spec upstream's `ExtractorConfig.loadFile` reports for it (checked in U12's e2e run).

### U5. Model: release tags, TSDoc, canonical references

- **Goal:** the model carries what the report, doc model and release-tag messages need.
- **Requirements:** R2, R3, R4.
- **Dependencies:** U3.
- **Files:** `src/model/api-model.schema.ts`, rename `src/front-end/build-model.ts` to `build-model.workflow.ts`, `src/version.ts`; tests `tests/front-end-model.integration.test.ts`, `tests/serialise.integration.test.ts`.
- **Approach:** per KTD6 and KTD8. Bump `API_MODEL_SCHEMA_VERSION`. Verdict logic ignores the new fields, so the corpus is unchanged.
- **Test scenarios:**
  - A declaration tagged `@beta` carries the beta release tag; an untagged one carries none.
  - A `@param` block lands on that parameter's doc.
  - A class member's canonical reference matches upstream's string for the same fixture.
  - A model serialised at the old schema version is refused, naming the version.
- **Verification:** the existing fixtures serialise at the new version through `canonicalJson`.

### U6. All 19 messages and the Effect exemption

- **Goal:** messages match upstream on ordinary code and drop only R6's helpers on Effect code.
- **Requirements:** R4, R6.
- **Dependencies:** U5.
- **Files:** rename `src/front-end/resolve-messages.ts` to `resolve-messages.workflow.ts`; modify `src/front-end/analysis-message.schema.ts`; tests `tests/analysis-messages.integration.test.ts`, `src/front-end/__tests__/resolve-messages.workflow.property.test.ts`; fixtures `tests/__fixtures__/effect-helpers/`.
- **Approach:** add the 14 missing ids following upstream's `ValidationEnhancer`, `Collector` and TSDoc checks, with ids as KTD12's closed union. Extend `scanOf` and classify helpers per KTD4. `ae-undocumented` fires only when the report is enabled.
- **Test scenarios:**
  - Covers AE1. A heritage-only constructable `Foo_base` draws no message.
  - Covers AE2. A string-literal `TypeId` used only as a key and its `typeof` draws no message.
  - A `unique symbol` used only as a key draws no message.
  - Covers AE3. A helper also used as a parameter type draws `ae-forgotten-export`.
  - A non-exported const named `Foo_base` that is not constructable draws the message, so the name is never the test.
  - Each of the 19 ids fires on its upstream trigger fixture and matches upstream across the corpus, except for R6 exemptions.
  - Property: over generated modules where the generator records, per declaration, the positions it placed references in, a declaration is exempt exactly when the recorded positions are all exempt kinds and its declared form is one the generator built as constructable, `unique symbol` or literal. The oracle reads the generator's record, never the classifier. (pack: property-testing, oracles-are-independent-of-the-code-under-test.md)
- **Verification:** the upstream oracle passes for all 19 ids in U12.

### U7. Rollup bundler and trimmer

- **Goal:** each entry point's rollup variants are self-contained declaration files a strict consumer compiles against, with every merged declaration whole.
- **Requirements:** R3, R7.
- **Dependencies:** U5, U6.
- **Files:** create `src/output/rollup-bundler.service.ts`, `rolldown-rollup-bundler.ts`, `release-trimming.ts`; change `packages/api-extractor/package.json` from `rolldown-plugin-dts` to `@systemfsoftware/rolldown-plugin-dts`; test `tests/rollup.integration.test.ts`.
- **Approach:** per KTD5. The adapter loads rolldown and `@systemfsoftware/rolldown-plugin-dts` inside its layer and hands it each entry point's declarations; the driver stays behind the bundler service. This repository adds no sentinel re-exports and rewrites no lowered namespace: the fork lowers `export * as Ns` so every meaning of a merged member survives as `export import Member = Local` inside the namespace. `release-trimming.ts` is a pure module over the bundle's AST that only trims by release tag: it drops declarations and namespace members below the variant's tag, drops an `export import` member whose every half is trimmed, drops an emptied namespace, drops helpers no retained declaration references, and reports `ae-incompatible-release-tags` instead of a dangling name; its laws live in an in-source `import.meta.vitest` block. (pack: testing, tests-reach-only-the-published-surface.md)
- **Test scenarios:**
  - Covers AE1. `Foo_base` is declared before `Foo` in every variant.
  - Covers AE4. `Workflow.Workflow<C, D, E>` resolves in a consumer of every variant.
  - The adapter imports the fork and not `rolldown-plugin-dts`.
  - Two modules' `Foo_base` and `TypeId` become distinct bindings, each class extending its own.
  - A `@beta` namespace member is absent from the public variant's namespace and present in beta; a merged member whose every half is trimmed leaves no `export import` and no emptied namespace.
  - Covers AE6. A `@public` export naming an `@internal` type yields `ae-incompatible-release-tags`.
  - A `bundledPackages` dependency is inlined and other dependencies stay imports.
  - In-source law: for generated release-tag assignments, public ⊆ beta ⊆ alpha ⊆ untrimmed by exported names.
- **Verification:** KTD10's consumer compile passes for every fixture in U12, including every `export * as` shape listed there. U7 is built last; if the fork's release is not on npm, the run stops before this unit and reports.

### U8. Report formatter

- **Goal:** `.api.md` matches upstream byte for byte on the shared corpus.
- **Requirements:** R2.
- **Dependencies:** U5, U6.
- **Files:** create `src/output/api-report.ts`; test `tests/api-report.integration.test.ts`.
- **Approach:** follow upstream's `ApiReportGenerator` layout, ordering with `Order.String`. Variants apply `tagsToReport` and release-tag filtering; messages with `addToApiReportFile` become `// Warning:` lines where upstream places them.
- **Test scenarios:**
  - A fixture's complete report equals upstream's committed output for it.
  - The public variant omits a `@beta` export.
  - `includeForgottenExports` adds the forgotten declaration.
  - A message routed to the report appears above its declaration and does not fail the run, matching upstream.
- **Verification:** Tier 1 report equality in U12.

### U9. Doc model and tsdoc metadata

- **Goal:** `.api.json` loads in `@microsoft/api-extractor-model` and `tsdoc-metadata.json` has upstream's shape.
- **Requirements:** R3.
- **Dependencies:** U5.
- **Files:** create `src/output/doc-model.ts`, `tsdoc-metadata.ts`; test `tests/doc-model.integration.test.ts`.
- **Approach:** format from the extended model; honour `releaseTagsToTrim` and `projectFolderUrl`.
- **Test scenarios:**
  - The written `.api.json` loads with `ApiModel.loadPackage` and lists every exported item.
  - `releaseTagsToTrim: ["@internal"]` drops an internal item.
  - `tsdoc-metadata.json` names this package and its version.
- **Verification:** Tier 1 normalised `.api.json` equality in U12.

### U10. Cells, blueprint and writer

- **Goal:** one blueprint runs the pipeline and writes every enabled output.
- **Requirements:** R2, R10.
- **Dependencies:** U4, U6, U7, U8, U9.
- **Files:** create the `src/pipeline/` files, `src/output/artifact-writer.service.ts`, `node-artifact-writer.ts`; modify `src/mod.ts`; delete `src/FrontEnd.ts`; tests `tests/extract-package.integration.test.ts`, `src/pipeline/__tests__/report-outcome.workflow.property.test.ts`.
- **Approach:** compose the cells with the cell combinators (pack: cell-architecture, cells-compose-with-combinators.md). `extract-surface.cell` returns the model, messages, trimmed rollups and the KTD7 report outcome; `write-artifacts.cell` formats and writes in a straight line.
- **Test scenarios:**
  - Covers AE5. A changed report without `--local` fails and writes only the temp copy.
  - With `--local`, a changed report is copied to `reportFolder` and the run succeeds.
  - A message at `logLevel: error` fails the run; at `none` it is dropped.
  - Disabled outputs are not written.
  - The program handle closes when the run fails mid-pipeline.
  - Workflow law: each (committed, new, local) combination yields the outcome the command table states, tied to the command's fields. (pack: property-testing, workflow-properties-tie-each-decision-to-the-command.md)
- **Verification:** a run over a fixture package writes all four outputs through the in-memory writer.

### U11. CLI

- **Goal:** `api-extractor run` and `init` behave as upstream's.
- **Requirements:** R5.
- **Dependencies:** U10.
- **Files:** create `src/cli/main.ts`; modify `packages/api-extractor/package.json` (`bin.api-extractor`); test `apps/api-extractor-e2e/tests/cli.e2e.ts`.
- **Approach:** `effect/cli` (exported by `effect` 4.1.7) over the blueprint; exit 0 on success and 1 on an error or report change.
- **Test scenarios:**
  - `init` in an empty folder writes upstream's template and refuses to overwrite a config.
  - `run --config <path>` uses that file.
  - `run` on a package with an error-level message exits 1 and prints it with file and line.
- **Verification:** the CLI e2e feature passes on CI.

### U12. Differential and rollup proof

- **Goal:** parity and rollup correctness are shown against upstream and against consumers.
- **Requirements:** R2, R3, R4, R7.
- **Dependencies:** U11, U7. The rollup half runs with U7 last.
- **Files:** `apps/api-extractor-e2e/tests/upstream-parity.e2e.ts`, `apps/api-extractor-e2e/tests/rollup-consumer.e2e.ts`, fixtures under `apps/api-extractor-e2e/tests/__fixtures__/` (non-Effect corpus, Effect helpers, namespace trimming, collisions, `bundledPackages`), and the `export * as` corpus: interface+function with generics, defaults and overloads; type+const whose const type does not mention the type; class+namespace and enum+namespace; two modules each defining a merged `Config`; a namespaced barrel using `export *` and the `import * as X; export { X }` form; a half-`@public`/half-`@internal` merged pair and a fully-`@internal` pair; plus the computed-key repro's `Workflow` case; the upstream oracle moved from the package.
- **Approach:** per KTD9 and KTD10, running upstream 7.60.2 through `Extractor.invoke`; each rollup fixture's consumer is compiled with `strict`, `declaration` and `skipLibCheck: false` and re-exports every binding.
- **Test scenarios:**
  - Tier 1: every non-Effect fixture yields equal `.api.md`, equal message ids and symbols, and equal normalised `.api.json`.
  - Tier 2: on Effect fixtures, the only message deltas are R6 exemptions.
  - Each rollup variant of each fixture passes KTD10's consumer compile.
  - Covers AE4. The `export * as Ns` fixture passes the consumer compile with `Ns.Type` references.
  - Every `export * as` fixture uses its namespace in both type and value position: generics, defaults and overloads resolve; type+const keeps both meanings; class/namespace and enum/namespace members resolve from both sides; the two `Config` names stay distinct; the namespaced barrel resolves through both forms.
  - The public variant keeps a half-`@public` member's type half, drops its `@internal` value half, drops the fully-`@internal` pair, and has no TS2304 inside the rollup.
  - The computed-key repro's `Workflow` case passes the same consumer.
- **Verification:** both e2e features pass on CI.

### U13. Docs, learning and release

- **Goal:** the README, changelog and learnings describe what shipped, and 0.2.0 publishes.
- **Requirements:** R1–R10.
- **Dependencies:** U12.
- **Files:** `README.md`, `.changeset/<new>.md`, `docs/solutions/logic-errors/effect-helpers-are-not-forgotten-exports.md`.
- **Approach:** the README status table marks every output released and documents `run`, `init` and the R6 exemption. The changeset declares a `minor`. The learning records why upstream reports Effect helpers, the shape test that replaces it, and U2's computed-key finding; it records that U7 ships on `@systemfsoftware/rolldown-plugin-dts` 0.30.3, and that the merged-declaration consumer corpus is the proof.
- **Test expectation:** none -- documentation and release metadata.
- **Verification:** the Release workflow publishes 0.2.0 to npm after merge.

### PR5: TypeScript 7.1 stable and trial fixes in api-extractor-effect

Waits on: PR2, merge order only. It is separate because PR2 has already merged and released.

### U17. TypeScript 7.1 stable

- **Goal:** this repository installs, builds and tests on stable TypeScript 7.1 with no peer exception.
- **Requirements:** R8.
- **Dependencies:** U13.
- **Files:** `pnpm-workspace.yaml`, `pnpm-lock.yaml`, and any source file the new compiler rejects.
- **Approach:**
  1. Pin `typescript` to `7.1.2` in the catalog. It passes the 4320-minute window at 2026-12-20T21:07Z.
  2. Delete the `peerDependencyRules.allowedVersions` entry for tsdown (KTD3).
- **Execution note:** packaging; prove it with install, typecheck, lint and the suite on CI.
- **Test expectation:** none -- dependency change; the existing suite, including the e2e app's upstream differential and rollup-consumer features, is the proof.
- **Verification:** the lockfile resolves `typescript@7.1.2`, install reports no unmet peer for tsdown, and CI's jobs pass.

### U19. Namespaced enum member warnings

- **Goal:** a warning on a member of an enum nested in a namespace appears above that member in the report, as upstream places it.
- **Requirements:** R2, R4.
- **Dependencies:** U13.
- **Files:** `src/output/api-report.ts`, `tests/api-report.integration.test.ts`, a namespaced-enum fixture in `apps/api-extractor-e2e/tests/__fixtures__/`.
- **Approach:** `enumLinesOf` takes the qualified name that the class and interface renderers already receive, and looks up member warnings under it.
- **Patterns to follow:** the class renderer's `membersBodyOf(request)(qualifiedName)` call in the same file.
- **Test scenarios:**
  - Enum `E` inside namespace `Ns`, with a report-routed message on member `A`: the `// Warning:` line sits directly above `A` inside the enum block.
  - A top-level enum with a report-routed message on a member keeps its warning above that member.
  - Tier 1: the namespaced-enum fixture's report is byte-equal to upstream 7.60.2's in the e2e differential feature.
- **Verification:** the package test and the e2e differential pass on CI.

### U18. Monorepo trial run

- **Goal:** every monorepo package that configures API Extractor runs clean on PR5's build before PR5 releases.
- **Requirements:** R4, R6, R7, R11.
- **Dependencies:** U17, U19.
- **Files:** a reduced fixture per defect under `packages/api-extractor/tests/__fixtures__/` or `apps/api-extractor-e2e/tests/__fixtures__/`, the fix wherever the defect lives, and a `docs/solutions/` entry per R0.
- **Approach:**
  1. Pack PR5's build and install it into a scratch checkout of the monorepo's `main`, with the edits U20 and U14 specify applied there uncommitted (KTD16). U18 depends on their written steps, not on their delivery: U20 and U14 land those edits in the monorepo only after PR5 releases.
  2. For each of the 12 packages, run `build` and `attw`. Then compile KTD10's strict consumer against each package's rollup. `test:types` and every other test task stay on the monorepo's CI under U14.
  3. Reduce each failure to a fixture with invented names in this repository, then fix it in PR5.
  4. Fix a failure in the fork's namespace lowering in `systemfsoftware/rolldown-plugin-dts`, release it, and bump the pin here (KTD5).
  5. Write a per-package outcome table (package, each step's result, consumer compile result) into PR5's body.
- **Execution note:** each defect starts as a failing fixture. The trial runs only builds, `attw` and the consumer compile locally; no test suite, `test:types` included, runs on a shared host (`SF-WRK-4`).
- **Test scenarios:**
  - For each defect found, its reduced fixture fails on the pre-fix build with the trial's symptom (message, diagnostic or crash) and passes after the fix.
  - If a package exports a memberless `export * as Ns`, a fixture of that shape passes the strict-consumer compile against the fork release PR5 pins.
  - If a workspace dependency's source condition reaches the program, a fixture shows it resolving to the dependency's declaration file instead (KTD11).
  - If an Effect service class reaches the oxc emitter, a fixture shows it routed to the TypeScript emitter (this repository's `docs/solutions/build-errors/oxc-transform-refuses-effect-service-classes.md`).
- **Verification:** the final PR5 build passes every step on all 12 packages, and PR5's body carries the table.

### PR4: Adoption in systemfsoftware/systemfsoftware

Waits on: PR5, needed before this group can start, because it installs PR5's release of `@systemfsoftware/api-extractor` from npm. It is separate because it changes another repository.

### U20. Monorepo toolchain floor

- **Goal:** the monorepo resolves TypeScript 7.1 and an `effect` release this package's peers accept.
- **Requirements:** R11.
- **Dependencies:** U18 released.
- **Files (monorepo):** `pnpm-workspace.yaml` (every `typescript` catalog entry, `effect` in the default and `peers` catalogs), `pnpm-lock.yaml`, and any source file the new compiler rejects.
- **Approach:** per KTD18. Move every `typescript` catalog entry (the default `^7.0.2` and `typescript-api`'s `~7.0.2`) to 7.1.2 or later, keeping each entry's range operator, and `effect` to the newest 4.x release, then fix the code the new compiler rejects without loosening any check.
- **Execution note:** packaging; the monorepo's CI is the proof.
- **Test expectation:** none -- dependency change; the monorepo's existing typecheck, lint and test jobs are the proof.
- **Verification:** the lockfile resolves TypeScript 7.1.x and `effect` at or above this package's `^4.1.7` peer, and the monorepo's CI passes.

### U14. Monorepo adoption and workaround removal

- **Goal:** every monorepo package checks its API and ships rollups with this tool, with no setting left that exists only because upstream could not handle it.
- **Requirements:** R11, R12.
- **Dependencies:** U18 released, U20.
- **Files (monorepo):** `pnpm-workspace.yaml` and `pnpm-lock.yaml`; `packages/toolchain/tsdown-config/src/api-extractor-quiet.js` and `packages/toolchain/tsdown-config/package.json`; each of the 12 packages' `api-extractor.json`, `tsconfig.api.json` (deleted), `tsdown.config.ts`, `package.json` and `etc/*.api.md`; changeset intents.
- **Approach:**
  1. Replace the `@microsoft/api-extractor` catalog entry and every dependency on it (the 12 packages, plus `tsdown-config`'s dev dependency and optional peer) with `@systemfsoftware/api-extractor` at PR5's release.
  2. Point `api-extractor-quiet` at the new bin, make its success-line filter match the new CLI's output, and make its missing-bin message name the new package.
  3. Apply KTD15 to all 12 configs and delete the 12 `tsconfig.api.json` files (KTD11).
  4. Enable `dtsRollup` in the 7 packages that disable it: `alchemy-stack-layer`, `effect-cell-types`, `effect-spec-runtime`, `effect-gherkin-spec`, `conformance-spec`, `differential-spec`, `effect-sim-kernel`.
  5. Point each package's `exports.types` at its rollup through its existing `customExports` hook, and delete `effect-cell-types`' comment explaining the disabled rollup.
  6. Set `differential-spec`'s `ae-forgotten-export` to `error`.
  7. Drop forced-apart untrimmed paths where a package publishes only one variant.
  8. Regenerate every `etc/*.api.md` with `api:update` after a cold build. The diff may hold only R6's removed forgotten-export warnings and report naming changes. Give each package an intent whose bump comes from its packed tarball (monorepo `docs/solutions/build-errors/api-extractor-bump-rewrites-api-reports.md`).
  9. For each workspace package that publishes an `exports` map but has no API Extractor config, find why. When the reason is upstream's handling of Effect declarations, that absence is a workaround: enrol the package (R12). Otherwise record the reason beside its `tsdown.config.ts`.
  10. Confirm the lockfile no longer holds `@microsoft/api-extractor` or `typescript@6.0.3`.
- **Patterns to follow:** monorepo `docs/solutions/build-errors/exports-types-rollup-drift.md`: `build` writes every file `exports.types` names.
- **Test expectation:** none -- configuration; the checks KTD17 names are the proof.
- **Verification:** every package's `build`, `attw` and `test:types` pass on the monorepo's `main`, and the Success Criteria search finds no remaining workaround.

---

## Verification Contract

| Gate | Command (inside `nix develop --command …`) | Applies to |
| --- | --- | --- |
| Install | `pnpm run bootstrap` | every unit in this repository |
| Typecheck | `pnpm typecheck` | all |
| Lint | `pnpm lint` (includes `dmmf-workflow(make-body-purity)`) | all |
| Tests | `pnpm test`, on CI only, never on a shared host | U2, U4–U12, U17–U19 |
| End-to-end | the `apps/api-extractor-e2e` tasks, on CI | U11, U12, U17, U19 |
| Package surface | the `attw` task (ESM-only profile) | U10, U11, U13, U17 |
| Release | the Release workflow on `main` publishes each changeset release: 0.2.0 for PR2, a patch for PR5 | U13, U18 |
| Trial | PR5's packed build on a scratch monorepo checkout: each package's `build` and `attw`, plus KTD10's consumer compile; no test suite | U18 |
| Monorepo | each package's `build`, `attw`, `test:types` and lint on its CI | U14, U20 |

Mutation testing runs on `main` only, per `AGENTS.md`.

## Definition of Done

- Every requirement R1–R12 holds, shown by the unit verifications on CI.
- PR1, PR2 and PR5 are merged through the merge queue, and their releases of `@systemfsoftware/api-extractor` are on npm.
- PR4 is merged, every adopted package's `build`, `attw` and `test:types` pass on the monorepo's `main`, and PR5's body shows a clean consumer compile for every package.
- No source file imports `typescript/unstable`, spawns a process, or loads a driver at module load, and U2's import test shows the last.
- Dead-end and experimental code from abandoned approaches is removed from every diff.
