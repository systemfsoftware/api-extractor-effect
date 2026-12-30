/** @public */
declare interface Own {
    count: number;
}

export { Own };

/** @public */
declare interface Shared {
    value: string;
}

export { Shared };

declare module 'ext' {
    interface Registry {
        own: Own;
    }
}

declare global {
    interface Window {
        shared: Shared;
    }
}
