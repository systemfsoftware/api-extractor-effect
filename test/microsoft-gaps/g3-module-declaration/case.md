# G3 ambient module declaration dropped

Fault: `declare module 'my-module'` in the entry file is dropped from the declaration rollup.

Proof: `microsoft/rollup.d.ts` keeps only `export declare const test: string;` and no `declare module 'my-module'` block from `input/index.d.ts`.

Issue: microsoft/rushstack#2090.

Expected: keep the ambient module block in the rollup after the exported value.

Input change: none; the ambient module is part of what the entry file declares.
