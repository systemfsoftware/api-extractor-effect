# api-extractor-effect

[![CI](https://img.shields.io/github/actions/workflow/status/systemfsoftware/api-extractor-effect/ci.yml?branch=main&label=CI)](https://github.com/systemfsoftware/api-extractor-effect/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@systemfsoftware/api-extractor)](https://www.npmjs.com/package/@systemfsoftware/api-extractor)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

This repository publishes `@systemfsoftware/api-extractor`. It reads a TypeScript package's public API and writes the API report, the declaration rollups, the doc model and `tsdoc-metadata.json` from an unchanged `api-extractor.json`. It also names the semver bump between two versions of that API, and it understands Effect: adding a tagged error to the `E` channel of a returned `Effect` is a major bump, because callers have to handle the new error.

## Packages

| Package | What it is |
| --- | --- |
| [`@systemfsoftware/api-extractor`](packages/api-extractor) | The published library and the `api-extractor` command. Install, quick start, the verdict and the CLI are in [its README](packages/api-extractor/README.md). |
| [`api-extractor-e2e`](apps/api-extractor-e2e) | Not published. Runs the built CLI end to end, compares its outputs with `@microsoft/api-extractor`, and checks that its declaration rollups compile for a consumer. |
| [`api-extractor-profile`](apps/api-extractor-profile) | Not published. Records the per-phase timings behind the fast-path choice, kept in [`docs/profiles`](docs/profiles). |

## Status

0.2.0 is the current release on npm. It ships `api-extractor run` and `api-extractor init`, writes all four outputs, and trims rollups by release tag. Its API model schema version is 5, which adds each item's source anchor and `@stability` value (on top of version 4's release tags and parsed TSDoc), the package's `exports`/`imports` map entries, per-message anchors, the anchor base and the analysis coverage; 0.1.1 shipped version 2.

The outputs are compared in this repository against `@microsoft/api-extractor` 7.60.1.

> [!NOTE]
> A benchmark in CI, and a check that a changeset matches the verdict, are not built yet.

## Documentation

- [Design and requirements](docs/plans/2026-10-10-1146-feat-effect-api-extractor-plan.md)
- [Front-end rules](docs/plans/2026-10-14-0214-feat-front-ends-plan.md)
- [Upstream parity plan](docs/plans/2026-11-28-1322-feat-upstream-parity-plan.md)
- [Per-phase profiles](docs/profiles)

Questions and bugs go to [the issue tracker](https://github.com/systemfsoftware/api-extractor-effect/issues).

## Contributing

Development setup and checks: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
