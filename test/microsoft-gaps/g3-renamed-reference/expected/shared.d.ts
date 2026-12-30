/** @public */
declare interface Widget {
    first: string;
}

export { Widget };

/** @public */
declare interface Widget_2 {
    second: string;
}

export { Widget_2 };

declare global {
    interface Window {
        widget: Widget_2;
    }
}
