# @systemfsoftware/api-extractor

## 1.0.0-beta.2

### Patch Changes

- The API report prints a class's generated heritage base declaration, identified by the TypeScript checker's constructability and the class `extends` edge instead of the base's name.

## 1.0.0-beta.1

### Patch Changes

- `--version` prints the package version instead of `0.0.0`.

## 1.0.0-beta.0

### Major Changes

- Rewrite @systemfsoftware/api-extractor as a beta on the TypeScript 7.1 checker. The package now provides the api-extractor check and update commands and its library: they read raw declarations a bundler writes to a folder of their own and write the API report at etc/<package>.api.md and the public declaration files package.json exports names. It handles several entry points, keeps declare module and declare global blocks, and fails on a missing export. It requires Node.js 26 or later. Not yet included: the doc model, tsdoc-metadata.json, the semver verdict and api-extractor.json.

### Minor Changes

- Require Node.js 26 or later. The package now declares `engines.node` as `>=26.0.0`, the line the workspace tests on.

## 0.2.4

### Patch Changes

- Move the package's test suites out of the library into private test packages; the published package's exports and runtime behaviour are unchanged.

- Upgrade `oxc-parser` and `oxc-transform` to 0.164.

- Align `api-extractor init` and configuration decoding with `@microsoft/api-extractor` 7.61.2. The 7.61 `trimUnusedImports` setting is accepted when omitted or false; setting it to true is refused because this version does not support it.

## 0.2.3

### Patch Changes

- Builds on `@effect/platform-node` 4.2.1.

- Releases are versioned by pnpm from this version on. The published code is unchanged.

- Close remaining upstream parity gaps in CLI configuration defaults, message reporting and resolution, API report rendering, doc model output, TSDoc metadata and rollup trimming.

- Match upstream API Extractor message text and symbols for extractor diagnostics, parse `{@inheritDoc}` with the configured TSDoc parser, and report `ae-unresolved-import-path` on qualified inline imports the rollup cannot resolve.

## 0.2.2

Ship the upstream-parity closure: TSDoc parser messages and compiler diagnostics are routed with extractor messages through the configured reporting tables, `ae-forgotten-export` exemptions use the TypeScript checker for constructable helpers and computed-key constants, the CLI implements upstream `run` and `init` flags, help, usage, output and exit behavior, and the compiler `skipLibCheck` and `testMode` settings are honored. Also use TypeScript 7.1 stable and fix the monorepo trial defects: external rollup imports stay imports, namespace re-exports render as alias lists, external re-exports and report imports render upstream-style, automatic `@types` load for the program, report-routed messages do not fail a run, namespaced enum member warnings sit above their member, and `API_MODEL_SCHEMA_VERSION` is 5 (older schema versions are refused).

## 0.2.1

Mutation testing runs nightly and by manual dispatch on `main` through systemfsoftware's reusable
mutation workflow. The package keeps its mutated set (`src/**/*.workflow.ts` and `src/**/*.schema.ts`)
and its 100% thresholds, and the lane reports the score per package.

Adds the package README.

Relicensed under Apache-2.0.

## 0.2.0

Depends on published @systemfsoftware packages by caret range, so the package installs from npm.

Supports Node 22.12 or later, Node 24 and Node 26; Node 25 is no longer supported.

Publishes with public access and npm provenance.

Extract packages the way upstream API Extractor does: `api-extractor run` and
`api-extractor init` read an unchanged `api-extractor.json` and write the API report, the doc model,
`tsdoc-metadata.json` and release-tag-trimmed declaration rollups. The pipeline is composed of cells
over one declaration set, rolls the report decision into `Unchanged`, `Changed` or `New` before
writing, and reports all 19 `ae-*` messages. Effect's `_base` helpers and computed-key `TypeId`
constants no longer draw `ae-forgotten-export`; a heritage-only constructable base and a
unique-symbol or literal computed key are exempt by shape.

## 0.1.1

Requires Effect ^4.1.2.

## 0.1.0

Add the `FrontEnd` namespace. It reads a package and emits its declarations two ways behind one emitter port: on the isolated-declarations fast path (oxc-transform), or through the TypeScript 7 compiler when a package's exports are not annotated. One syntactic builder turns those declarations into the versioned API model, and a syntactic resolver reports five api-extractor analysis messages. Both routes produce the same model apart from its producer stamp, which names the emitter that ran.

The package now installs `typescript` 7, `oxc-parser`, `oxc-transform` and `@microsoft/tsdoc` as runtime dependencies, which the front-ends use. No change to the published package.
