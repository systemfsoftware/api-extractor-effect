---
title: Every message category needs its own configured reporting table
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: extraction
symptoms:
  - "An undefined TSDoc tag produces no tsdoc-* message even with tsdocMessageReporting configured"
  - "A compiler diagnostic ignores compilerMessageReporting log levels and report routing"
  - "A tsconfig with skipLibCheck false still behaves as if lib checking were skipped"
root_cause: logic_error
resolution_type: code_fix
severity: high
applies_when:
  - Adding or changing a message category in API Extractor
  - Carrying compiler options from tsconfig or api-extractor.json into declaration emit
tags: [message-routing, tsdoc, compiler-diagnostics, skip-lib-check, parity]
---

# Every message category needs its own configured reporting table

The wrong assumption: because extractor messages are the main output, the
extractor message table and its `ae-*` id union describe every diagnostic a run
can produce. TSDoc parser logs and TypeScript compiler diagnostics are separate
message categories: they have their own reporting tables, ids, source
associations, report placement, and exit behavior. Discarding parser logs or
turning a compiler diagnostic into one route rejection removes the category
before `AnalysisMessage`, `messageRoutingOf`, `reportedMessages`,
`consoleMessages`, `messageCounts`, and `reportWarnings` can honor its rule.

The same kind of shortcut hid `compiler.skipLibCheck` and `testMode`: a fixed
`skipLibCheck: true` in declaration emit looks safe for ordinary packages, but
it overrides the configuration the caller supplied.

How to spot it: a configured `tsdocMessageReporting` or
`compilerMessageReporting` rule has no visible effect; a package with an
undefined TSDoc tag or an unknown type reports nothing, reports the wrong
stream, or fails without the configured `logLevel` and `addToApiReportFile`
behavior; a `skipLibCheck: false` fixture and a `skipLibCheck: true` fixture
produce the same result.

What catches it: fixtures for each message category that compare the emitted
id, source association, report placement, console count, and exit code against
upstream while varying `error`, `warning`, `none`, and
`addToApiReportFile`. A compiler-options fixture must show the lib diagnostic
under `skipLibCheck: false` and its suppression under `true`, including
`overrideTsconfig` and a custom `tsconfigFilePath`.
