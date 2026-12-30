# G11 local import type keeps a relative module path

Fault: API Extractor leaves `typeof import('./lib.js')` and `import('./lib.js').L` in a single-file rollup, where `./lib.js` does not ship.

Expected: write `typeof lib` and the local `L` final name in the report and rollup, with no relative module specifier.
