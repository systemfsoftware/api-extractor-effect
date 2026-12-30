# G3 augmentation block names an unexported type

Fault: a `declare global` block names an importer type that no entry exports; silently dropping the block hides the broken reference.

Proof: `microsoft/rollup.d.ts` and `microsoft/report.api.md` have `Widget` only, so the missing `Hidden` type produces no error.

Issue: microsoft/rushstack#3898.

Expected: extraction fails with `MissingExport` naming `Hidden` in `Window.hidden`; members the block itself declares would not count.

Input change: none; the block names a type imported from a file with no export.
