# G3 three entries with two augmentation owner sets

Fault: augmentation blocks owned by different sets of entries share one file, so an entry loads a block it never reaches.

Proof: `.` and `./b` own a block holding the `type SharedTag = Shared` alias in `expected/augmentation.d.ts`, while `./c` owns its block in `expected/augmentation-2.d.ts`. Only each owner entry's thin file imports its block's file. The strict consumers show entries with SharedTag see it, `./c` does not, `./c` sees `Array.cc`, and `.` does not.

Expected: blocks with the same owner set go once into one owner-set file. Owner sets are sorted by each set's sorted paths and numbered `augmentation.d.ts`, `augmentation-2.d.ts`, so the names depend only on entry names.

Input change: moving the `./c` block into `augment.d.ts` merges the owner sets into one file; renaming an entry changes the order.
