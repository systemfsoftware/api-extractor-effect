# G3 default exports inside augmentation blocks

Fault: `export default` inside a `declare module` block loses the `default` keyword, so `export u` fails to parse and default functions or classes change meaning.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` drop all three blocks; the expected outputs keep `export default u`, `export default function render`, and `export default class Photo`.

Issue: microsoft/rushstack#3898.

Expected: default export forms inside an augmentation block stay as written, and a strict consumer compiles against the rollup.

Input change: replacing any `export default` with a named export must change the expected output and the consumer's view of the module.
