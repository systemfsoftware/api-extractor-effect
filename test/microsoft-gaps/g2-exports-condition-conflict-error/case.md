# G2 export condition with two declarations

Fault: `"."` names `index.d.mts` under `import` and `index.d.cts` under `require`; one entry is silently chosen.

Proof: the two conditions name different declaration files.

Expected: extraction fails with `PackageExportsMismatch` naming both files.
