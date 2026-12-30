# G2 exports subpaths

Fault: API Extractor writes a report and rollup only for the single configured `mainEntryPointFilePath`, ignoring `package.json` `exports` subpaths.

Proof: `input/package.json` declares `"./extra"` with `./extra.d.ts`; `microsoft/` has only `Main`, with no report or rollup for `Extra`.

Issue: microsoft/rushstack#3557, #664, #1596.

Expected: `expected/report.api.md` has a section for each entry, `expected/shared.d.ts` declares each shared declaration once, and the thin `expected/index.d.ts` and `expected/extra.d.ts` re-export each entry's surface.

Input change: adding another `"types"` subpath to `exports` must add another report section and thin entry file; Microsoft still writes only the configured entry.
