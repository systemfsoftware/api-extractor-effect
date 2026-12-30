import { Shared } from './shared.js';

declare global {
    interface Window {
        shared: Shared;
    }
}
