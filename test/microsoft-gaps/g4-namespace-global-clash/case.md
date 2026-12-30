# G4 namespace and global clash

Fault: API Extractor discards the local import alias `Bar` and emits the forgotten type under its original name `Foo`, so `NS.Foo` extends itself.

Proof: `microsoft/rollup.d.ts` contains `export interface Foo extends Foo {}`; the rollup does not type-check.

Issue: microsoft/rushstack#2737.

Expected: use the local alias `Bar` in report and rollup, keeping `NS.Foo` and the base type distinct.

Input change: none beyond the import alias that Microsoft already ignores.
