# G11 import type loses member

Fault: when a manual import and an `import()` type name the same external namespace, API Extractor emits the namespace instead of the referenced member.

Proof: `microsoft/rollup.d.ts` says `propImportType: FooModule;` while `input/index.d.ts` says `import('foo').FooModule.FooClass`; `FooModule` is not a type.

Issue: microsoft/rushstack#5326.

Expected: both report and rollup use `FooModule.FooClass`; the rollup type-checks.

Input change: removing the manual `FooModule` import makes Microsoft output `FooModule.FooClass`, proving the collision changes its result.
