/** @public */
export interface Shared {
    value: string;
}

declare global {
    interface Window {
        shared: Shared;
    }
}
