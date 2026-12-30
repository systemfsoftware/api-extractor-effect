import type { Widget } from './index.js'

declare global {
    interface Window {
        widget: Widget;
    }
}
