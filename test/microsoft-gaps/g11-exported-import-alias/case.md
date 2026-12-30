# G11 exported import alias

Fault: `export import In = foo.Deep.In` fails with an unresolved-export message that points at the entry file.

Expected: fail with `UnwritableDeclaration` naming `In` and saying to write `export type In = foo.Deep.In`.
