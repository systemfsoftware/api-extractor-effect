# G3 nested namespace members keep their own export

Fault: a namespace inside an augmentation block writes `export` twice on an exported member and adds `export` to a member written without it.

Proof: `microsoft/report.api.md` and `microsoft/rollup.d.ts` drop the whole `declare global` block; the expected outputs keep `export type Q = 1` and `type P = Q` as written.

Issue: microsoft/rushstack#3898.

Expected: the rollup adds no inferred `export` inside a namespace whose members already keep their written export modifiers, so a strict consumer compiles against `N.Q`.

Input change: removing `export` from `Q` must leave `N.Q` unavailable to a consumer.
