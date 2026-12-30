# G10 private remarks leak into the rollup

Fault: a `@privateRemarks` block is copied into the declaration rollup.

Proof: `microsoft/rollup.d.ts` contains `@privateRemarks secret note` from `input/index.d.ts`.

Issue: microsoft/rushstack#1233, #2667.

Expected: drop the private remarks from the rollup and keep the public release tag; the report is unchanged.

Input change: none; `@privateRemarks` is not for external readers.
