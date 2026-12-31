---
title: The CLI version must come from the package manifest, not a literal passed to the command runner
date: 2026-12-30
category: logic-errors
module: cli
problem_type: logic_error
component: cli
symptoms:
  - "`api-extractor --version` prints `api-extractor v0.0.0` regardless of the package version"
root_cause: logic_error
resolution_type: code_fix
severity: medium
tags: [cli, version, package-manifest]
---

# The CLI version must come from the package manifest

## Wrong assumption

The command runner is assumed to read the package version by itself, so the version option
passed to `Command.runWith` is treated as a harmless placeholder. It is not: the runner
prints the literal it is given. A literal `0.0.0` never follows the package manifest and
silently reports the wrong version in every release.

## How to spot it

The version shown by `--version` disagrees with the package's `package.json`. In the CLI
entry, `Command.runWith` receives a string literal for `version` instead of a value read
from the manifest.

## What would have caught it

An integration test that runs the built CLI with `--version`, reads the package manifest
independently, and asserts the output names the manifest's version. Comparing against the
manifest rather than a repeated literal also keeps the assertion true across releases.
