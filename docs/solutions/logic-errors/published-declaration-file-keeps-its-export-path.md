---
title: A published declaration file keeps the path package.json names
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor-next"
problem_type: logic_error
component: rollup-files
symptoms:
  - "A package with an entry ./shared writes its own types to dist/shared-2.d.ts while dist/shared.d.ts holds the shared rollup"
  - "Export paths . and ./index naming one declaration file produce an unnameable dist/index-2.d.ts"
  - "The public rollup filenames differ from the declaration paths package.json exports names"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [rollup-files, multi-entry, package-exports, published-paths]
---

# A published declaration file keeps the path package.json names

## The wrong assumption

Rollup writer file names are private choices that can be uniquified by suffix. Reserving the shared
file name first and renaming any entry that collides puts an entry's declarations in a file that
package.json never names; consumers of that export path get the shared file instead. Giving each
export path its own thin file repeats the same error when two export paths name one declaration
file: the second path can only be satisfied by the same path, and a suffixed copy is written by
nothing that resolves it.

## How to spot it

- The rollup file writer keeps a used-name set and appends `-2`, `-3` to an entry's `entryPoint`.
- A multi-entry package has an entry whose `types` path is also a generated file name, especially
  `shared.d.ts` or `index.d.ts`.
- Two `package.json` export paths resolve to the same declaration file and the output list or
  report has more entry files than distinct declaration files.

## What would have caught it

- Every entry file's name is exactly the declaration path `package.json` exports names; only the
  shared file may suffix `shared` until it is not an entry path.
- Group rollup entry files by their declaration path so duplicate export paths share one file and
  one export set. Different contents for one path are impossible because the file is one
  declaration file.
- Assert the complete written file list, each file's contents, and the absence of any `-2` entry
  file for a package with an entry `./shared` and for a package whose `.` and `./index` name one
  file.
