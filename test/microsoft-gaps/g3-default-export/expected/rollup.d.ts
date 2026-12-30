/** @public */
export declare interface Widget {
    size: number;
}

declare module '*.jpg' {
    export default class Photo {
        width: number;
    }
}

declare module '*.png' {
    export default function render(size: number): string;
}

declare module '*.svg' {
    const u: string;
    export default u;
}

export { }
