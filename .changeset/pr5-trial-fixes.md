---
"@systemfsoftware/api-extractor": patch
---

Ship the upstream-parity closure: TSDoc parser messages and compiler diagnostics are routed with extractor messages through the configured reporting tables, `ae-forgotten-export` exemptions use the TypeScript checker for constructable helpers and computed-key constants, the CLI implements upstream `run` and `init` flags, help, usage, output and exit behavior, and the compiler `skipLibCheck` and `testMode` settings are honored. Also use TypeScript 7.1 stable and fix the monorepo trial defects: external rollup imports stay imports, namespace re-exports render as alias lists, external re-exports and report imports render upstream-style, automatic `@types` load for the program, report-routed messages do not fail a run, namespaced enum member warnings sit above their member, and `API_MODEL_SCHEMA_VERSION` is 5 (older schema versions are refused).
