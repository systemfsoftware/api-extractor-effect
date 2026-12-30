# G5 inline type import

Fault: `import { type X }` becomes a value import in report and rollup.

Proof: `microsoft/rollup.d.ts` has `import { X } from 'some-package';` despite the source's per-specifier `type` modifier.

Issue: microsoft/rushstack#3432.

Expected: keep `import { type X }` in both outputs so the import stays type-only and still type-checks.

Input change: removing `type` from the import is the only change that should change the emitted import; Microsoft emits the same text either way.
