import { Own } from './shared.js';

declare module 'ext' {
    interface Registry {
        own: Own;
    }
}
