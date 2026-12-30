# Microsoft API Extractor gaps

Each case was run with the repository's installed `@microsoft/api-extractor` 7.61.2 (bundled TypeScript 6.0.3). `microsoft/` holds its unedited output; `expected/` holds only the files where the output is wrong. `microsoft/messages.txt` is the CLI's console output with ANSI color sequences stripped; record new cases with `NO_COLOR=1` or strip the escape sequences before writing the file.

| Case | Family | Issue | Fault |
| --- | --- | --- | --- |
| [g1-namespace-members](g1-namespace-members/case.md) | G1 | 2145, 2798, 5336, 4807, 1148, 6193, 3127, 1600 | namespace members missing from report and rollup |
| [g2-exports-subpaths](g2-exports-subpaths/case.md) | G2 | 3557, 664, 1596 | `exports` subpaths get no report or rollup |
| [g2-anonymous-default-class](g2-anonymous-default-class/case.md) | G2 | - | an anonymous default class fails with a missing declaration name |
| [g2-anonymous-default-function](g2-anonymous-default-function/case.md) | G2 | - | an anonymous default function fails with a missing declaration name |
| [g2-exports-wildcard-error](g2-exports-wildcard-error/case.md) | G2 | - | a wildcard `exports` target is skipped in silence |
| [g2-exports-condition-conflict-error](g2-exports-condition-conflict-error/case.md) | G2 | - | conflicting condition targets silently pick one declaration file |
| [g2-exports-untyped-targets](g2-exports-untyped-targets/case.md) | G2 | - | untyped `exports` targets are treated as entries or rejected |
| [g2-js-target-entry](g2-js-target-entry/case.md) | G2 | - | a `./b` entry that points at a `.js` target is skipped |
| [g2-nested-external-star](g2-nested-external-star/case.md) | G2 | - | a nested `export *` through a local file loses the external package's names |
| [g2-same-name-different-types](g2-same-name-different-types/case.md) | G2 | - | two entries with one exported name and different types collide |
| [g2-shared-class-entries](g2-shared-class-entries/case.md) | G2 | - | a class shared by two entries is refused instead of written once |
| [g3-module-declaration](g3-module-declaration/case.md) | G3 | 2090 | `declare module` is dropped from the rollup and report |
| [g3-global-augmentation](g3-global-augmentation/case.md) | G3 | 3898 | `declare global` is dropped from the rollup and report |
| [g3-renamed-reference](g3-renamed-reference/case.md) | G3 | 3898 | a block's reference to a renamed declaration keeps the old name |
| [g3-two-entries](g3-two-entries/case.md) | G3 | 3557 | a block reached by one entry leaks to consumers of another entry |
| [g3-multi-entry-missing-export](g3-multi-entry-missing-export/case.md) | G3 | 3898 | an owner entry borrows a type another entry exports for a block reference |
| [g3-owner-only-block-two-entries](g3-owner-only-block-two-entries/case.md) | G3 | 3557 | a block owned by one entry leaks through the shared file to another entry |
| [g3-three-entries-two-owners](g3-three-entries-two-owners/case.md) | G3 | 3557 | two owner sets of blocks share one file instead of numbered owner files sorted by entry names |
| [g3-same-text-different-types](g3-same-text-different-types/case.md) | G3 | - | identical block text over different referenced types keeps both blocks |
| [g3-same-text-shared-type](g3-same-text-shared-type/case.md) | G3 | - | identical block text over one shared type merges into one block |
| [g3-side-effect-import](g3-side-effect-import/case.md) | G3 | 3898 | a side-effect import hides the block in its module |
| [g3-block-missing-export](g3-block-missing-export/case.md) | G3 | 3898 | a type named by a block is missing without a `MissingExport` error |
| [g3-local-augmentation](g3-local-augmentation/case.md) | G3 | 1709 | a block augmenting a local package file is written as a module that does not ship |
| [g3-tagged-member](g3-tagged-member/case.md) | G3 | 3898 | a release tag on a member inside a block does not trim it |
| [g3-nested-namespace-exports](g3-nested-namespace-exports/case.md) | G3 | 3898 | nested namespace members gain an extra `export` or lose their own |
| [g3-default-export](g3-default-export/case.md) | G3 | 3898 | `export default` inside an augmentation loses `default` |
| [g3-script-ambient-module](g3-script-ambient-module/case.md) | G3 | 3898 | a script file's ambient module becomes a module augmentation |
| [g3-script-bodyless-module](g3-script-bodyless-module/case.md) | G3 | 3898 | a bodyless script-file module declaration is emitted in a module rollup |
| [g3-script-global-interface](g3-script-global-interface/case.md) | G3 | 3898 | a script-file global interface is dropped silently |
| [g3-unmatched-relative-augmentation](g3-unmatched-relative-augmentation/case.md) | G3 | 1709 | an unresolved relative module augmentation passes through |
| [g3-local-augmentation-ts](g3-local-augmentation-ts/case.md) | G3 | 1709 | a relative augmentation of a `.ts` file is not resolved |
| [g4-global-name-suffix](g4-global-name-suffix/case.md) | G4 | 1830 | exported global name gets an unneeded `_2` suffix |
| [g4-namespace-global-clash](g4-namespace-global-clash/case.md) | G4 | 2737 | namespace member extends itself after its import alias is dropped |
| [g4-bundled-export-alias](g4-bundled-export-alias/case.md) | G4 | 5920 | bundled re-export loses its public alias |
| [g5-type-only-class-export](g5-type-only-class-export/case.md) | G5 | 3616, 4771 | type-only class export becomes a value export |
| [g5-inline-type-import](g5-inline-type-import/case.md) | G5 | 3432 | `import { type X }` becomes a value import |
| [g6-synthetic-base-warning](g6-synthetic-base-warning/case.md) | G6 | 4429, 1523 | compiler-generated `_base` is reported as a forgotten export |
| [g6-internal-in-public-rollup](g6-internal-in-public-rollup/case.md) | G6 | 1664, 3445 | public rollup lacks an `@internal` type it still references |
| [g6-missing-release-tag-forgotten](g6-missing-release-tag-forgotten/case.md) | G6 | 3299 | forgotten export gets no missing-release-tag warning |
| [g7-unused-import](g7-unused-import/case.md) | G7 | 1968, 4861, 3094 | trimmed exports leave an unused import behind |
| [g8-export-var](g8-export-var/case.md) | G8 | 5507 | `export declare var` stops the run with an internal error |
| [g9-report-warning-location](g9-report-warning-location/case.md) | G9 | 4419 | report warning embeds a source line and column |
| [g10-private-remarks](g10-private-remarks/case.md) | G10 | 1233, 2667 | `@privateRemarks` leaks into the rollup |
| [g11-import-type-loses-member](g11-import-type-loses-member/case.md) | G11 | 5326 | colliding manual import and `import()` type lose the member |
| [g11-typeof-import](g11-typeof-import/case.md) | G11 | 5326 | `typeof import()` loses `typeof` |
| [g11-import-alias-shadow](g11-import-alias-shadow/case.md) | G11 | 3645 | import alias dropped and shadowed by a type parameter |
| [g11-import-equals-external](g11-import-equals-external/case.md) | G11 | 2005 | `import X = foo.Y` becomes an undeclared local name |
| [g11-exported-import-alias](g11-exported-import-alias/case.md) | G11 | - | an exported import alias fails with a message naming the type form to write |
| [g11-import-type-local-module](g11-import-type-local-module/case.md) | G11 | - | `import()` types stay in a single-file rollup where the local module does not ship |
| [g11-declare-var-default-name](g11-declare-var-default-name/case.md) | G11 | 3353 | default export of `declare var` loses its export name |
| [g13-union-member-tags](g13-union-member-tags/case.md) | G13 | 4699 | a `@beta` union member stays in the public rollup |
| [g13-export-statement-internal](g13-export-statement-internal/case.md) | G13 | 1474 | `@internal` on an export statement does not trim the export |

