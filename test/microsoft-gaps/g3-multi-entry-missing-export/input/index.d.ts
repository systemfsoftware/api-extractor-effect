import type { Opt } from './opt.js'

/** @public */
export declare const a: 1

declare global {
    interface Array<T> {
        zz(): Opt
    }
}
