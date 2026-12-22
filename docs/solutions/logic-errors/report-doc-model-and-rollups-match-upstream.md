---
title: Report, doc model and rollup parity needs declaration facts, not just the model
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: output
symptoms:
  - "The API report has the right names but differs from upstream in source signatures, imports or package documentation footer"
  - "The doc model and tsdoc-metadata.json look equivalent until compared with upstream beyond tool identity"
  - "A rollup trims or preserves declarations differently from upstream around namespaces, type-only imports or release tags"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [upstream-parity, api-report, doc-model, rollups, differential-testing]
---

# Report, doc model and rollup parity needs declaration facts, not just the model

## The wrong assumption

When the API model matches upstream, the renderers built only from that model will match upstream too. The model keeps names, types and release tags, but declaring `ApiModel` parity does not prove parity of `.api.md`, `.api.json`, `tsdoc-metadata.json` or trimmed `.d.ts` outputs. Those files also depend on declaration source blocks, import descriptors, whether an import is type-only, qualified namespace names, trimming comments, layout ordering and the package documentation footer. A renderer that reconstructs lines from the model silently loses those facts while keeping every name and symbol equal. The cause lives in `@systemfsoftware/api-extractor`: `FrontEnd.formatApiReport`, `FrontEnd.formatDocModel`, `FrontEnd.formatTsdocMetadata` and the declaration-fact extraction behind `Extractor.extractPackage`.

A second wrong assumption is that output files are byte-comparable as wholes. Tool identity is expected to differ: the doc model names the extractor package and version, and tsdoc-metadata.json identifies its tool package while carrying leading comment lines. Comparing raw text either hides real drift behind expected differences or normalizes away the fields that prove shape parity.

A third wrong assumption is that a destructuring parameter has one normalized name in every output. Upstream's excerpt token text uses the synthetic `input`/`input3` names, but its doc model `parameters` array first records the raw binding pattern (`{ a }` with an empty token range), then the synthetic entries for every binding pattern. Matching only the model's normalized names or only the excerpt text makes the doc model differ from upstream even though the report matches.

## How to spot it

- The exported-name or report-subset check passes, but a full output diff shows source, import or footer differences.
- The doc model differs only after inspecting metadata separately from the API tree; the API tree itself is identical.
- A destructuring parameter's excerpt renders synthetic names while the doc model has one more parameter entry than the source signature, beginning with the raw binding pattern text.
- The report has fewer or differently shaped foreign imports than upstream, or forgotten exports appear where upstream emits source blocks.
- Rollups differ only inside namespaces, type-only imports or comments attached to trimmed declarations.
- A differential scenario compares an output file that the reference extractor never wrote; both sides are absent or empty and the check passes vacuously.

## What would have caught it

- Compare the full normalized doc model and tsdoc-metadata.json against upstream, normalizing only tool package/version identity (and stripping the metadata comment header before JSON decoding).
- Include a destructuring parameter in the differential fixture so the raw-first-pattern entry, synthetic entries and empty token range are all compared with upstream.
- Compare the full API report and rollups against upstream, not only names or selected lines.
- Assert that the reference extractor actually produced each compared output before asserting equality.
- Treat declaration source blocks and import descriptors as part of the extraction contract rather than reconstructing display text from the model.

A passing check must be able to fail on each of these output classes; a check that only reads names cannot catch them.
