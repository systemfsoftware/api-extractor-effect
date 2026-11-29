---
"@systemfsoftware/api-extractor": minor
---

Every JSON encoding is now an Effect Schema, and no published encode or decode throws.

- `ApiModel.ApiModelFromJsonText` replaces `ApiModel.decode` and `ApiModel.encode`, which are removed.
- `Verdict.RuleCorpusFromJsonText` replaces `Verdict.decodeRuleCorpus`, which is removed. `Verdict.VerdictFromJsonText` is new.
- `FrontEnd.PackageManifestFromJsonText`, `FrontEnd.ExportTargetFromPackageExports` and the `FrontEnd.ExportTarget` type are new.
- `Json` is a new namespace: `canonicalJsonOf(schema)` gives a schema's canonical JSON text (keys in code-unit order, two-space indentation, a trailing newline), and `CanonicalJson` and `canonicalJson` do the same for any JSON value.
- `ApiModel.serialise` returns an `Effect` that can fail with a `SchemaError`, instead of a `string`.
- `FrontEnd.formatDocModel` and `FrontEnd.formatTsdocMetadata` return a `Result`, and `Verdict.cell` reports a `SchemaError` on its write channel, instead of throwing.

The serialised model's bytes and `API_MODEL_SCHEMA_VERSION` are unchanged. In a free-form JSON value, an object whose keys look like array indexes (`"2"`, `"10"`) now lists those keys first in ascending numeric order, as JavaScript does; every other key is still in code-unit order. This is breaking for pre-1.0 consumers.
