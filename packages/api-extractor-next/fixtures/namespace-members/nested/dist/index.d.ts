interface C {
    c: number;
}
declare namespace Inner {
    export { C };
}
declare namespace Outer {
    export { Inner };
}
export { Outer as X };
