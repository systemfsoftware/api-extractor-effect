# G3 release tag on a member inside an augmentation block

Fault: a `@internal` member inside `declare global` is not trimmed from the public rollup.

Proof: `microsoft/rollup.d.ts` drops the whole `declare global` block, so the public rollup has neither `widget` nor `secret`; the expected public rollup keeps `widget` and drops `secret`.

Issue: microsoft/rushstack#3898.

Expected: the block is kept and release tags on its members trim them as they do elsewhere, so `secret` is absent from the public rollup.

Input change: removing `@internal` must add `secret` to the public rollup.
