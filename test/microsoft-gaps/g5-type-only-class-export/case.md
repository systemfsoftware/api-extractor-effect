# G5 type-only class export

Fault: `export type { SomeClass }` is emitted as a value class export in report and rollup.

Proof: `microsoft/rollup.d.ts` says `export declare class SomeClass {}`, allowing a runtime constructor the source exported only as a type.

Issue: microsoft/rushstack#3616, #4771.

Expected: report marks the export `(type-only export)`; rollup declares the class privately and exports only `type { SomeClass }`, preserving the type without a runtime value.

Input change: removing `type` from the export must change both outputs; Microsoft emits the same value class either way.
