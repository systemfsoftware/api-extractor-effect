interface A {
    value: string;
}
interface B {
    label: string;
}
declare namespace mod_d_exports {
    export { A, B };
}
export { mod_d_exports as X };
