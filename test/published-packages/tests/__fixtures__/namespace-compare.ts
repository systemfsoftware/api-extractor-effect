import ts from 'typescript-5.9'
import type { DifferenceSide } from './differences.js'
import type { NamespaceEntryMetadata } from './namespace-reachability.js'
import { reportBlocksOf } from './report.js'

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const importAliasSuffix = /\b([A-Za-z_$][\w$]*?)(?:\$|_)\d+\b/g
const declarationExport = /^(\s*)export\s+(?=(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|type|function|const|let|var|enum|namespace|module)\b)/
const topLevelExportList = /^export\s*\{\s*[^}]+\}\s*;?$/

const aliasTargetsOf = (metadata: NamespaceEntryMetadata): ReadonlyMap<string, string> =>
  new Map(metadata.aliases.map(({ alias, name }) => [alias, alias.startsWith('__member_') ? alias.slice('__member_'.length) : name]))

const replaceAliases = (text: string, aliasTargets: ReadonlyMap<string, string>): string => {
  const sorted = [...aliasTargets.entries()].sort((left, right) => right[0].length - left[0].length)
  return sorted.reduce((current, [alias, target]) => {
    if (alias === target) return current
    const pattern = new RegExp(`(?<![\\w$])${escapeRegex(alias)}(?![\\w$])`, 'g')
    return current.replace(pattern, target)
  }, text)
}

const stripSuffixes = (text: string): string => {
  let current = text
  let previous = ''
  while (current !== previous) {
    previous = current
    current = current.replace(importAliasSuffix, '$1')
  }
  return current
}

const normalizeImportAliases = (line: string): string => {
  const match = /^(import(?: type)?\s*)\{([^}]*)\}(\s+from\s+.*)$/.exec(line)
  if (match === null) return line
  const specifiers = (match[2] ?? '')
    .split(',')
    .map((specifier) => specifier.trim())
    .filter((specifier) => specifier !== '')
    .map((specifier) => {
      const alias = /^(.+?)\s+as\s+(.+)$/.exec(specifier)
      if (alias === null) return specifier
      const [, imported, local] = alias
      if (imported !== local) return specifier
      return imported
    })
  return `${match[1]}{ ${specifiers.join(', ')} }${match[3]}`
}

const normalizeImportLine = (line: string, aliasTargets: ReadonlyMap<string, string>): string =>
  normalizeImportAliases(stripSuffixes(replaceAliases(line, aliasTargets)))

const normalizeExportListLine = (line: string): string => {
  const match = /^(\s*export\s*\{)([^}]*)(\}\s*;?)$/.exec(line)
  if (match === null) return line
  const specifiers = (match[2] ?? '')
    .split(',')
    .map((specifier) => specifier.trim())
    .filter((specifier) => specifier !== '')
    .map((specifier) => {
      const alias = /^(.+?)\s+as\s+(.+)$/.exec(specifier)
      if (alias === null) return specifier
      const [, local, exported] = alias
      if (local === undefined || exported === undefined || stripSuffixes(local) !== stripSuffixes(exported)) return specifier
      return exported
    })
  return `${match[1]} ${specifiers.join(', ')} ${match[3]}`
}

const stripDeclarationExport = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  lines
    .filter((line) => !topLevelExportList.test(line))
    .map((line) => line.replace(declarationExport, '$1'))

