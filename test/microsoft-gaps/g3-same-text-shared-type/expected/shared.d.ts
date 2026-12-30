declare interface Options { i: 1 }

export { Options };

declare global { interface Array<T> { zz(): Options } }
