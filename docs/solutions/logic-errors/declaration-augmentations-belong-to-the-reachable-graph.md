---
title: Declaration augmentations belong to the reachable declaration graph, not the top-level statement list
date: 2026-12-30
last_updated: 2026-12-30
category: logic-errors
module: "@systemfsoftware/api-extractor-next"
problem_type: logic_error
component: augmentations
symptoms:
  - "A rollup compiles while a package's declare global or declare module block is absent"
  - "The report never lists an ambient module or global augmentation the entry reaches through an import or reference"
  - "A block's reference to a renamed declaration keeps the old name or breaks the consumer"
  - "A declare module './local.js' block is emitted pointing at a file that does not ship"
  - "A release-tagged member inside an augmentation survives the public rollup"
  - "A nested namespace inside a block gains a second export or exports a member written without one"
  - "export default inside a block loses default"
  - "A script file's ambient module or global declaration is moved into a module rollup or dropped silently"
  - "An unresolved relative module augmentation passes through as written"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [augmentations, declare-global, declare-module, reachability, rollup, report]
---

# Declaration augmentations belong to the reachable declaration graph, not the top-level statement list

## The wrong assumption

A package's public declarations are the top-level declaration statements of its entry and the
modules that entry imports or re-exports. An augmentation is a `ModuleDeclaration`, not a named
declaration statement, and it can live in a script file reachable only through a side-effect
import or a triple-slash reference. Treating the declaration statement list as the whole input
model drops augmentation blocks before any writer runs, so the report and rollup compile and
silently omit behaviour the source promised.

## How to spot it

- A package augments a module it does not own, or a global interface, and the generated rollup
  lacks the block while extraction reports success.
- A file that only runs for its side effects holds the block, or the entry reaches it through a
  `/// <reference>` directive.
- A block names a declaration that the rollup renamed; the block still says the source name or
  the consumer fails to resolve it.
- A block augments a relative module file inside the package; writing the block as-is produces a
  specifier no consumer can resolve because that file does not ship.
- A relative module specifier names a `.ts`, `.mts`, `.cts`, `.tsx`, or missing file: manual
  extension swapping misses it, and the block still cannot ship.
- A script file (no import or export) declares an ambient module, a bodyless module, or a
  top-level interface: moving it into a module rollup changes its meaning or drops it.
- A namespace or `export default` inside a block is rewritten as if it were a top-level entity.
- A member inside the block carries a release tag and appears in the public rollup.
- The same augmentation block appears twice in the published declarations over the same resolved
  declarations, and the report or rollup prints it twice.
- Two blocks have equal source text but name different declarations, and deduplication keeps one
  block against the wrong entry's type.

## Architectural invariants

- **File reachability is an edge walk, not an export list.** Starting from every entry source,
  follow import/re-export specifiers, side-effect imports, `import =` references, triple-slash
  path and type references, and resolved module references. A file belongs to an entry when that
  walk reaches it; its augmentation blocks inherit every owner entry.
- **One model node per augmentation block.** Store its kind, module name when present, owner
  entries, stable sort key, and declaration with resolved references. Report and rollup writers
  render from this model only; they never inspect the syntax tree.
- **A block's identity is its kind, module name, cut declaration content and every reference's
  resolved declaration target.** Equal source text alone never merges blocks: the comment and
  written form must match, and each name in the block must resolve to the same declaration on
  both sides. Two blocks that match are one model node whose owner entries are the union of
  both; the report and rollup write it once. A repeated block is not a second declaration, and
  equal text over different declarations stays two blocks.
- **References inside a block resolve like any other piece.** Cut the block with exports
  preserved and identifier targets intact so a reference to a renamed declaration gets the
  rollup name, while a name declared inside the block stays local text and is never confused
  with a same-named declaration outside it.
- **A block keeps its written modifiers.** `export` and `export default` inside a block stay
  as written. A rollup writer that synthesises `export` for ordinary namespace members must not
  add it when the declaration was cut with exports preserved; a member written without `export`
  stays without it.
- **Script files are declarations, not augmentation sources.** A source file without an import
  or export declares globals. Moving a quoted ambient module into a module rollup turns it into
  an augmentation that cannot resolve, and top-level globals stop being global. Refuse the
  first top-level script declaration with `ScriptGlobalDeclaration`, naming the file, the block
  and the instruction to ship it as its own declaration file.
- **A relative module augmentation is refused before writing.** Every relative specifier is
  refused, resolved or not, because no relative module file ships beside the rollup. Resolve
  through the compiler so `.ts`, `.mts`, `.cts`, and `.tsx` targets are named; fail with a typed
  `LocalModuleAugmentation` naming the file, the block text and the direct declaration change.
- **Missing-export judgment is per owner entry.** A block belongs to the entries whose reachable
  graph holds it. Judge every block reference once for each owner entry against that entry's
  own exports, and name the owner in the finding; pooling exports across entries hides a
  missing export in one entry because a sibling entry exports the type.
- **A consumer sees exactly the blocks its entry reaches.** A block owned by every entry goes
  once into the shared declaration file. A block owned by a smaller owner set goes once into
  its own owner-set file, which imports the names it needs from the shared file; only the
  owner entries' thin files import that owner-set file for its side effect. Copying a block
  into several entry files declares its types and members more than once.
- **Owner-set file names come from entry names only.** Sort each owner set's paths, sort sets
  by their joined paths, and number the files `augmentation.d.ts`, `augmentation-2.d.ts`, ...,
  stepping past names reserved by package.json entries and the shared file. No hash and no
  dependence on file traversal order.
- **Trimming and ordering are model properties.** Block order comes from a stable key, not the
  file system order, and block members pass through the same release-tag trimming as ordinary
  declarations while the block's references count as kept mentions.

## What would have caught it

- Cases where the entry reaches a block through a side-effect import, a referenced declaration
  file, and several entries; expected output asserts the block appears in both report and
  rollup once.
- A two-entry case with a renamed shared declaration, checked by a strict consumer that reads
  the augmented member through the renamed type.
- A multi-entry case whose block names a type only another entry exports, asserting
  `MissingExport` names the owner entry.
- A two-entry owner-only block case and a three-entry two-owner-set case, where strict
  consumers prove the owner sees its block and a non-owner fails to compile when using the
  added member.
- A case whose block names an unexported type, asserting `MissingExport` against the block.
- A local `declare module './local.js'` case and a `./local.ts` case, asserting the typed
  `LocalModuleAugmentation` refusal and its exact target; an unresolved `./nope.js` case asserts
  the same refusal with a rewrite-or-remove instruction.
- Script-file ambient module, bodyless module, and global interface cases, each asserting
  `ScriptGlobalDeclaration` names the file and block.
- A nested namespace block and a block with default export forms, checked against expected
  output and a strict consumer.
- A block with an `@internal` member, asserting the public rollup keeps the block and drops
  only that member.
- A published package whose entry repeats the same global augmentation; extraction writes it
  once to the report and rollup, and its known-difference entry records the single block.
- Two entries with equal block text over different local types, proving both blocks stay with
  their own renamed type and strict consumers of each entry compile alone; and two entries with
  equal block text over one shared imported type, proving one block is written once.
- A consumer compile with `strict` and `skipLibCheck: false` as the final proof: text equality
  alone cannot prove the emitted block still type-checks in consumer code. Compile each rollup
  variant in its own TypeScript program: global augmentations in two variants collide on type
  aliases and produce duplicate-identifier errors in the harness, not the rollup.
