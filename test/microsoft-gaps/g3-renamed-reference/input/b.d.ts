/** @public */
export interface Widget {
    second: string;
}

declare global {
    interface Window {
        widget: Widget;
    }
}
