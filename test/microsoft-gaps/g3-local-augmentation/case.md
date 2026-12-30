# G3 augmentation of a local package file

Fault: `declare module './local.js'` augments a package file that does not ship as a module of its own; writing the block as-is leaves a module specifier consumers cannot resolve.

Proof: `microsoft/rollup.d.ts` and `microsoft/report.api.md` drop the block and keep only `Local` and `Widget`, leaving `Local.extra` missing.

Issue: microsoft/rushstack#1709.

Expected: extraction fails with `LocalModuleAugmentation` naming `index.d.ts`, the block, and the instruction to write its members in `local.d.ts` on the declaration they augment.

Input change: none; the block augments the sibling `local.d.ts` file.
