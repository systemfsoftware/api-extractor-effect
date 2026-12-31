# G6 synthetic base warning

Fault: API Extractor warns that compiler-generated `Foo_base` is a forgotten export of a public class.

Proof: `microsoft/report.api.md` has `// Warning: (ae-forgotten-export) The symbol "Foo_base" needs to be exported by the entry point index.d.ts`.

Issue: microsoft/rushstack#4429, #1523.

Expected: report shows `Foo` and writes `Foo_base` in full and unexported, without that warning; `microsoft/rollup.d.ts` is valid and keeps `Foo_base` private, so it needs no change.

Input change: none; the synthetic name comes from the compiler, not from API Extractor's input surface.
