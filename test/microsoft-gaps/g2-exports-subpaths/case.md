# G2 exports subpaths

Fault: API Extractor writes a report and rollup only for the single configured `mainEntryPointFilePath`, ignoring `package.json` `exports` subpaths.

Proof: `input/package.json` declares `"./extra"` with `./extra.d.ts`; `microsoft/` has only `Main`, with no report or rollup for `Extra`.

Issue: microsoft/rushstack#3557, #664, #1596.

Expected: `expected/extra.api.md` and `expected/extra.d.ts` give the `./extra` subpath its own surface.

Input change: adding another `"types"` subpath to `exports` must add another report and rollup; Microsoft still writes only the configured entry.
