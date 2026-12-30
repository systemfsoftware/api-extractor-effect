import { Action as ReduxAction } from 'redux';

/** @public */
export interface Foo<Action extends ReduxAction> {
  action: Action;
}
