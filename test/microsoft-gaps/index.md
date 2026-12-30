# Microsoft API Extractor gaps

Each case was run with the repository's installed `@microsoft/api-extractor` 7.60.2 (bundled TypeScript 6.0.3). `microsoft/` holds its unedited output; `expected/` holds only the files where the output is wrong. `microsoft/messages.txt` is the CLI's console output with ANSI color sequences stripped; record new cases with `NO_COLOR=1` or strip the escape sequences before writing the file.

| Case | Family | Issue | Fault |
| --- | --- | --- | --- |
| [g2-exports-subpaths](g2-exports-subpaths/case.md) | G2 | 3557, 664, 1596 | `exports` subpaths get no report or rollup |
| [g4-global-name-suffix](g4-global-name-suffix/case.md) | G4 | 1830 | exported global name gets an unneeded `_2` suffix |
| [g4-namespace-global-clash](g4-namespace-global-clash/case.md) | G4 | 2737 | namespace member extends itself in the rollup |
| [g4-bundled-export-alias](g4-bundled-export-alias/case.md) | G4 | 5920 | bundled re-export loses its public alias |
| [g5-type-only-class-export](g5-type-only-class-export/case.md) | G5 | 3616, 4771 | type-only class export becomes a value export |
| [g5-inline-type-import](g5-inline-type-import/case.md) | G5 | 3432 | `import { type X }` becomes a value import |
| [g6-synthetic-base-warning](g6-synthetic-base-warning/case.md) | G6 | 4429, 1523 | compiler-generated `_base` is reported as a forgotten export |
| [g6-internal-in-public-rollup](g6-internal-in-public-rollup/case.md) | G6 | 1664, 3445 | public rollup lacks an `@internal` type it still references |
| [g6-missing-release-tag-forgotten](g6-missing-release-tag-forgotten/case.md) | G6 | 3299 | forgotten export gets no missing-release-tag warning |
| [g9-report-warning-location](g9-report-warning-location/case.md) | G9 | 4419 | report warning embeds a source line and column |
| [g11-import-type-loses-member](g11-import-type-loses-member/case.md) | G11 | 5326 | colliding manual import and `import()` type lose the member |
| [g11-typeof-import](g11-typeof-import/case.md) | G11 | 5326 | `typeof import()` loses `typeof` |
| [g11-import-alias-shadow](g11-import-alias-shadow/case.md) | G11 | 3645 | import alias dropped and shadowed by a type parameter |
| [g11-import-equals-external](g11-import-equals-external/case.md) | G11 | 2005 | `import X = foo.Y` becomes an undeclared local name |
| [g11-declare-var-default-name](g11-declare-var-default-name/case.md) | G11 | 3353 | default export of `declare var` loses its export name |
| [g7-unused-import](g7-unused-import/case.md) | G7 | 1968, 4861, 3094 | trimmed exports leave an unused import behind |

## Not reproduced

- G2 #4679: doc-model link only; the issue changes `api-documenter` import paths, with no report or rollup output to run.
- G4 #2479: ran a default namespace import from an ambient `react` module; 7.60.2 kept `import React from 'react'` and emitted no `React_2`.
- G4 #1755: ran two external default imports with the same local name `Prop`; 7.60.2 emitted `import Prop from 'ext-one'` and `import { default as Prop_2 } from 'ext-two'`, with usages renamed consistently.
- G4 #3958, #2291: canonical references live in the `.api.json` doc model; no report or rollup output was run.
- G6 #1235: ran a public class with an `@internal` state type; API Extractor emits its internal-name warning, and has no per-declaration suppression input to vary (feature request).
- G9 #4646, #1958: ran a literal union type through 7.60.2 twice; the reports were byte-identical and kept the input member order. The shuffle comes from incremental `.ts` declaration emit, not a fixed `.d.ts` input.
- G11 #1136: ran a default import from an `export =` ambient module with `allowSyntheticDefaultImports` and `esModuleInterop`; 7.60.2 kept `import React from 'react'`.
- G11 #1754: ran local `import("./definitions").ITest` types; 7.60.2 resolved them to `ITest` and left no `import(...)` path.
- G11 #1067: the issue shows `.api.json` excerpts only; no report or rollup difference was run.