## Not reproduced

- G2 #4679: doc-model link only; the issue changes `api-documenter` import paths, with no report or rollup output to run.
- G4 #2479: ran a default namespace import from an ambient `react` module; 7.60.2 kept `import React from 'react'` and emitted no `React_2`.
- G4 #1755: ran two external default imports with the same local name `Prop`; 7.60.2 emitted `import Prop from 'ext-one'` and `import { default as Prop_2 } from 'ext-two'`, with usages renamed consistently.
- G4 #3958, #2291: canonical references live in the `.api.json` doc model; no report or rollup output was run.
- G6 #1235: ran a public class with an `@internal` state type; API Extractor emits its internal-name warning, and has no per-declaration suppression input to vary (feature request).
- G7 #2808: ran the namespace sample on 7.60.2; the report had no stray `{};` line.
- G7 #4788: ran a class with `@internal` members trimmed with `omitTrimmingComments`; 7.60.2 left no extra newlines.
- G8 #2220, #1608, #3998: ran `export = f` and `export =` with a merged namespace on 7.60.2; the run completed with an empty report and rollup instead of stopping.
- G8 #5549: 7.60.2 no longer stopped on `export { foo as "module.exports" }`; it wrote the export name unquoted as `module.exports`, which does not parse. The G8 case uses #5507.
- G9 #4646, #1958: ran a literal union type through 7.60.2 twice; the reports were byte-identical and kept the input member order. The shuffle comes from incremental `.ts` declaration emit, not a fixed `.d.ts` input.
- G10 #4990: doc-model only; the report and rollup kept the type member comment in the rollup and did not print member docs in the report.
- G11 #1136: ran a default import from an `export =` ambient module with `allowSyntheticDefaultImports` and `esModuleInterop`; 7.60.2 kept `import React from 'react'`.
- G11 #1754: ran local `import("./definitions").ITest` types; 7.60.2 resolved them to `ITest` and left no `import(...)` path.
- G11 #1067: the issue shows `.api.json` excerpts only; no report or rollup difference was run.
- G13 #972: ran `@public` interface merged with `@beta` function; 7.60.2 trimmed the function from the public rollup and warned `ae-different-release-tags`.
- G13 #3385: trimming by a custom release tag needs a configuration option that 7.60.2 has no input for.
- G14 #1637, #2773: both are console output of the check command (a diff on mismatch, a log level), with no report or rollup text to pin.
