# G11 default export of declare var loses name

Fault: default-exporting a `declare var` loses the consumer-visible export name and emits `_default` instead of `Var`.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` export `_default`; `input/index.d.ts` exports the default import as `Var`.

Issue: microsoft/rushstack#3353.

Expected: export `Var` in report and rollup; the consumer's import name is preserved.

Input change: changing `declare var` to `declare const` makes Microsoft emit the right name, so the declaration kind is what it mishandles.
