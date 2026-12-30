# G7 unused import after trimming

Fault: an import used only by a trimmed `@internal` export remains in the public report and public rollup.

Proof: `microsoft/report.public.api.md` and `microsoft/rollup.d.ts` both start with `import { X } from 'dep';` although `_Internal` is not in the public output.

Issue: microsoft/rushstack#1968, #4861, #3094.

Expected: omit the unused import from both public files; the remaining `Public` interface is unchanged.

Input change: none; making `_Internal` public should bring the import back in a correct tool.
