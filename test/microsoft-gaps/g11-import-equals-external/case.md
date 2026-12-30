# G11 import-equals external alias

Fault: an `import X = foo.Y` alias of an external namespace import is dropped, leaving `X` with no import or declaration.

Proof: `microsoft/rollup.d.ts` says `mem: Class_inside_foo;` and imports nothing; the rollup does not type-check.

Issue: microsoft/rushstack#2005.

Expected: keep `import * as foo from 'foo'` and use `mem: foo.Class_inside_foo;` in report and rollup.

Input change: none; the external namespace import is already in the input.
