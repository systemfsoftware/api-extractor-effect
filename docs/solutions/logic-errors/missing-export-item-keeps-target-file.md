---
title: A missing-export item keeps the target file separate from the mentioning file
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor-next"
problem_type: logic_error
component: missing-exports
symptoms:
  - "Microsoft API Extractor exits 1 while building a missing-exports entry that exports an alias from the mentioning declaration's file"
  - "The alias added to a declaration file names a local binding that is not declared in that file"
  - "A missing-export item's sourceFile moves from the unexported declaration's file to the file that mentions it"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [missing-exports, declaration-files, tooling]
---

# A missing-export item keeps the target file separate from the mentioning file

## The wrong assumption

A missing-export item has one file. Pointing `sourceFile` at the declaration that mentions
the unexported symbol is useful for a human-readable message, but the same item is also
machine input: consumers add `export { localName as alias }` to the file that declares the
unexported symbol. Those are two different files. When the mentioning declaration lives in
another file, the added export names a local binding that does not exist there; resolving the
entry then reaches an export TypeScript cannot analyze, and Microsoft API Extractor exits
with an internal error instead of reporting the missing export.

## How to spot it

- A missing-export finding's `sourceFile` and `declaration` come from different entities: one
  from the target symbol's first declaration, the other from the entity whose content mentions
  it.
- A generated missing-exports entry appends `export { ... as __missing_export_N }` to a file
  that imports the symbol under a qualified name or through another module.
- The same package fails only when the queue checks the missing-exports entry; the package's
  original extraction and report succeed.

## What would have caught it

- Keep the target declaration's file on the machine-facing item (`sourceFile`) and add a
  separate field for the file of the declaration that mentions it.
- Use the target file for generated alias exports and the mentioning file only for the printed
  message.
- Assert both files on a missing-export item whose target is declared in a second file, and
  run the missing-exports entry for a multi-entry package whose types are re-exported from
  shared declaration files.
