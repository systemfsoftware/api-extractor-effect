/** @public */
export interface Widget {
    size: number;
}

declare global {
    interface Window {
        widget: Widget;
    }
}
