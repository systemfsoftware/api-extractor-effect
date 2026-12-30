# G4 bundled export alias

Fault: with `bundledPackages`, API Extractor follows the bundled re-export to the source name `FooInternal` and loses the public alias `FooExternal`.

Proof: `microsoft/report.api.md` warns about `FooInternal` and writes `Baz = FooInternal`; `microsoft/rollup.d.ts` declares only `FooInternal`.

Issue: microsoft/rushstack#5920.

Expected: name the public alias `FooExternal` in both outputs; the report still warns that the bundled type is not re-exported by the entry point.

Input change: re-exporting `FooExternal` from the entry removes the forgotten-export warning; referencing it from `Baz` must keep its exported alias either way.
