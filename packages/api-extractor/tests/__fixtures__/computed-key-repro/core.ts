declare const TypeId = "~pkg/computed-key-repro"
declare const Widget_base: abstract new () => { readonly a: number }
declare const Marker: unique symbol

export declare class Widget extends Widget_base {
  readonly b: string
}

export interface Tagged {
  readonly [TypeId]: typeof TypeId
  readonly [Marker]: typeof Marker
}
