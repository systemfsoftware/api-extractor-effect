# G11 import alias shadowed

Fault: API Extractor drops `as ReduxAction`, so the type parameter `Action` shadows the imported `Action` and creates a circular constraint.

Proof: `microsoft/rollup.d.ts` contains `export interface Foo<Action extends Action>`; the rollup does not type-check.

Issue: microsoft/rushstack#3645.

Expected: keep `import { Action as ReduxAction } from 'redux'` and `Action extends ReduxAction` in report and rollup.

Input change: removing the type parameter named `Action` hides the bug; keeping it is what requires the alias.
