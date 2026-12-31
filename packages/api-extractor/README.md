# @systemfsoftware/api-extractor

Beta rewrite of the API extractor on the TypeScript 7.1 checker. It checks and writes a
package's API report and the public declaration files its `package.json` `exports` names.

## Install

```sh
npm install @systemfsoftware/api-extractor@beta
```

`latest` is still the 0.x extractor; this beta is published under the `beta` dist-tag.

Node.js `>=26.0.0`. Its peers are `effect@^4.1.7` and `typescript@>=7.1.0-beta <8`.

## Staged build

The build is staged. Your bundler writes the raw declarations to a folder of their own
(for example `raw`), and then `api-extractor` reads that folder and writes the public
declaration files at the paths `package.json` `exports` names. It never rewrites its
input folder.

The command takes `--declarations <folder>` and optional `--tsconfig <file>` (default
`tsconfig.json`). For a package whose `package.json` declares:

```json
{
  "name": "@example/one-entry",
  "version": "1.0.0",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  }
}
```

with the bundler's raw declarations in `raw`, run:

```sh
./node_modules/.bin/api-extractor update --declarations raw --tsconfig tsconfig.json
./node_modules/.bin/api-extractor check --declarations raw --tsconfig tsconfig.json
```

`update` writes the report at `etc/<unscoped-package-name>.api.md` and the declaration
files that `exports` names. `check` checks that the report exists and matches the
extracted report, and writes the declaration files; it exits 1 when the report is
missing or differs.

Every typed entry in `exports` is read into one model. A package with several entry
points writes one shared declaration file and one declaration file per entry, and its
report has a section per entry.

`declare module` and `declare global` blocks reachable from the public API are kept in
the report and in the declaration files. A `declare module` block with a relative
specifier, such as `declare module "./model.js"`, is refused with an error: a report and
a rollup are single files, and no relative module file ships beside them.

A type reachable from the public API that its entry point does not export is an error:
the command prints the missing export, exits 1, and writes nothing.

## Library

The package also exposes the extraction functions and their error and request types:

```ts
import {
  extractOutputs,
  extractReport,
  extractRollup,
} from "@systemfsoftware/api-extractor";
```

`extractReport` returns the report text, `extractRollup` returns one release-tag variant
(`untrimmed`, `alpha`, `beta` or `public`), and `extractOutputs` returns the report, all
four rollups and the public declaration files. Each takes a request with
`projectFolder`, `tsconfigFilePath`, optional `entryPoint`, `packageName`,
`declarationsFolder`, and for `extractRollup` the `variant` and `omitTrimmingComments`.
They return an `Effect` that needs `FileSystem.FileSystem`.

## Not in this beta

- The doc model (`.api.json`).
- `tsdoc-metadata.json`.
- The semver verdict between two API versions.
- `api-extractor.json`: there is no configuration file, paths come from `package.json`
  `exports` and the command flags.

## License

Apache-2.0. See [LICENSE](https://github.com/systemfsoftware/api-extractor-effect/blob/main/LICENSE).
