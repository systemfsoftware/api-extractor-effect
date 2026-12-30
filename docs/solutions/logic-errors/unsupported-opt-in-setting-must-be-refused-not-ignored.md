---
title: An accepted-but-unsupported setting must be refused, not ignored
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: extraction-input
symptoms:
  - "api-extractor init differs from the new upstream template"
  - "parity-matrix reports an unmapped upstream schema key after an upstream upgrade"
  - "A new upstream setting is rejected even when false, or silently accepted when true"
root_cause: logic_error
resolution_type: code_fix
severity: medium
tags: [config, schema, upstream-upgrade, unsupported-settings]
---

# An accepted-but-unsupported setting must be refused, not ignored

## The wrong assumption

Adding an upstream config key to the decoder makes the config source-compatible. Two opposite
failures follow: the schema's excess-property check refuses the key even when it is omitted or
false, or the decoder accepts the boolean and silently ignores true so the run looks successful
while producing different output than the upstream tool.

The same mismatch appears in derived artifacts: an init template copied from an older upstream
release drifts from the pinned package, while the schema parity check notices the new key before
the template test does.

## How to spot it

- The upstream template and schema come from a package version newer than the header in the
  derived template or the parity matrix's key list.
- A new boolean setting defaults to false and changes output only when true; the local extractor
  has no implementation for the enabled branch.
- Tests compare output against an upstream package whose schema accepts a key the local
  decoder does not name.

## What would have caught it

- Regenerate derived templates from the pinned upstream package instead of hand-editing them.
- Keep every upstream schema key in the decoder and in the schema-key evidence table; accept the
  default and false values, and refuse true with a typed configuration error naming the setting
  and saying this version does not support it.
- Cover both the false acceptance and true refusal in the extraction-input test, so the setting
  cannot regress to either silent acceptance or blanket rejection.
