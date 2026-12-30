# G3 augmentation reached through a side-effect import

Fault: a `declare global` block in a file reached only by a side-effect import is dropped from the report and rollup.

Proof: `microsoft/rollup.d.ts` and `microsoft/report.api.md` contain `Widget` only; the block in `input/augment.d.ts` is gone.

Issue: microsoft/rushstack#3898.

Expected: the side-effect import makes the block reachable, so the report and rollup keep the `Window.widget` augmentation with its reference to `Widget`.

Input change: none; the block is in a file imported with `import './augment.js'`.
