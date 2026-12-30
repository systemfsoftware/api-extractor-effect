# G2 wildcard export is refused

Fault: an `exports` wildcard such as `"./w/*": { "types": "./w/*.d.ts" }` is skipped in silence.

Proof: `./w/*` names a pattern, not one entry, so it cannot be extracted as one typed entry.

Expected: extraction fails with `PackageExportsMismatch` naming `./w/*`.
