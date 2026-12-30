/** @public */
export interface Own {
    count: number;
}

declare module 'ext' {
    interface Registry {
        own: Own;
    }
}
