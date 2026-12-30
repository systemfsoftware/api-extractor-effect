@repos/constitution/WORKING.md

# AGENTS.md

`@systemfsoftware/api-extractor` writes a package's API report and the public declaration
files its `package.json` `exports` names, on the TypeScript 7.1 checker.

## Routing

| Doc                                                                         | Trigger                                                  |
| --------------------------------------------------------------------------- | -------------------------------------------------------- |
| `repos/constitution/CODING_STANDARDS.md` and `repos/constitution/REVIEW.md` | you plan, write, review or propose a test                |
| `repos/constitution/GRADERS.md`                                             | you build or change a check (lint rule, CI job, hook, threshold or rubric) |

## Rules

- Read `docs/solutions/` before planning or changing code here.
- Every name is resolved by the TypeScript 7.1 checker. Never add a parser, JSON node walk
  or scope resolver of your own.
- The cutting, naming and trimming rules live in Bend cores under
  `packages/api-extractor-next-{cutting,naming,trimming}-core`. Do not edit their Bend
  files, laws, proofs or `FREEZE.json` by hand.
- Shared tooling (tsconfig bases, lint presets, release, mutation) comes from
  systemfsoftware family flakes and reusable workflows. Never copy it in.
- The family lint preset is never overridden locally: no rule set to `off`, ignore
  pattern or disable comment (gate: review of `oxlint.config.ts` and source diffs). A rule
  that forbids correct code is reported upstream as a preset defect.

## Commands

Run inside the dev shell (`nix develop --command …`):

```sh
pnpm run bootstrap   # sandboxed pnpm install --frozen-lockfile
pnpm test            # unit, property and integration tests
pnpm lint
pnpm typecheck
```
