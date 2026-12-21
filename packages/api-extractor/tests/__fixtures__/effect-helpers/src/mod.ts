declare const Foo_base: new () => { x: string }
export declare class Foo extends Foo_base {}

interface Ctor<T> {
  new (): T
}

declare const Generic_base: Ctor<{ value: string }>
export declare class Generic extends Generic_base {}

declare const TypeId: '@fixture/pkg/TypeId'
export interface Keyed {
  [TypeId]: string
}

declare const NonKey: string
export declare type Uses = typeof NonKey

export declare function takes(value: typeof Foo_base): void
