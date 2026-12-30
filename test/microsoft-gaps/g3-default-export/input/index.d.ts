/** @public */
export interface Widget {
    size: number;
}

declare module '*.svg' {
    const u: string;
    export default u;
}

declare module '*.png' {
    export default function render(size: number): string;
}

declare module '*.jpg' {
    export default class Photo {
        width: number;
    }
}
