---
"@systemfsoftware/api-extractor": patch
---

`--version` prints the package version instead of `0.0.0`, and the API report writes a class's compiler-generated `X_base` heritage declaration in full and unexported, as the declaration rollup already does.
