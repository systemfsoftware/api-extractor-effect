---
title: Package documentation is found from compiler leading comment ranges
date: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor-next"
problem_type: logic_error
component: extraction
symptoms:
  - "A @packageDocumentation comment after a license banner, reference directive or region marker is missing from every rollup"
  - "A package comment after a reference directive is printed on the first declaration instead"
  - "The report prints (No @packageDocumentation comment for this package) even when the entry file has one"
root_cause: logic_error
resolution_type: code_fix
severity: medium
tags: [package-documentation, rollups, typescript-compiler]
---

# Package documentation is found from compiler leading comment ranges

## The wrong assumption

The package comment is the first `/**` comment at the start of the entry file, so a regex anchored at the start of the text finds it. A leading license banner, a `/// <reference ... />` directive or a `//#region` marker occupies the start of the file and makes that regex miss the real comment. When the regex misses it, the declaration comment lookup still sees the JSDoc text and attaches the package comment to the first declaration, so rollup output prints it beside `export declare interface A` instead of at the top.

## How to spot it

- A rollup loses the package comment even though the entry file contains `@packageDocumentation`.
- A rollup starts with `/** The package. @packageDocumentation */ export declare interface A`, with no blank line and no separate package comment.
- The report says no package comment exists while the entry file has one after a banner, directive or region line.
- Both sides of a rollup comparison report `<missing>` for package documentation because a non-documenting comment precedes the real one.

## What would have caught it

- Find the comment with `getLeadingCommentRanges(sourceFile.text, sourceFile.getFullStart())`: skip non-JSDoc comments, take the first JSDoc-style multiline comment, and require `@packageDocumentation`.
- Treat that comment range as package documentation and exclude the same range from declaration comments so the package comment is not printed on the first declaration.
- Use the same finding for the report's missing-comment footer and the comparison's package-documentation extraction on both sides.
- Cover a license banner, a `/// <reference lib="es2022" />` directive and a `//#region` line in one fixture before the package comment.

A misplaced `@packageDocumentation` after an import remains a separate `ae-misplaced-package-tag` message in a later unit; it is not package documentation for the rollup.
