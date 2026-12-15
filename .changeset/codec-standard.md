---
"@systemfsoftware/api-extractor": minor
---

Every JSON encoding is now its format's Effect Schema through `Schema.fromJsonString`.

- `ApiModel.ApiModelFromJsonText` replaces `ApiModel.decode` and `ApiModel.encode`, which are removed. `ApiModel.serialise` returns an `Effect` that can fail with a `SchemaError`, instead of a `string`.
- `Verdict.RuleCorpusFromJsonText` replaces `Verdict.decodeRuleCorpus`, which is removed. `Verdict.VerdictFromJsonText` is new.
- `FrontEnd.PackageManifestFromJsonText`, `FrontEnd.ExportTargetFromPackageExports` and the `FrontEnd.ExportTarget` and `FrontEnd.PackageManifest` types are new.
- `FrontEnd.formatDocModel` and `FrontEnd.formatTsdocMetadata` return a `Result`, and `Verdict.cell` reports a `SchemaError` on its write channel, instead of throwing. `FrontEnd.ExtractPackageError` gains `SchemaError`.
- The JSON this package writes lists object keys in the order its schema declares them, not sorted. Decoding accepts any key order, and `API_MODEL_SCHEMA_VERSION` is unchanged. A file the tool commits (the `.api.json` doc model, the tsdoc metadata, a generated `api-extractor.json`) ends in exactly one newline; a string `ApiModel.serialise` or the verdict cell answers does not.
