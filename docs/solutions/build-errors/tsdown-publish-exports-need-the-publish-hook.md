---
title: tsdown publish exports come from the publish hook, not a hand-written map
date: 2026-12-30
category: build-errors
module: "@systemfsoftware/api-extractor-next"
problem_type: build_error
component: tsdown-exports
symptoms:
  - "gritlint source-resolution/publish-config-exports reports publish-exports-not-dist on a package with a tsdown config"
  - "A package has dist, a files list and a tsdown build but no publishConfig.exports"
  - "publishConfig.exports is absent or carries a bare-string subpath or the source condition"
root_cause: build_configuration
resolution_type: code_fix
severity: medium
tags: [tsdown, publishConfig, exports, customExports, gritlint]
---

# tsdown publish exports come from the publish hook, not a hand-written map

## The wrong assumption

Building a package's CLI with `exports: false` and adding `files: ["dist"]` makes the package
consumer-safe; the published export map is either unnecessary while private or can be written by
hand later. In fact the build owns both maps. tsdown calls `customExports` twice: once for the
development `exports` map with the source condition, and once for the publish map with `isPublish:
true`, where generated subpaths are bare strings. A hook that only reshapes the development object
leaves publish subpaths untyped, and a hand-written `publishConfig.exports` drifts from the build.

## How to spot it

- A package has `tsdown.config.ts` and a `dist` output but its `package.json` has no
  `publishConfig.exports`, or an entry in it is a string or retains a condition.
- The tsdown config sets `exports: false` or omits `exports.customExports`, or its `devExports` is
  not the source condition string.
- The built package has a `bin` in `dist` but the library entry package.json exports names is not
  built, so tsdown has no root subpath to generate.

## What would have caught it

- Give tsdown an `exports` object with `devExports` set to the source condition and a
  `customExports` hook that turns every publish subpath string into `{ types, default }` while
  keeping the source condition on the development map; never hand-edit `publishConfig.exports`.
- Build the library entry with declarations so tsdown writes the root export, then let the build
  regenerate both `exports` and `publishConfig.exports`.
- Run gritlint's `source-resolution/publish-config-exports` check before pushing.
