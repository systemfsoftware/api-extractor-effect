# api-extractor-effect

[![CI](https://img.shields.io/github/actions/workflow/status/systemfsoftware/api-extractor-effect/ci.yml?branch=main&label=CI)](https://github.com/systemfsoftware/api-extractor-effect/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@systemfsoftware/api-extractor)](https://www.npmjs.com/package/@systemfsoftware/api-extractor)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

This repository publishes `@systemfsoftware/api-extractor`, a public API report and
declaration rollup writer built on the TypeScript 7.1 checker. The `beta` branch carries
the rewritten extractor and releases its 1.0 prereleases; `main` keeps the 0.x extractor
until the rewrite lands there.

## Packages

| Package | What it is |
| --- | --- |
| [`@systemfsoftware/api-extractor`](packages/api-extractor) | The published library and the `api-extractor` command. Install, staged build and commands are in [its README](packages/api-extractor/README.md). |
| [`api-extractor-next-cutting-core`](packages/api-extractor-next-cutting-core) | Private Bend core for the cutting rules. |
| [`api-extractor-next-naming-core`](packages/api-extractor-next-naming-core) | Private Bend core for the naming rules. |
| [`api-extractor-next-trimming-core`](packages/api-extractor-next-trimming-core) | Private Bend core for release-tag trimming and reachability. |

The private core packages are compiled from Bend and bundled into the published tarball;
they are never published themselves.

## Documentation

- [Package README](packages/api-extractor/README.md)
- [Design and requirements](docs/plans/2026-10-10-1146-feat-effect-api-extractor-plan.md)
- [Microsoft API Extractor gaps](docs/microsoft-gaps.md)
- [Contributing](CONTRIBUTING.md)

Questions and bugs go to [the issue tracker](https://github.com/systemfsoftware/api-extractor-effect/issues).

## License

Apache-2.0. See [LICENSE](LICENSE).
