---
"@systemfsoftware/api-extractor": patch
---

Align `api-extractor init` and configuration decoding with `@microsoft/api-extractor` 7.61.2. The 7.61 `trimUnusedImports` setting is accepted when omitted or false; setting it to true is refused because this version does not support it.
