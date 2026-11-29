---
"@systemfsoftware/api-extractor": none
---

Mutation testing runs nightly and by manual dispatch on `main` through systemfsoftware's reusable
mutation workflow. The package keeps its mutated set (`src/**/*.workflow.ts` and `src/**/*.schema.ts`)
and its 100% thresholds, and the lane reports the score per package.
