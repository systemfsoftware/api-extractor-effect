export declare interface L { l: 1 }

declare namespace lib {
    export { v, L };
}

/** @public */
export declare type T = { a: typeof lib; b: L }

declare const v: 1;

export { }
