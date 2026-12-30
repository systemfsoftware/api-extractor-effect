# G3 bodyless ambient module in a script file

Fault: a bodyless `declare module 'virtual:x';` in a referenced script file is emitted as an augmentation in a module rollup.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` drop the declaration; expected extraction fails with `ScriptGlobalDeclaration` naming `amb.d.ts` and the block.

Issue: microsoft/rushstack#3898.

Expected: refuse the bodyless declaration like a script-file ambient module instead of silently dropping or relocating it.

Input change: adding a bodyless module declaration to the script file triggers the refusal.
