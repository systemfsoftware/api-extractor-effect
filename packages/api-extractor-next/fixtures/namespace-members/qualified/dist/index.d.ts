interface Thing {
    value: number;
}

export interface Use {
    thing: X.Renamed;
}

export namespace X {
    export { Thing as Renamed };
}

export { Thing };
