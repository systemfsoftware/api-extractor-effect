# G3 unresolved relative module augmentation

Fault: a relative `declare module './nope.js'` with no target file passes through into the rollup, losing the augmented member with no error.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` keep only `Widget`; expected extraction fails with `LocalModuleAugmentation` naming `index.d.ts`, the block, and the instruction to rewrite or remove it.

Issue: microsoft/rushstack#1709.

Expected: every relative module specifier is refused, including one that does not resolve, because no relative module file ships beside the rollup.

Input change: creating `nope.js` in the project changes the error's target instruction but not the refusal.
