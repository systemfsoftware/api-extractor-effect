# G3 global interface declared in a script file

Fault: an `interface Window2 {}` declared by a referenced script file is dropped from the rollup with no error.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` keep only `Widget`; expected extraction fails with `ScriptGlobalDeclaration` naming `amb.d.ts` and the interface declaration.

Issue: microsoft/rushstack#3898.

Expected: refuse a script-file global declaration with a typed error instead of dropping it silently; a module rollup cannot make that declaration global.

Input change: none; the script-file interface is the input.
