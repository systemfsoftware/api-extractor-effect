# G6 missing release tag on forgotten export

Fault: API Extractor does not emit `ae-missing-release-tag` for a forgotten export that defaults to public.

Proof: `microsoft/messages.txt` has no warning for `Y`; `expected/messages.txt` adds `Warning: X.d.ts:1:1 - (ae-missing-release-tag) "Y" ...`.

Issue: microsoft/rushstack#3299.

Expected: report and rollup are unchanged; only `Y`'s missing release tag warning is added.

Input change: exporting `Y` from the entry point makes Microsoft report the warning, proving the check exists but skips forgotten exports.
