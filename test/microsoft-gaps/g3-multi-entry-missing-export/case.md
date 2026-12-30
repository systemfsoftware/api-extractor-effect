# G3 multi-entry augmentation missing export

Fault: an augmentation block owned by one entry may mention a type another entry exports, hiding a missing export in the owner entry.

Proof: `.` mentions `Opt` from `./opt.js`; `./b` exports `Opt`, but `.` does not. The expected error names entry point `.` and declaration `Array.zz`.

Expected: each owner entry is checked against its own exports.

Input change: exporting `Opt` from `index.d.ts` must remove the error; removing it from `b.d.ts` must leave the same error for `.`.