const namespaceExportRenamesOf = (
  report: string,
  aliasTargets: ReadonlyMap<string, string>,
): ReadonlyMap<string, string> => {
  const lines = replaceAliases(report, aliasTargets).split('\n')
  const renames = new Map<string, string>()
  const namespaceStack: Array<{ readonly name: string; readonly depth: number }> = []
  let depth = 0
  lines.forEach((line) => {
    const namespaceMatch = /^\s*(?:export\s+)?(?:declare\s+)?namespace\s+([A-Za-z_$][\w$]*)\s*\{/.exec(line)
    if (namespaceMatch?.[1] !== undefined) {
      depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length
      namespaceStack.push({ name: namespaceMatch[1], depth })
      return
    }
    const listMatch = /^\s*export\s*\{([^}]*)\}\s*;?\s*$/.exec(line)
    const current = namespaceStack[namespaceStack.length - 1]
    if (listMatch?.[1] !== undefined && current !== undefined) {
      const exportedByLocal = new Map<string, Array<string>>()
      listMatch[1].split(',').map((specifier) => specifier.trim()).filter((specifier) => specifier !== '')
        .forEach((specifier) => {
          const alias = /^(.+?)\s+as\s+(.+)$/.exec(specifier)
          const local = alias?.[1]?.trim() ?? specifier
          const exported = alias?.[2]?.trim() ?? local
          const names = exportedByLocal.get(local) ?? []
          names.push(exported)
          exportedByLocal.set(local, names)
        })
      exportedByLocal.forEach((names) => {
        const canonical = names[0]
        if (canonical === undefined) return
        names.forEach((exported) => {
          const key = `${current.name}.${exported}`
          if (canonical !== exported) renames.set(key, `${current.name}.${canonical}`)
        })
      })
      return
    }
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length
    while (namespaceStack.length > 0 && (namespaceStack[namespaceStack.length - 1]?.depth ?? 0) > depth) {
      namespaceStack.pop()
    }
  })
  return renames
}

const replaceQualifiedAliases = (text: string, renames: ReadonlyMap<string, string>): string => {
  const sorted = [...renames.entries()].sort((left, right) => right[0].length - left[0].length)
  return sorted.reduce((current, [key, target]) => {
    const pattern = new RegExp(`(?<![\\w$])${escapeRegex(key)}(?![\\w$])`, 'g')
    return current.replace(pattern, target)
  }, text)
}

const normalizeBlockRaw = (
  block: string,
  aliasTargets: ReadonlyMap<string, string>,
  qualifiedRenames: ReadonlyMap<string, string>,
): string =>
  stripDeclarationExport(
    replaceQualifiedAliases(replaceAliases(block, aliasTargets), qualifiedRenames).split('\n'),
  )
    .map(normalizeExportListLine)
    .join('\n')

type IdentifierToken = { readonly text: string; readonly exact: boolean }

const identifiersOf = (text: string): ReadonlyArray<IdentifierToken> => {
  const sourceFile = ts.createSourceFile('block.d.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const exactPositions = new Set<number>()
  const localNames = new Set<string>()
  const markName = (name: ts.Node | undefined): void => {
    if (name !== undefined && ts.isIdentifier(name)) exactPositions.add(name.getStart(sourceFile))
  }
  const markLocal = (name: ts.BindingName): void => {
    if (ts.isIdentifier(name)) {
      markName(name)
      localNames.add(name.text)
    }
  }
  const collectDeclarations = (node: ts.Node): void => {
    if (
      ts.isPropertySignature(node) || ts.isPropertyDeclaration(node) || ts.isMethodSignature(node)
      || ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)
      || ts.isPropertyAssignment(node) || ts.isEnumMember(node) || ts.isShorthandPropertyAssignment(node)
    ) {
      markName(node.name)
    }
    if (ts.isPropertyAccessExpression(node)) markName(node.name)
    if (ts.isQualifiedName(node)) markName(node.right)
    if (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) {
      markName(node.propertyName)
      markName(node.name)
    }
    if (ts.isParameter(node)) markLocal(node.name)
    if (ts.isTypeParameterDeclaration(node)) markLocal(node.name)
    ts.forEachChild(node, collectDeclarations)
  }
  collectDeclarations(sourceFile)
  const markLocalReferences = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && localNames.has(node.text) && !exactPositions.has(node.getStart(sourceFile))) {
      const parent = node.parent
      const isQualifiedLeft = parent !== undefined && ts.isQualifiedName(parent) && parent.left === node
      if (!isQualifiedLeft) exactPositions.add(node.getStart(sourceFile))
    }
    ts.forEachChild(node, markLocalReferences)
  }
  markLocalReferences(sourceFile)
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text)
  const tokens: Array<IdentifierToken> = []
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === ts.SyntaxKind.Identifier) {
      tokens.push({ text: scanner.getTokenText(), exact: exactPositions.has(scanner.getTokenPos()) })
    }
  }
  return tokens
}

