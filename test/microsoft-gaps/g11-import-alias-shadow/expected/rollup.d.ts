import { Action as ReduxAction } from 'redux';

/** @public */
export declare interface Foo<Action extends ReduxAction> {
    action: Action;
}

export { }
