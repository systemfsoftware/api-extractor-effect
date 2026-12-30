# G3 identical block text with different referenced types

Fault: two entries write the same `declare global` text over different `Options` declarations; merging by the block text alone drops one entry's block and keeps a reference to the other entry's type.

Proof: `expected/augmentation.d.ts` and `expected/augmentation-2.d.ts` each keep their own block and import the renamed type from `shared.d.ts`; `expected/index.d.ts` and `expected/b.d.ts` export their entry's `Options` and load their own augmentation file. Strict consumers importing only `.` or `./b` use `Array<number>.zz()` with that entry's `Options`.

Expected: blocks merge only when their cut declaration content and every reference target match; each entry keeps a block that refers to its own declaration. The two owner sets are sorted by entry paths, so the entry order stays stable.

Input change: none.
