/** @public */
export type T = { a: typeof import('./lib.js'); b: import('./lib.js').L }
export * as lib from './lib.js'
export { L } from './lib.js'
