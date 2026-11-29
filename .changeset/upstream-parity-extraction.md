---
"@systemfsoftware/api-extractor": minor
---

Extract packages the way upstream API Extractor does: `api-extractor run` and
`api-extractor init` read an unchanged `api-extractor.json` and write the API report, the doc model,
`tsdoc-metadata.json` and release-tag-trimmed declaration rollups. The pipeline is composed of cells
over one declaration set, rolls the report decision into `Unchanged`, `Changed` or `New` before
writing, and reports all 19 `ae-*` messages. Effect's `_base` helpers and computed-key `TypeId`
constants no longer draw `ae-forgotten-export`; a heritage-only constructable base and a
unique-symbol or literal computed key are exempt by shape.
