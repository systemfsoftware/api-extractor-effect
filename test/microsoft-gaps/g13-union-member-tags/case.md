# G13 union member release tag not trimmed

Fault: a `@beta` tag on a union member does not trim that member from the public rollup.

Proof: `microsoft/rollup.d.ts` (public trimmed) still has `| 'large'`, whose comment in `input/index.d.ts` is `@beta`.

Issue: microsoft/rushstack#4699.

Expected: the public rollup keeps `@public` and only the `'small'` and `'medium'` members.

Input change: changing the `@beta` tag to `@public` should keep `'large'` in the public rollup.
