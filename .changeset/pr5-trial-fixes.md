---
"@systemfsoftware/api-extractor": patch
---

Use TypeScript 7.1 stable and fix the defects the monorepo trial found: external rollup imports stay imports, TypeScript source entry points are accepted, namespace re-exports stay opaque and render as alias lists, external re-exports and report imports render upstream-style, automatic `@types` load for the program, report-routed messages do not fail a run, namespaced enum member warnings sit above their member, and `API_MODEL_SCHEMA_VERSION` is 5 (older schema versions are refused).
