---
title: Extractor message text and symbols must match upstream
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: analysis
symptoms:
  - "Extractor message ids and symbols can match while the rendered text, punctuation, or entry-point filename differs from upstream"
  - "An inline import path with a qualified member can miss ae-unresolved-import-path while a missing module emits it"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [upstream-parity, message-text, differential-testing]
---

# Extractor message text and symbols must match upstream

## Problem

Matching an extractor message by id is not parity. Upstream carries the full rendered text, the symbol named in that text, and the entry point or source association. The defect lived behind `@systemfsoftware/api-extractor`'s `FrontEnd.resolveMessages` and `FrontEnd.messageTextOf` surfaces: resolution and rendering each held part of the contract, and reconstructing text locally could preserve the id while changing the wording, punctuation, quoted symbol, entry-point filename, or the shape of declaration that triggers it.

## Symptoms

- A differential check passes while text and punctuation drift because it compares only message ids and one normalized symbol.
- `ae-unresolved-import-path` fires on a missing module and stays silent on a qualified inline import whose qualifier names a member after the imported name, which is the opposite of upstream.
- `{@inheritDoc}` references handled by a hand-written pattern behave differently from references parsed by TSDoc.

## What Didn't Work

- Comparing only ids and a symbol extracted from the message text let locally reconstructed templates drift from upstream's wording and punctuation.
- Treating `ae-unresolved-import-path` as a missing-file warning was backwards for the upstream case: a missing relative module is treated as an external import, while an existing module with a qualified member cannot be mapped to a rolled-up entity and is reported when its inline import survives verbatim.
- A fixture whose entry point is a `.ts` file never reaches upstream message analysis because upstream rejects it while preparing the configuration; the wrong-input-file case needs a valid `.d.ts` entry point that pulls in a `.ts` source file.
- A bare TSDoc tag check did not read the configured TSDoc parser's `inheritDocTag`, so `{@inheritDoc}` references and their declaration-reference text were classified differently from upstream.

## Solution

- Treat `FrontEnd.resolveMessages` and `FrontEnd.messageTextOf` as one message contract: resolution carries the upstream text and symbol context, and rendering uses that contract rather than inventing a parallel template.
- Carry upstream's rendered text and symbol semantics for extractor messages: forgotten exports name the entry-point file, release-tag messages name the declaring and referenced tags, and unresolved link and inheritDoc messages include the upstream resolution reason.
- Parse `{@inheritDoc}` with the same TSDoc parser and configuration used for doc comments, and derive the reference text from the parsed tag.
- Report `ae-unresolved-import-path` for a relative inline import with a qualified member when its module resolves inside the declaration graph, gated on the API report or rollup being enabled; do not report an unresolved external module or an unqualified inline import.
- Make differential fixtures valid upstream inputs: use an existing declaration module with a qualified inline import for the import-path case, and a `.d.ts` entry importing a `.ts` file for the wrong-input-type case.

## Why This Works

Upstream's message text is part of the contract, and its message callback can be used to derive the symbol that tests compare. Keeping resolution and rendering on one upstream-shaped message contract keeps the id, wording, symbol, and entry point aligned. Upstream emits the import-path message during API report or rollup walking, after entity resolution: a qualified member has no rolled-up entity, so its relative inline import is left verbatim and reported, while a missing module becomes an external import. The local resolver recognizes the testable shape from the declaration graph—a qualified member whose relative module resolves—and gates it on the same report or rollup outputs; the differential fixtures pin that inference.

## Prevention

- Compare id, symbol, entry point, and full rendered message text against the reference extractor for every `ae-*` id; a check that compares only ids or normalized symbols cannot catch template drift.
- Assert that each message scenario actually fired its named `ae-*` id; an oracle that compares empty rows on both sides passes vacuously.
- Build trigger fixtures from input the reference extractor accepts; verify that the reference emits the message before asserting parity.
- Keep `{@inheritDoc}` and `{@link}` parsing on the configured TSDoc parser path, and cover both bare and declaration-reference forms.
- Cover the output gates: a qualified inline import reports only when the API report or rollup is enabled, while a missing module and an unqualified member stay quiet.
- **What would have caught it:** a full-text differential oracle over all 19 extractor message ids that asserts each target id fires, valid reference fixtures for every trigger, and the positive and negative inline-import cases.

## Related Issues

- [Every message category needs its own configured reporting table](upstream-messages-route-through-configured-tables.md)
- [Forgotten-export exemption is a shape test](forgotten-export-exemption-is-a-shape-test.md)
