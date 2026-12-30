# G3 identical block text over one shared type

Fault: two entries write the same `declare global` block over a type imported from one shared declaration; treating blocks as distinct would repeat the block in both entries.

Proof: `expected/shared.d.ts` holds the single `declare global` block once; `expected/index.d.ts` and `expected/b.d.ts` are type-only re-exports with no side-effect augmentation import. Strict consumers importing only `.` or `./b` both use the augmented member.

Expected: blocks whose cut declaration content and every reference target match merge into one block owned by both entries, so the shared file carries it once and every thin entry brings it.

Input change: none.
