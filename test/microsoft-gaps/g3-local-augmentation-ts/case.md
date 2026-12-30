# G3 relative augmentation of a TypeScript source file

Fault: `declare module './local.ts'` is not recognized as a local target when only declaration-file name swapping is used, so the block passes through instead of refusing.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` keep only `Widget`; expected extraction fails with `LocalModuleAugmentation` naming `index.d.ts`, the block, and the resolved `local.ts` target.

Issue: microsoft/rushstack#1709.

Expected: resolve relative module specifiers through the compiler, including `.ts`, `.mts`, `.cts`, and `.tsx` targets, then refuse every relative augmentation.

Input change: none; `local.ts` is present in the project.
