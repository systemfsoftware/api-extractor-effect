# G2 untyped and non-code export targets

Fault: a JavaScript target without a declaration file, a JSON target and a `null` target are treated as entries or rejected.

Proof: `"./b": "./b.js"` has no declaration file beside it; `"./data"` is JSON; `"./none"` is `null`.

Expected: extraction keeps only the typed `./` entry, with no silence about a typed entry.
