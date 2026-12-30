# G11 typeof import dropped

Fault: API Extractor hoists `typeof import('foo').FooClass` but drops `typeof`, changing a constructor type into an instance type.

Proof: `microsoft/rollup.d.ts` has `prop: FooClass;` while `input/index.d.ts` has `typeof import('foo').FooClass`.

Issue: microsoft/rushstack#5326.

Expected: emit `prop: typeof FooClass;` in report and rollup; the import and type meaning both stay correct.

Input change: none; `typeof` is explicit in the input and must survive rewriting.
