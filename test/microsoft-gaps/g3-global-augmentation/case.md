# G3 global augmentation dropped

Fault: a `declare global` block in the entry file is dropped from the declaration rollup.

Proof: `microsoft/rollup.d.ts` has `Widget` only; the `Window.widget` augmentation in `input/index.d.ts` is gone.

Issue: microsoft/rushstack#3898.

Expected: keep the `declare global` block in the rollup so consumers get the augmented `Window`.

Input change: none; the block is explicit in the input.
