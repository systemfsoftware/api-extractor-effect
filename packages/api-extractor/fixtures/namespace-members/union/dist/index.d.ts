interface First {
    value: number;
}
interface Second {
    label: string;
}
interface A {
    choice: Second | First | string;
}
declare namespace mod_d_exports {
    export { A, First, Second };
}
export { mod_d_exports as X };