type ImportShape = {
  readonly imported: ReadonlyArray<string>
  readonly local: ReadonlyArray<string>
}

const importShapeOf = (line: string): ImportShape | undefined => {
  const sourceFile = ts.createSourceFile('import.ts', line, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const statement = sourceFile.statements[0]
  if (statement === undefined || !ts.isImportDeclaration(statement) || statement.importClause === undefined) {
    return undefined
  }
  const imported: Array<string> = []
  const local: Array<string> = []
  if (statement.importClause.name !== undefined) local.push(statement.importClause.name.text)
  const bindings = statement.importClause.namedBindings
  if (bindings !== undefined) {
    if (ts.isNamespaceImport(bindings)) {
      local.push(bindings.name.text)
    } else {
      bindings.elements.forEach((element) => {
        imported.push((element.propertyName ?? element.name).text)
        local.push(element.name.text)
      })
    }
  }
  return { imported, local }
}

type MatchItem = {
  readonly kind: 'block' | 'import'
  readonly raw: string
  readonly key: string
  readonly tokens: ReadonlyArray<IdentifierToken>
  readonly importShape: ImportShape | undefined
}

type NamespaceMatchItem = MatchItem & { readonly index: number; readonly piece: string; readonly block: boolean }

type OursMatchItem = MatchItem & { readonly differenceIndex: number }

type Pair = readonly [string, string]

type MatchCheck =
  | { readonly ok: true; readonly pairs: ReadonlyArray<Pair> }
  | { readonly ok: false; readonly conflict: string }

const pairInto = (
  pairs: Array<Pair>,
  ours: string,
  theirs: string,
  oursToTheirs: ReadonlyMap<string, string>,
  theirsToOurs: ReadonlyMap<string, string>,
  local: Map<string, string>,
): string | undefined => {
  const existingOurs = oursToTheirs.get(ours) ?? local.get(ours)
  if (existingOurs !== undefined && existingOurs !== theirs) return `${ours} paired with ${existingOurs} and ${theirs}`
  const existingTheirs = theirsToOurs.get(theirs)
  if (existingTheirs !== undefined && existingTheirs !== ours) return `${theirs} paired with ${existingTheirs} and ${ours}`
  local.set(ours, theirs)
  pairs.push([ours, theirs])
  return undefined
}

const checkMatch = (
  ours: MatchItem,
  theirs: MatchItem,
  oursToTheirs: ReadonlyMap<string, string>,
  theirsToOurs: ReadonlyMap<string, string>,
): MatchCheck => {
  const pairs: Array<Pair> = []
  const local = new Map<string, string>()
  if (ours.kind !== theirs.kind) return { ok: false, conflict: 'kind differs' }
  if (ours.kind === 'import') {
    const oursShape = ours.importShape
    const theirsShape = theirs.importShape
    if (oursShape === undefined || theirsShape === undefined) return { ok: false, conflict: 'unparsable import' }
    const imported = oursShape.imported.length === theirsShape.imported.length
      && oursShape.imported.every((name, index) => name === theirsShape.imported[index])
    if (!imported) return { ok: false, conflict: `imported names ${oursShape.imported.join(', ')} vs ${theirsShape.imported.join(', ')}` }
    if (oursShape.local.length !== theirsShape.local.length) return { ok: false, conflict: 'local binding count differs' }
    for (const [index, oursName] of oursShape.local.entries()) {
      const theirsName = theirsShape.local[index]
      if (theirsName === undefined) return { ok: false, conflict: 'missing local binding' }
      const conflict = pairInto(pairs, oursName, theirsName, oursToTheirs, theirsToOurs, local)
      if (conflict !== undefined) return { ok: false, conflict }
    }
    return { ok: true, pairs }
  }
  if (ours.tokens.length !== theirs.tokens.length) {
    return { ok: false, conflict: `identifier count ${ours.tokens.length} vs ${theirs.tokens.length}` }
  }
  for (const [index, oursToken] of ours.tokens.entries()) {
    const theirsToken = theirs.tokens[index]
    if (theirsToken === undefined) return { ok: false, conflict: 'missing identifier' }
    if (oursToken.exact || theirsToken.exact) {
      if (!oursToken.exact || !theirsToken.exact || oursToken.text !== theirsToken.text) {
        return { ok: false, conflict: `exact name ${oursToken.text} vs ${theirsToken.text}` }
      }
      continue
    }
    const conflict = pairInto(pairs, oursToken.text, theirsToken.text, oursToTheirs, theirsToOurs, local)
    if (conflict !== undefined) return { ok: false, conflict }
  }
  return { ok: true, pairs }
}

const matchItemsOf = (input: {
  readonly namespaceReport: string
  readonly metadata: NamespaceEntryMetadata
  readonly aliasTargets: ReadonlyMap<string, string>
  readonly qualifiedRenames: ReadonlyMap<string, string>
}): { readonly namespace: ReadonlyArray<NamespaceMatchItem>; readonly namespaceBlocks: ReadonlyArray<NamespaceMatchItem> } => {
  const aliasPatterns = input.metadata.aliases.map(
    ({ alias }) => new RegExp(`(?<![\\w$])${escapeRegex(alias)}(?![\\w$])`),
  )
  const grouped = new Map<string, Array<string>>()
  reportBlocksOf(input.namespaceReport).blocks.forEach((block) => {
    if (!aliasPatterns.some((pattern) => pattern.test(block.text))) return
    const existing = grouped.get(block.name) ?? []
    existing.push(block.text)
    grouped.set(block.name, existing)
  })
  const blocks: Array<NamespaceMatchItem> = []
  grouped.forEach((parts, name) => {
    const raw = normalizeBlockRaw(parts.join('\n\n'), input.aliasTargets, input.qualifiedRenames)
    blocks.push({
      index: blocks.length,
      kind: 'block',
      piece: `local:${replaceAliases(name, input.aliasTargets)}`,
      raw,
      key: stripSuffixes(raw),
      tokens: identifiersOf(raw),
      importShape: undefined,
      block: true,
    })
  })
  const reportImports = reportBlocksOf(input.namespaceReport).imports
  const imports = reportImports.map((line, importIndex): NamespaceMatchItem => {
    const raw = replaceAliases(line, input.aliasTargets)
    return {
      index: blocks.length + importIndex,
      kind: 'import',
      piece: line,
      raw,
      key: normalizeImportLine(line, input.aliasTargets),
      tokens: [],
      importShape: importShapeOf(raw),
      block: false,
    }
  })
  const namespace = [...blocks, ...imports]
  return { namespace, namespaceBlocks: blocks }
}

const printedBlocksOf = (input: {
  readonly report: string
  readonly aliasTargets: ReadonlyMap<string, string>
  readonly qualifiedRenames: ReadonlyMap<string, string>
}): Map<string, number> => {
  const grouped = new Map<string, Array<string>>()
  reportBlocksOf(input.report).blocks.forEach((block) => {
    const existing = grouped.get(block.name) ?? []
    existing.push(block.text)
    grouped.set(block.name, existing)
  })
  const counts = new Map<string, number>()
  grouped.forEach((parts) => {
    const raw = normalizeBlockRaw(parts.join('\n\n'), input.aliasTargets, input.qualifiedRenames)
    const key = stripSuffixes(raw)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  return counts
}

const scoreOf = (check: Extract<MatchCheck, { readonly ok: true }>, ours: MatchItem, theirs: MatchItem): number => {
  if (ours.raw === theirs.raw) return 1_000_000 + check.pairs.length
  const identity = check.pairs.filter(([left, right]) => left === right).length
  return identity * 1_000 + check.pairs.length
}
const sharedPrefixLength = (left: string, right: string): number => {
  const limit = Math.min(left.length, right.length)
  let index = 0
  while (index < limit && left[index] === right[index]) index += 1
  return index
}

export const namespaceMatchedDifferencesOf = (input: {
  readonly differences: ReadonlyArray<DifferenceSide>
  readonly oursReport: string
  readonly namespaceReport: string
  readonly metadata: NamespaceEntryMetadata
}): ReadonlyArray<DifferenceSide> => {
  const aliasTargets = aliasTargetsOf(input.metadata)
  const qualifiedRenames = new Map([
    ...namespaceExportRenamesOf(input.oursReport, aliasTargets),
    ...namespaceExportRenamesOf(input.namespaceReport, aliasTargets),
  ])
  const { namespace, namespaceBlocks } = matchItemsOf({
    namespaceReport: input.namespaceReport,
    metadata: input.metadata,
    aliasTargets,
    qualifiedRenames,
  })
  const printedBlocks = printedBlocksOf({ report: input.oursReport, aliasTargets, qualifiedRenames })
  const oursItems: Array<OursMatchItem> = []
  const oursIndexByDifference = new Map<number, number>()
  input.differences.forEach((difference, differenceIndex) => {
    if (difference.microsoft !== '<missing>' || difference.piece === 'order') return
    if (difference.piece.startsWith('import ')) {
      const raw = replaceAliases(difference.ours, aliasTargets)
      oursIndexByDifference.set(differenceIndex, oursItems.length)
      oursItems.push({
        differenceIndex,
        kind: 'import',
        raw,
        key: normalizeImportLine(difference.ours, aliasTargets),
        tokens: [],
        importShape: importShapeOf(raw),
      })
      return
    }
    if (!difference.piece.startsWith('local:')) return
    const raw = normalizeBlockRaw(difference.ours, aliasTargets, qualifiedRenames)
    oursIndexByDifference.set(differenceIndex, oursItems.length)
    oursItems.push({
      differenceIndex,
      kind: 'block',
      raw,
      key: stripSuffixes(raw),
      tokens: identifiersOf(raw),
      importShape: undefined,
    })
  })
  const namespaceByKey = new Map<string, Array<NamespaceMatchItem>>()
  namespace.forEach((item) => {
    const key = `${item.kind}\0${item.key}`
    const existing = namespaceByKey.get(key) ?? []
    existing.push(item)
    namespaceByKey.set(key, existing)
  })
  const matchedMs = new Set<number>()
  const candidatesFor = (ours: OursMatchItem): ReadonlyArray<NamespaceMatchItem> =>
    (namespaceByKey.get(`${ours.kind}\0${ours.key}`) ?? []).filter((item) => !matchedMs.has(item.index))
  const oursToTheirs = new Map<string, string>()
  const theirsToOurs = new Map<string, string>()
  const matchedOurs = new Map<number, number>()
  const conflicts = new Map<number, { readonly theirs: NamespaceMatchItem; readonly conflict: string }>()
  const consumeMatch = (oursIndex: number, theirs: NamespaceMatchItem, check: Extract<MatchCheck, { readonly ok: true }>): void => {
    matchedMs.add(theirs.index)
    matchedOurs.set(oursIndex, theirs.index)
    check.pairs.forEach(([oursName, theirsName]) => {
      oursToTheirs.set(oursName, theirsName)
      theirsToOurs.set(theirsName, oursName)
    })
    if (theirs.block) {
      const printedCount = printedBlocks.get(theirs.key) ?? 0
      if (printedCount > 0) printedBlocks.set(theirs.key, printedCount - 1)
    }
  }
  const evaluate = (oursIndex: number, theirs: NamespaceMatchItem): MatchCheck =>
    checkMatch(oursItems[oursIndex] as MatchItem, theirs, oursToTheirs, theirsToOurs)
  const pending = new Set(oursItems.keys())
  const propagate = (): void => {
    let progressed = true
    while (progressed) {
      progressed = false
      for (const oursIndex of [...pending].sort((left, right) => left - right)) {
        const ours = oursItems[oursIndex]
        if (ours === undefined) continue
        const candidates = candidatesFor(ours)
        if (candidates.length === 0) {
          pending.delete(oursIndex)
          progressed = true
          continue
        }
        const valid = candidates.flatMap((theirs) => {
          const check = evaluate(oursIndex, theirs)
          return check.ok ? [{ theirs, check }] : []
        })
        if (valid.length !== 1) continue
        pending.delete(oursIndex)
        progressed = true
        const chosen = valid[0]
        if (chosen !== undefined) consumeMatch(oursIndex, chosen.theirs, chosen.check)
      }
    }
  }
  while (pending.size > 0) {
    propagate()
    if (pending.size === 0) break
    const next = [...pending].sort((left, right) => left - right)
      .map((oursIndex) => {
        const ours = oursItems[oursIndex]
        if (ours === undefined) return undefined
        const evaluated = candidatesFor(ours).map((theirs) => ({ theirs, check: evaluate(oursIndex, theirs) }))
        const valid = evaluated
          .filter((entry): entry is { readonly theirs: NamespaceMatchItem; readonly check: Extract<MatchCheck, { readonly ok: true }> } => entry.check.ok)
          .sort((left, right) => scoreOf(right.check, ours, right.theirs) - scoreOf(left.check, ours, left.theirs))
        return { oursIndex, ours, evaluated, valid }
      })
      .find((entry) => entry !== undefined && entry.valid.length > 1)
    if (next !== undefined) {
      pending.delete(next.oursIndex)
      const chosen = next.valid[0]
      if (chosen !== undefined) consumeMatch(next.oursIndex, chosen.theirs, chosen.check)
      continue
    }
    for (const oursIndex of next === undefined ? [...pending].sort((left, right) => left - right) : []) {
      pending.delete(oursIndex)
      const ours = oursItems[oursIndex]
      if (ours === undefined) continue
      const candidates = candidatesFor(ours)
      if (candidates.length === 0) continue
      const evaluated = candidates.map((theirs) => ({ theirs, check: evaluate(oursIndex, theirs) }))
      const chosen = evaluated
        .sort((left, right) =>
          Number(right.theirs.raw === ours.raw) - Number(left.theirs.raw === ours.raw)
          || sharedPrefixLength(right.theirs.raw, ours.raw) - sharedPrefixLength(left.theirs.raw, ours.raw),
        )[0]
      if (chosen !== undefined) {
        matchedMs.add(chosen.theirs.index)
        conflicts.set(oursIndex, { theirs: chosen.theirs, conflict: chosen.check.ok ? '' : chosen.check.conflict })
      }
    }
  }
  const result: Array<DifferenceSide> = []
  input.differences.forEach((difference, differenceIndex) => {
    const oursIndex = oursIndexByDifference.get(differenceIndex)
    if (oursIndex === undefined) {
      result.push(difference)
      return
    }
    if (matchedOurs.has(oursIndex)) return
    const conflict = conflicts.get(oursIndex)
    if (conflict !== undefined) {
      const ours = (oursItems[oursIndex] as OursMatchItem).raw
      result.push({
        piece: difference.piece,
        ours: conflict.conflict === '' ? ours : `${ours}\n// conflict: ${conflict.conflict}`,
        microsoft: conflict.theirs.raw,
      })
      return
    }
    result.push(difference)
  })
  const leftover = namespaceBlocks.flatMap((block) => {
    if (matchedMs.has(block.index)) return []
    const printedCount = printedBlocks.get(block.key) ?? 0
    if (printedCount > 0) {
      printedBlocks.set(block.key, printedCount - 1)
      return []
    }
    return [{ piece: block.piece, ours: '<missing>', microsoft: block.raw }]
  }).sort((left, right) => left.piece.localeCompare(right.piece) || left.microsoft.localeCompare(right.microsoft))
  return [...result, ...leftover]
}
