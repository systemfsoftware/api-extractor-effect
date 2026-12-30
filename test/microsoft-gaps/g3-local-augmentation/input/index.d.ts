/** @public */
export interface Widget {
    size: number;
}

export * from './local.js'

declare module './local.js' {
    interface Local {
        extra: string;
    }
}
