/** @public */
export interface Shared {
    value: string
}

declare global {
    type SharedTag = Shared
}
