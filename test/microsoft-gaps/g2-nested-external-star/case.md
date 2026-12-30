# G2 external star behind a local file

Fault: an entry's `export * from './inner.js'` whose inner file has `export * from 'foo'` loses foo's names.

Proof: `./` reaches `foo` through `inner.d.ts`; `./b` has its own declaration and does not expose `foo`.

Expected: the `./` report and rollup include `export * from "foo"`; the `./b` output does not.
