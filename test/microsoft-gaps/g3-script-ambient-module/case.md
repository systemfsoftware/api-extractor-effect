# G3 ambient module declared in a script file

Fault: a referenced script file's `declare module 'virtual:x'` becomes module augmentation text in the rollup, which is a module file, so the consumer cannot resolve `virtual:x`.

Proof: `index.d.ts` references `amb.d.ts`; the input compiles, while `microsoft/rollup.d.ts` keeps the unresolved import and drops the block; expected extraction fails with `ScriptGlobalDeclaration` naming `amb.d.ts` and the block.

Issue: microsoft/rushstack#3898.

Expected: refuse a script-file ambient module with a typed error that tells the author to ship it as its own declaration file; the block cannot live in a module rollup.

Input change: none; the script-file ambient module is the input.
