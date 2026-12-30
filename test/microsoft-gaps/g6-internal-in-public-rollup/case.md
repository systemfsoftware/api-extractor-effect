# G6 internal type in public rollup

Fault: the public rollup trims `@internal Hidden` while the public `Public` interface still references it, leaving an unresolved name.

Proof: `microsoft/rollup.d.ts` has `hidden: Hidden;` and no `Hidden` declaration; it does not type-check.

Issue: microsoft/rushstack#1664, #3445.

Expected: keep `Hidden` as a non-exported declaration in the public rollup; the public surface is unchanged and the rollup type-checks.

Input change: removing `@internal` from `Hidden` exports it and should not be needed to make the reference valid.
