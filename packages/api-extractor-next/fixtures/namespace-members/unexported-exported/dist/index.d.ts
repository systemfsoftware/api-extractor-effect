export interface U {
    flag: boolean;
}
interface A {
    value: number;
    u: U;
}
interface B {
    label: string;
}
declare namespace mod_d_exports {
    export { A, B };
}
export { mod_d_exports as X };
