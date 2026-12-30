import type { Hidden } from './hidden.js'

/** @public */
export interface Widget {
    size: number;
}

declare global {
    interface Window {
        hidden: Hidden;
    }
}
