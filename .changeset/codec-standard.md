---
"@systemfsoftware/api-extractor": minor
---

Every encoding now has one codec that holds both its writer and its reader, and
no published encode or decode throws.

- `ApiModel.ApiModelFromJsonText` replaces `decode`, `encode` and `serialise`.
  Decode accepts any JSON key order; encode orders items and keys canonically.
  `ApiModel.decode`, `ApiModel.encode` and `ApiModel.serialise` are removed.
- `Verdict.RuleCorpusFromJsonText`, `Verdict.VerdictFromJsonText`,
  `FrontEnd.PackageManifestFromJsonText` and
  `FrontEnd.ExportTargetFromPackageExports` replace `decodeRuleCorpus` and
  `ExportTargetCodec`.
- `Json` is a new namespace: `JsonFromJsonText` (the reader and canonical writer
  of JSON text), `canonicalJson` (a `Result`) and `CanonicalJsonRejected`.
- `FrontEnd.formatDocModel` and `FrontEnd.formatTsdocMetadata` return a
  `Result` instead of a `string`, and `Verdict.cell` reports a schema error on
  its write channel. Callers propagate the typed failures.

The serialised model's bytes and `API_MODEL_SCHEMA_VERSION` are unchanged.
Breaking for pre-1.0 consumers.
