# G2 shared class across entries

Fault: API Extractor writes one entry at a time, so a class with a private field reached from two entries becomes two incompatible declarations.

Proof: `./a` exports `Widget` with a private field; `./b` re-exports it as `Alias`; `./c` mentions an unexported `Hidden` type and fails.

Expected: `./c` fails with `MissingExport` naming `./c`; extracting `./a` and `./b` alone writes one shared declaration and thin entry files whose consumer assigns `Widget` and `Alias` to each other under strict checking.
