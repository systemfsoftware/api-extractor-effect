---
title: CLI parity includes stream framing, ANSI output and driver logger silence
date: 2026-12-21
category: logic-errors
module: "@systemfsoftware/api-extractor"
problem_type: logic_error
component: cli
symptoms:
  - "The CLI banner appears only in some help paths or has no ANSI styling when output is piped"
  - "Usage text and the error line are on the wrong streams or lack the trailing blank line"
  - "A successful extraction prints rolldown-plugin-dts info or experimental warnings"
root_cause: logic_error
resolution_type: code_fix
severity: medium
applies_when:
  - Comparing command-line stdout and stderr against @microsoft/api-extractor
  - Adding a bundler or compiler adapter that accepts a logger
  - Changing help text, usage errors, completion lines, or verbose output
tags: [cli, parity, ansi, stderr, rolldown-plugin-dts, logging]
---

# CLI parity includes stream framing, ANSI output and driver logger silence

The wrong assumption: matching the wording of messages is enough for command-line
parity. The reference entry point prints its banner before parsing, even when
argument parsing fails, and its color helper emits ANSI sequences even when
stdout or stderr is redirected. Usage blocks go to stdout while the diagnostic
line goes to stderr with a trailing blank line. Argument errors also follow the
reference grammar: an unknown global flag becomes "too few arguments", `run`
does not accept a positional folder, and missing option values name the option
pair. A `--typescript-compiler-folder` path is validated before configuration
lookup.

The same assumption hides output from dependencies: giving a bundler plugin no
logger lets its default logger write info and experimental warnings into the
extraction streams. A silent logger belongs in the adapter so successful runs
match the reference byte for byte.

How to spot it: compare raw stdout, stderr, and exit codes from subprocesses
rather than normalized prose, including help, usage failures, overwrite
failures, report changes, and verbose modes with piped output. If an adapter
passes no logger to a driver, run a successful extraction and look for lines no
reference tool prints.

What catches it: a subprocess differential test that runs both CLIs on separate
temporary packages and compares exit code, stdout, and stderr after replacing
only the temporary root and version strings. Include help and argument errors,
`init` overwrite, config discovery, report-change behavior, verbose and
diagnostics output, and an extraction whose rollup uses TypeScript 7.
