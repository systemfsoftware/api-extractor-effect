# G3 augmented reference to a renamed declaration

Fault: a `declare global` block that names a declaration gets the declaration's original name even when the declaration was renamed in the shared file.

Proof: the two entries export different declarations named `Widget`; `expected/shared.d.ts` declares `Widget_2` and `Widget_3`, the block in `expected/augmentation.d.ts` refers to `Widget_3`, and `expected/index.d.ts` and `expected/b.d.ts` export each entry's declaration as `Widget`.

Expected: the block's reference is rewritten to the shared declaration's name, the block goes to `./b`'s owner file, and only `./b`'s thin entry file loads that augmented global.

Input change: none; two entries exporting the same name is the input.
