interface Shared {
    shared: number;
}
declare namespace First {
    export { Shared };
}
declare namespace Second {
    export { Shared };
}
export { First as F, Second as S };
