# G3 augmentation block across two entries

Fault: an augmentation block owned by one entry is written to the shared declaration file, so a consumer of the other entry sees it without reaching it.

Proof: `expected/report.api.md` lists each block under the entry that owns it. The expected owner files each contain one block once, import the shared names they need, and only the owning thin entry imports its owner file for its side effect. The shared file holds no block.

Expected: a block owned by all entries goes to the shared file; a block owned by a smaller owner set goes once to a separate declaration file for that owner set, and each owner's thin entry file imports it for its side effect.

Input change: none; the global block is reached by `.` through `input/augment.d.ts`, and the module block by `./b` through `input/b.d.ts`.
