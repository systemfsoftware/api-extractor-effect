# api-extractor-effect

[![CI](https://img.shields.io/github/actions/workflow/status/systemfsoftware/api-extractor-effect/ci.yml?branch=main&label=CI)](https://github.com/systemfsoftware/api-extractor-effect/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

`@systemfsoftware/api-extractor` reads a TypeScript package's public API, writes the same four outputs as Microsoft's API Extractor from an unchanged `api-extractor.json`, compares two versions of the API, and tells you the semver bump the change needs. It understands Effect: adding a tagged error to the `E` channel of a function that returns an `Effect` is a major bump, because callers must now handle the new error. Every output is byte-identical across locales, time zones and hosts.

## Example

### The change

A package adds a failure to one function:

```diff
+export class Timeout { readonly _tag = 'Timeout' }
-export declare const loadUser: (id: string) => Effect.Effect<User, NotFound>
+export declare const loadUser: (id: string) => Effect.Effect<User, NotFound | Timeout>
```

### Judge both versions

Read both versions of the package and judge them:

```ts
import { NodeServices } from "@effect/platform-node";
import { FrontEnd, Verdict } from "@systemfsoftware/api-extractor";
import { Effect, Layer } from "effect";

const emitters = Layer.mergeAll(
  FrontEnd.isolatedEmitterLayer,
  FrontEnd.compilerEmitterLayer,
).pipe(Layer.provideMerge(NodeServices.layer));

const modelOf = (packageRoot: string) =>
  FrontEnd.readPackage({ packageRoot }).pipe(
    Effect.flatMap(FrontEnd.analyse),
    Effect.map((analysis) => analysis.model),
  );

const program = Effect.gen(function* () {
  const before = yield* modelOf("before/my-lib");
  const after = yield* modelOf("after/my-lib");
  process.stdout.write(yield* Verdict.cell.run({ before, after }));
}).pipe(Effect.provide(emitters));

await Effect.runPromise(program);
```

### The verdict document

The output is canonical JSON, here from a package whose `package.json` exports `./src/mod.ts` under the `@systemfsoftware/source` condition:

```json
{
  "_tag": "Verdict",
  "bump": "major",
  "corpusVersion": "1.1.0",
  "declarations": {
    "after": "oxc-transform@0.150.0",
    "before": "oxc-transform@0.150.0"
  },
  "engine": "@systemfsoftware/api-extractor@0.1.0",
  "findings": [
    {
      "bump": "major",
      "locations": [".:loadUser/returns/E"],
      "next_action": "Declare a major bump: callers must now handle the new error, or remove it from the error channel.",
      "reason_code": "E_WIDENED",
      "rule_id": "e-widened-out"
    },
    {
      "bump": "minor",
      "locations": [".:Timeout"],
      "next_action": "Declare at least a minor bump.",
      "reason_code": "EXPORT_ADDED",
      "rule_id": "export-added"
    }
  ],
  "schemaVersion": 1
}
```

## Install

```sh
pnpm add @systemfsoftware/api-extractor effect
```

The package needs Node 22.12 or later, Node 24.x, or Node 26 and later. Its peer dependency, `effect@^4.1.2`, comes from your project: the package declares it but does not install it, so one copy is shared with the rest of your project.

## The verdict

`bump` is `none`, `patch`, `minor` or `major`. Each finding names the rule that fired, a reason code, the bump it needs, what to do next, and the places in the model it applies to. A model that does not decode fails the cell with `SurfaceRejected`, and a rule corpus in which two rules match the same change fails it with `RuleCorpusRejected`. The decision itself, `Verdict.judge`, is a pure `effect-cell-types` workflow over decoded values.

Rules are data. [`corpus.v1.json`](packages/api-extractor/src/rules/corpus.v1.json) holds 61 rules over 33 kinds of change; each maps a kind, its position (`in`, `out`, `both`), its Effect channel and its direction (`widened`, `narrowed`, `changed`) to a bump. The most specific matching rule wins, and a change no rule covers is reported as major `UNCLASSIFIED_CHANGE`.

| Change to a function                           | Reason code           | Bump  |
| ---------------------------------------------- | --------------------- | ----- |
| A tagged error joins the returned `E` channel  | `E_WIDENED`           | major |
| A tagged error leaves the returned `E` channel | `E_TAG_REMOVED`       | major |
| The `E` channel of a parameter widens          | `E_WIDENED_IN_INPUT`  | minor |
| The `E` channel of a parameter narrows         | `E_NARROWED_IN_INPUT` | major |

A removed tag is major because a caller's `catchTag` for that tag stops compiling.

## Reading a package's API

`FrontEnd.readPackage` finds a package's entry points through the `@systemfsoftware/source` export condition, and `FrontEnd.analyse` builds the API model from the declarations. It emits them on a fast path with `oxc-transform`'s isolated declarations, and falls back to the TypeScript 7 compiler when a package's exports are not annotated. Both routes give the same model apart from the producer stamp. The entry-point rules, the two routes and every refusal are in the [front-end plan](docs/plans/2026-10-14-0214-feat-front-ends-plan.md).

## Extracting a package

The CLI reads the package's `api-extractor.json` (or its defaults) and writes the API report,
the declaration rollups, the doc model and `tsdoc-metadata.json`:

```sh
pnpm exec api-extractor init          # write the default api-extractor.json
pnpm exec api-extractor run           # extract with that configuration
pnpm exec api-extractor run --local   # write every artifact even when the report is unchanged
```

`run` takes a folder and `--config <path>`; without them it uses the current directory and its
`api-extractor.json`. The report is compared with the committed file before anything is written:
an unchanged report is left alone, a changed one is replaced, and a missing one is created.
Rollups are bundled by rolldown's declaration plugin and trimmed by release tag into the
untrimmed, alpha, beta and public variants the configuration names. The same pipeline is
available in-process as `FrontEnd.extractPackage`.

Two upstream `ae-forgotten-export` behaviours are deliberately different. Effect's class
factories emit `declare const Foo_base` helpers and Effect 4 declares string-literal `TypeId`
constants used as computed keys; both are exempt when the reference resolves to a helper the
declaration itself emits, or to a `unique symbol`/literal constant used as a computed key — a
shape test, not a name match. Every other reference that is not exported still reports.

## Status

| Part                                                                                                                      | State             |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Versioned model, canonical serialiser, diff, rule corpus and verdict                                                      | released          |
| Front-ends: isolated-declarations fast path, TypeScript 7 compiler fallback, model builder, analysis messages             | released in 0.1.0 |
| Report, doc model, tsdoc metadata and trimmed rollups, with a differential test against `@microsoft/api-extractor` 7.60.2 | released in 0.2.0 |
| `api-extractor run` and `api-extractor init`                                                                              | released in 0.2.0 |
| Benchmark, changeset-bump check                                                                                           | planned           |

The design and its requirements are in [`docs/plans/2026-10-10-1146-feat-effect-api-extractor-plan.md`](docs/plans/2026-10-10-1146-feat-effect-api-extractor-plan.md).

## Repository

| Path                                                       | What it is                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [`packages/api-extractor`](packages/api-extractor)         | `@systemfsoftware/api-extractor`, the library                                                                   |
| [`apps/api-extractor-e2e`](apps/api-extractor-e2e)         | Private. Checks that the library's outputs are byte-identical across locales and hosts                          |
| [`apps/api-extractor-profile`](apps/api-extractor-profile) | Private. Reproduces the per-phase profile behind the fast-path choice, kept in [`docs/profiles`](docs/profiles) |

## FAQ

**`Cannot find native binding` when importing the package.**
`oxc-parser` and `oxc-transform` load their native bindings when the package is imported. Install with optional dependencies, on a platform they ship for.

**`CompilerRejected` for a package that needs the fallback.**
The fallback runs TypeScript 7's native compiler, which the `typescript` package installs for the host platform as an optional dependency. Without it, every package that needs the fallback is refused, and the diagnostic names the missing platform package.

**`NoSourceEntry`.**
No export of the package has an `@systemfsoftware/source` condition that names a source file. Pass another condition, for example `FrontEnd.readPackage({ packageRoot, sourceCondition: 'types' })`.

**`UnsupportedDeclaration`.**
The package's declarations contain a construct the model cannot hold. The error names the file and the construct; the causes are the `refuse` calls in [`front-end-error.schema.ts`](packages/api-extractor/src/front-end/front-end-error.schema.ts).

**`SurfaceRejected` from `Verdict.cell.run`.**
One of the two models does not decode as an API model. Produce models with `FrontEnd.analyse`, or check them against `ApiModel.decode`.

## Documentation

- [docs/plans](docs/plans): the design, its requirements and the front-end rules
- [docs/profiles](docs/profiles): the per-phase profile behind the fast path
- [CONTRIBUTING.md](CONTRIBUTING.md): development setup, checks and provenance

## Contributing

Development setup and checks: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0. See [LICENSE](LICENSE). The behaviour is checked against `@microsoft/api-extractor` 7.59.1, whose MIT notice is reproduced in [NOTICE](NOTICE).
