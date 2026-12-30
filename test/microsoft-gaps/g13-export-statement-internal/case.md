# G13 internal tag on an export statement ignored

Fault: `/** @internal */` on `export * from './secret.js'` does not trim `Secret` from the public rollup; `Secret` is exported publicly.

Proof: `microsoft/rollup.d.ts` (public trimmed) declares and exports `Secret` despite the tag on the re-export statement in `input/index.d.ts`.

Issue: microsoft/rushstack#1474.

Expected: the public rollup keeps only `Public`; `Secret` is internal.

Input change: none; the tag is on the export statement.
