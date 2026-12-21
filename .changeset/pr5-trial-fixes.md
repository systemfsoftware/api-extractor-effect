---
"@systemfsoftware/api-extractor": patch
---

Use TypeScript 7.1 stable and fix the defects the monorepo trial found: external rollup imports stay imports, source entry points are accepted without `ae-wrong-input-file-type`, namespace re-exports are not analysed as separate entry exports, external re-exports and report imports render in the report, and report-routed messages do not fail a run.
