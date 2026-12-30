# G1 namespace members

Fault: a namespace export is listed by name only; its members' declarations are missing from the report, and the rollup refers to declarations it never writes.

Proof: `microsoft/report.api.md` prints `export namespace X { export { A, B }; }` with no `A` or `B` declarations; `microsoft/rollup.d.ts` has the same namespace with no `A` or `B`.

Issue: microsoft/rushstack#2145, #2798, #5336, #4807, #1148, #6193, #3127, #1600.

Expected: print each namespace export beside the namespace, with its full declaration, and declare the members in the rollup so the file compiles.

Input change: none; the namespace re-exports two declarations that any correct extractor must show.
