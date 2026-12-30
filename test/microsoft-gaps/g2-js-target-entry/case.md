# G2 JavaScript target with a declaration file

Fault: an entry `"./b": "./b.js"` is skipped even when `b.d.ts` sits beside it.

Proof: `./b` has `b.d.ts`; TypeScript reads that declaration file for the JavaScript target.

Expected: the report and rollups include `./b` with `B`; its consumer compiles.
