# Contributing

## Development setup

`nix develop` provides the dev shell. `@systemfsoftware` packages come from npm like any other dependency; `pnpm-lock.yaml` holds the exact versions.

Run the checks through the dev shell:

```sh
nix develop --command pnpm run bootstrap
nix develop --command pnpm test
nix develop --command pnpm lint
nix develop --command pnpm typecheck
```

`bootstrap` installs inside the pnpm-release-management sandbox.

## Provenance

This repository is Apache-2.0-licensed. The behaviour oracle is `@microsoft/api-extractor`
7.59.1 (`microsoft/rushstack` `apps/api-extractor` at
`bc4cd29cc4984cef267437565bf681582948285e`), used as a test oracle; no notice or licence
from it is reproduced. A file derived from upstream, or from systemfsoftware PR #552,
names its origin (repository, path and commit) in a header comment. No file in the
current tree is derived from either.
