/** @public */
export interface Widget {
    size: number;
}

declare module './local.ts' {
    interface Local {
        extra: string;
    }
}
