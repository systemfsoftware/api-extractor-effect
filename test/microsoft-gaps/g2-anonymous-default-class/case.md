# G2 anonymous default class

Fault: an anonymous default class has no declaration name, so the extractor failed with `local entity ... has no declarations`.

Expected: the class is written with a stable name, exported as default; the report and the rollup write its `default_base` heritage constant in full and unexported.
