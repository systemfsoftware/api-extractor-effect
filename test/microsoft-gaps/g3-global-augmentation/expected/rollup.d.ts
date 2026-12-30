/** @public */
export declare interface Widget {
    size: number;
}

declare global {
    interface Window {
        widget: Widget;
    }
}

export { }
