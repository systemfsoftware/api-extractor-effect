/** @internal */
export interface Secret { s: string }
/** @public */
export interface Pub {
  a: string;
  /** @internal */
  hidden: Secret;
}
/** @public */
export declare function f(a: string): void;
/** @internal */
export declare function f(a: Secret): void;
export {};
