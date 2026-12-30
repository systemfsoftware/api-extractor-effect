# G3 augmentation block across two entries

Fault: an augmentation block in a module reached by the second entry is not written to the shared declaration file, so the first entry's consumers do not see it.

Proof: `expected/shared.d.ts` contains the `declare module 'ext'` and `declare global` blocks once, and `expected/report.api.md` lists each block under the entry that owns it.

Expected: each reachable augmentation block goes to the shared file once, every thin entry file loads it, and the report lists it under its entry.

Input change: none; the block is in `input/b.d.ts` and reached through its entry.
