# G3 owner-only augmentation block across two entries

Fault: a block owned by one entry is written to the shared file, so a consumer of the other entry sees a member it never reached.

Proof: the expected extra file holds the `Array.zz` block once, owned by `.`; only the `.` thin entry imports it. A strict consumer of `./b` fails to compile when it calls `values.zz()`; a consumer of `.` compiles.

Expected: a block owned by a smaller owner set goes once into that owner set's declaration file, which imports the shared names it needs; only its owner thin files import it.

Input change: removing the block from `index.d.ts` must remove the extra file and the `.` side-effect import.
