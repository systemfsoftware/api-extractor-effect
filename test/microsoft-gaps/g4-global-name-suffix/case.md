# G4 global name suffix

Fault: API Extractor renames the exported class `Symbol` to `Symbol_2` only because `Symbol` exists as a global.

Proof: `microsoft/report.api.md` says `class Symbol_2 {}` and `export { Symbol_2 as Symbol }`, with no local declaration named `Symbol`.

Issue: microsoft/rushstack#1830.

Expected: keep the source name `Symbol` in both outputs; both rollups type-check, but the source name is stable and readable.

Input change: adding a local `Symbol` declaration would need a rename; the global alone does not.
