---
title: Name resolution belongs to the checker, not a syntax walk
date: 2026-12-29
category: logic-errors
module: api-extractor-next resolver
problem_type: logic_error
component: resolver
severity: high
applies_when:
  - Resolving imports, re-exports or name clashes for an API report
  - A syntax-only pass decides whether a module specifier is local or external
  - A declaration walker drops namespace imports or loses aliases behind export star
symptoms:
  - Unresolved references, unrenamed name clashes and names lost behind export *
  - import * as ns from a relative file disappears without an error
root_cause: wrong_abstraction
tags: [typescript-checker, api-extractor, resolution, namespace-imports]
---

# Name resolution belongs to the checker

## Problem and boundary

A report's names are TypeScript symbol identities, not spellings inside one file. Reconstructing aliases with an export table, a visited set and a path check cannot reproduce declaration merging, module resolution, re-exports, self references or namespace imports. The failure is silent for the cases the hand-built table never learned: a relative `import * as ns` alias had no non-star binding entry, so it vanished, and a specifier that was local by path but external by package identity crossed the wrong branch.

## Mechanism

1. A syntax-only resolver treats a relative import as a local declaration table lookup. A namespace import aliases a module symbol, not a local symbol, so the non-star relative binding path drops it; the checker represents both through `getImmediateAliasedSymbol`.
2. An export table rebuilt from source misses symbols the compiler merged, shadowed or reached through export star or cycles. Only `checker.getExportsOfModule(moduleSymbol)` sees the same export set as TypeScript.
3. Deciding local versus external from `modulePath.startsWith('.')` confuses syntax with identity. A path alias or a package importing itself fails that test. The resolved declaration file (or program resolution of the specifier) decides, compared with the package's file set.
4. Manual alias chasing loses declaration-merging identity. Follow each alias once with `checker.getImmediateAliasedSymbol`, cached by symbol id, and stop only at the import or export specifier whose module resolves outside the package. That single boundary node supplies module path, imported name, import kind and type-only status.
5. A namespace alias resolves to a module symbol; its members are the module's `getExportsOfModule` exports, not a reconstructed list of local declarations.

## Architectural invariants

**One resolution oracle.** The syntax reader may describe one import or export specifier at a boundary and the printed external star-export lines. It must never decide what a name means or whether a module is local. `checker.getSymbolAtLocation` answers every identifier, `getExportsOfModule` answers entry and namespace exports, and `getSymbolsInScope` answers globals.

**Identity follows the symbol graph.** Entry points start from `getSymbolAtLocation(entrySourceFile)`. Every alias follows `getImmediateAliasedSymbol` at most once per symbol and is cached by symbol id. Local names become entity ids from the checker's symbol identity; external names become descriptors keyed by their boundary specifier; namespace aliases become module entities whose members come from `getExportsOfModule`.

**Stop at the boundary, not at a path spelling.** The walk ends at the first import or export specifier whose resolved target leaves the package. Local aliases keep following; external boundaries become import or namespace symbols. A namespace import resolves through its module symbol, never through a path prefix test.

## What would have caught it

- Comparing the generated report against Microsoft API Extractor with the known-differences list empty. A package using a relative `import * as ns`, an `export *` chain, a path alias or a self-import exposes any dropped alias, unresolved reference or unrenamed clash immediately.
- A fixed model/report state containing a relative namespace import and a re-export chain catches the namespace-import drop and the shadowed-name path that a syntax-only table maps to the wrong symbol.
- The name-assignment law that final names are distinct and free ideals stay unchanged guards the rename output after symbol identity is resolved.
