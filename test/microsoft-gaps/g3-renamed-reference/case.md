# G3 augmented reference to a renamed declaration

Fault: a `declare global` block that names a declaration gets the declaration's original name even when the declaration was renamed in the shared file.

Proof: the two entries export different declarations named `Widget`; `expected/shared.d.ts` declares `Widget_2` and the block refers to `Widget_2`, while `expected/index.d.ts` and `expected/b.d.ts` export each entry's name.

Expected: the block's reference is rewritten to the shared declaration's name, and both thin entry files load the same augmented global.

Input change: none; two entries exporting the same name is the input.
