/** @public */
export interface Widget {
    size: number;
}

declare module './nope.js' {
    interface Reg {
        b: number;
    }
}
