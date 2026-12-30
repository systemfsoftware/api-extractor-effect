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

const replacerCache = new WeakMap<ReadonlyMap<string, string>, {
  readonly pattern: RegExp
  readonly targets: ReadonlyMap<string, string>
} | undefined>()

const replacerOf = (mapping: ReadonlyMap<string, string>): {
  readonly pattern: RegExp
  readonly targets: ReadonlyMap<string, string>
} | undefined => {
  if (replacerCache.has(mapping)) return replacerCache.get(mapping)
  const pairs = [...mapping.entries()]
    .filter(([from, to]) => from !== to)
    .sort((left, right) => right[0].length - left[0].length)
  const replacer = pairs.length === 0
    ? undefined
    : {
        pattern: new RegExp(`(?<![\\w$])(${pairs.map(([from]) => escapeRegex(from)).join('|')})(?![\\w$])`, 'g'),
        targets: new Map(pairs),
      }
  replacerCache.set(mapping, replacer)
  return replacer
}

const replaceAliases = (text: string, aliasTargets: ReadonlyMap<string, string>): string => {
  const replacer = replacerOf(aliasTargets)
  if (replacer === undefined) return text
  return text.replace(replacer.pattern, (match) => replacer.targets.get(match) ?? match)
}

const stripIdentifierSuffixes = (text: string): string => {
  let current = text
  let previous = ''
  while (current !== previous) {
    previous = current
    current = current.replace(importAliasSuffix, '$1')
  }
  return current
}

const stripSuffixes = (text: string): string => {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text)
  const templateExpressionDepths: Array<number> = []
  let result = ''
  let lastEnd = 0
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === ts.SyntaxKind.TemplateHead) {
      templateExpressionDepths.push(0)
    } else if (templateExpressionDepths.length > 0 && token === ts.SyntaxKind.OpenBraceToken) {
      templateExpressionDepths[templateExpressionDepths.length - 1] = (templateExpressionDepths[templateExpressionDepths.length - 1] ?? 0) + 1
    } else if (templateExpressionDepths.length > 0 && token === ts.SyntaxKind.CloseBraceToken) {
      const depth = templateExpressionDepths[templateExpressionDepths.length - 1] ?? 0
      if (depth > 0) {
        templateExpressionDepths[templateExpressionDepths.length - 1] = depth - 1
      } else {
        token = scanner.reScanTemplateToken(false)
        if (token !== ts.SyntaxKind.TemplateMiddle) templateExpressionDepths.pop()
        continue
      }
    }
    if (token !== ts.SyntaxKind.Identifier) continue
    const tokenText = scanner.getTokenText()
    const stripped = stripIdentifierSuffixes(tokenText)
    if (stripped === tokenText) continue
    const start = scanner.getTokenPos()
    const end = scanner.getTextPos()
    result += text.slice(lastEnd, start) + stripped
    lastEnd = end
  }
  return result + text.slice(lastEnd)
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

const importCandidateKey = (line: string, aliasTargets: ReadonlyMap<string, string>): string =>
  normalizeImportLine(line, aliasTargets).replace(/^import type\b/, 'import')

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
      if (local === undefined || exported === undefined || stripIdentifierSuffixes(local) !== stripIdentifierSuffixes(exported)) return specifier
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
  substituteAliases = true,
): ReadonlyMap<string, string> => {
  const lines = (substituteAliases ? replaceAliases(report, aliasTargets) : report).split('\n')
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
  const replacer = replacerOf(renames)
  if (replacer === undefined) return text
  return text.replace(replacer.pattern, (match) => replacer.targets.get(match) ?? match)
}

const normalizeBlockRaw = (
  block: string,
  aliasTargets: ReadonlyMap<string, string>,
  qualifiedRenames: ReadonlyMap<string, string>,
  substituteAliases = true,
): string => {
  const aliased = substituteAliases ? replaceAliases(block, aliasTargets) : block
  return stripDeclarationExport(
    replaceQualifiedAliases(aliased, qualifiedRenames).split('\n'),
  )
    .map(normalizeExportListLine)
    .join('\n')
}

type SyntaxToken = { readonly text: string; readonly identifier: boolean; readonly exact: boolean }

const tokensOf = (text: string): ReadonlyArray<SyntaxToken> => {
  const sourceFile = ts.createSourceFile('block.d.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const exactPositions = new Set<number>()
  const identifierPositions = new Set<number>()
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
  const collectDeclarations = (node: ts.Node, inNamespace: boolean): void => {
    if (ts.isIdentifier(node)) identifierPositions.add(node.getStart(sourceFile))
    if (
      ts.isPropertySignature(node) || ts.isPropertyDeclaration(node) || ts.isMethodSignature(node)
      || ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)
      || ts.isPropertyAssignment(node) || ts.isEnumMember(node) || ts.isShorthandPropertyAssignment(node)
    ) {
      markName(node.name)
    }
    if (inNamespace && (
      ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isClassDeclaration(node)
      || ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node) || ts.isEnumDeclaration(node)
      || ts.isModuleDeclaration(node)
    )) {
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
    const childInNamespace = inNamespace || ts.isModuleDeclaration(node)
    ts.forEachChild(node, (child) => collectDeclarations(child, childInNamespace))
  }
  collectDeclarations(sourceFile, false)
  const isDeclarationName = (node: ts.Identifier): boolean => {
    const parent = node.parent
    if (parent === undefined || !('name' in parent) || parent.name !== node) return false
    return ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isTypeParameterDeclaration(parent)
      || ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent) || ts.isInterfaceDeclaration(parent)
      || ts.isTypeAliasDeclaration(parent) || ts.isClassDeclaration(parent) || ts.isClassExpression(parent)
      || ts.isEnumDeclaration(parent) || ts.isEnumMember(parent) || ts.isModuleDeclaration(parent)
      || ts.isMethodDeclaration(parent) || ts.isMethodSignature(parent) || ts.isPropertyDeclaration(parent)
      || ts.isPropertySignature(parent) || ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent)
      || ts.isBindingElement(parent) || ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)
      || ts.isImportClause(parent) || ts.isNamespaceImport(parent) || ts.isNamespaceExport(parent)
  }
  const markLocalReferences = (node: ts.Node): void => {
    if (
      ts.isIdentifier(node) && localNames.has(node.text) && !exactPositions.has(node.getStart(sourceFile))
      && !isDeclarationName(node)
    ) {
      const parent = node.parent
      const isQualifiedLeft = parent !== undefined && ts.isQualifiedName(parent) && parent.left === node
      if (!isQualifiedLeft) exactPositions.add(node.getStart(sourceFile))
    }
    ts.forEachChild(node, markLocalReferences)
  }
  markLocalReferences(sourceFile)
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text)
  const templateExpressionDepths: Array<number> = []
  const tokens: Array<SyntaxToken> = []
  let token = scanner.scan()
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.TemplateHead) {
      templateExpressionDepths.push(0)
    } else if (templateExpressionDepths.length > 0 && token === ts.SyntaxKind.OpenBraceToken) {
      templateExpressionDepths[templateExpressionDepths.length - 1] = (templateExpressionDepths[templateExpressionDepths.length - 1] ?? 0) + 1
    } else if (templateExpressionDepths.length > 0 && token === ts.SyntaxKind.CloseBraceToken) {
      const depth = templateExpressionDepths[templateExpressionDepths.length - 1] ?? 0
      if (depth > 0) {
        templateExpressionDepths[templateExpressionDepths.length - 1] = depth - 1
      } else {
        const templateToken = scanner.reScanTemplateToken(false)
        if (templateToken !== ts.SyntaxKind.TemplateMiddle) templateExpressionDepths.pop()
        tokens.push({ text: scanner.getTokenText(), identifier: false, exact: true })
        token = scanner.scan()
        continue
      }
    }
    const start = scanner.getTokenPos()
    const identifier = token === ts.SyntaxKind.Identifier || identifierPositions.has(start)
    tokens.push({
      text: scanner.getTokenText(),
      identifier,
      exact: identifier ? exactPositions.has(start) : true,
    })
    token = scanner.scan()
  }
  return tokens
}

type PairContext = 'value' | 'namespace'

type ImportShape = {
  readonly imported: ReadonlyArray<string>
  readonly local: ReadonlyArray<{ readonly name: string; readonly context: PairContext }>
}

const importShapeOf = (line: string): ImportShape | undefined => {
  const sourceFile = ts.createSourceFile('import.ts', line, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const statement = sourceFile.statements[0]
  if (statement === undefined || !ts.isImportDeclaration(statement) || statement.importClause === undefined) {
    return undefined
  }
  const imported: Array<string> = []
  const local: Array<{ readonly name: string; readonly context: PairContext }> = []
  if (statement.importClause.name !== undefined) {
    local.push({ name: statement.importClause.name.text, context: 'value' })
  }
  const bindings = statement.importClause.namedBindings
  if (bindings !== undefined) {
    if (ts.isNamespaceImport(bindings)) {
      local.push({ name: bindings.name.text, context: 'namespace' })
    } else {
      bindings.elements.forEach((element) => {
        imported.push((element.propertyName ?? element.name).text)
        local.push({ name: element.name.text, context: 'value' })
      })
    }
  }
  return { imported, local }
}

type MatchItem = {
  readonly kind: 'block' | 'import'
  readonly raw: string
  readonly key: string
  readonly tokens: ReadonlyArray<SyntaxToken>
  readonly importShape: ImportShape | undefined
}

type NamespaceMatchItem = MatchItem & { readonly index: number; readonly piece: string; readonly block: boolean }

type OursMatchItem = MatchItem & { readonly differenceIndex: number }

type Pair = readonly [PairContext, string, string]

const pairKey = (context: PairContext, name: string): string => `${context}\0${name}`

type MatchCheck =
  | { readonly ok: true; readonly pairs: ReadonlyArray<Pair> }
  | { readonly ok: false; readonly conflict: string }

const pairInto = (
  pairs: Array<Pair>,
  context: PairContext,
  ours: string,
  theirs: string,
  oursToTheirs: ReadonlyMap<string, string>,
  theirsToOurs: ReadonlyMap<string, string>,
  localOursToTheirs: Map<string, string>,
  localTheirsToOurs: Map<string, string>,
): string | undefined => {
  const oursKey = pairKey(context, ours)
  const theirsKey = pairKey(context, theirs)
  const existingOurs = oursToTheirs.get(oursKey) ?? localOursToTheirs.get(oursKey)
  if (existingOurs !== undefined && existingOurs !== theirs) return `${ours} paired with ${existingOurs} and ${theirs}`
  const existingTheirs = theirsToOurs.get(theirsKey) ?? localTheirsToOurs.get(theirsKey)
  if (existingTheirs !== undefined && existingTheirs !== ours) return `${theirs} paired with ${existingTheirs} and ${ours}`
  localOursToTheirs.set(oursKey, theirs)
  localTheirsToOurs.set(theirsKey, ours)
  pairs.push([context, ours, theirs])
  return undefined
}

const checkMatch = (
  ours: MatchItem,
  theirs: MatchItem,
  oursToTheirs: ReadonlyMap<string, string>,
  theirsToOurs: ReadonlyMap<string, string>,
): MatchCheck => {
  const pairs: Array<Pair> = []
  const localOursToTheirs = new Map<string, string>()
  const localTheirsToOurs = new Map<string, string>()
  if (ours.kind !== theirs.kind) return { ok: false, conflict: 'kind differs' }
  if (ours.kind === 'import') {
    const oursShape = ours.importShape
    const theirsShape = theirs.importShape
    if (oursShape === undefined || theirsShape === undefined) return { ok: false, conflict: 'unparsable import' }
    const imported = oursShape.imported.length === theirsShape.imported.length
      && oursShape.imported.every((name, index) => name === theirsShape.imported[index])
    if (!imported) return { ok: false, conflict: `imported names ${oursShape.imported.join(', ')} vs ${theirsShape.imported.join(', ')}` }
    if (oursShape.local.length !== theirsShape.local.length) return { ok: false, conflict: 'local binding count differs' }
    for (const [index, oursBinding] of oursShape.local.entries()) {
      const theirsBinding = theirsShape.local[index]
      if (theirsBinding === undefined) return { ok: false, conflict: 'missing local binding' }
      if (oursBinding.context !== theirsBinding.context) return { ok: false, conflict: 'local binding kind differs' }
      const conflict = pairInto(
        pairs,
        oursBinding.context,
        oursBinding.name,
        theirsBinding.name,
        oursToTheirs,
        theirsToOurs,
        localOursToTheirs,
        localTheirsToOurs,
      )
      if (conflict !== undefined) return { ok: false, conflict }
    }
    return { ok: true, pairs }
  }
  if (ours.tokens.length !== theirs.tokens.length) {
    return { ok: false, conflict: `identifier count ${ours.tokens.length} vs ${theirs.tokens.length}` }
  }
  for (const [index, oursToken] of ours.tokens.entries()) {
    const theirsToken = theirs.tokens[index]
    if (theirsToken === undefined) return { ok: false, conflict: 'missing token' }
    if (oursToken.identifier !== theirsToken.identifier) {
      return { ok: false, conflict: `token ${oursToken.text} vs ${theirsToken.text}` }
    }
    if (!oursToken.identifier) {
      if (oursToken.text !== theirsToken.text) {
        return { ok: false, conflict: `token ${oursToken.text} vs ${theirsToken.text}` }
      }
      continue
    }
    if (oursToken.exact || theirsToken.exact) {
      if (!oursToken.exact || !theirsToken.exact || oursToken.text !== theirsToken.text) {
        return { ok: false, conflict: `exact name ${oursToken.text} vs ${theirsToken.text}` }
      }
      continue
    }
    const context: PairContext = ours.tokens[index + 1]?.text === '.' ? 'namespace' : 'value'
    const conflict = pairInto(
      pairs,
      context,
      oursToken.text,
      theirsToken.text,
      oursToTheirs,
      theirsToOurs,
      localOursToTheirs,
      localTheirsToOurs,
    )
    if (conflict !== undefined) return { ok: false, conflict }
  }
  return { ok: true, pairs }
}

const matchItemsOf = (input: {
  readonly namespaceReport: string
  readonly metadata: NamespaceEntryMetadata
  readonly aliasTargets: ReadonlyMap<string, string>
  readonly qualifiedRenames: ReadonlyMap<string, string>
  readonly rawQualifiedRenames: ReadonlyMap<string, string>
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
    const text = parts.join('\n\n')
    const raw = normalizeBlockRaw(text, input.aliasTargets, input.rawQualifiedRenames, false)
    const candidate = normalizeBlockRaw(text, input.aliasTargets, input.qualifiedRenames)
    blocks.push({
      index: blocks.length,
      kind: 'block',
      piece: `local:${replaceAliases(name, input.aliasTargets)}`,
      raw,
      key: stripSuffixes(candidate),
      tokens: tokensOf(raw),
      importShape: undefined,
      block: true,
    })
  })
  const reportImports = reportBlocksOf(input.namespaceReport).imports
  const imports = reportImports.map((line, importIndex): NamespaceMatchItem => ({
    index: blocks.length + importIndex,
    kind: 'import',
    piece: line,
    raw: line,
    key: importCandidateKey(line, input.aliasTargets),
    tokens: [],
    importShape: importShapeOf(line),
    block: false,
  }))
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
  const identity = check.pairs.filter(([, left, right]) => left === right).length
  return identity * 1_000 + check.pairs.length
}
const sharedPrefixLength = (left: string, right: string): number => {
  const limit = Math.min(left.length, right.length)
  let index = 0
  while (index < limit && left[index] === right[index]) index += 1
  return index
}

type KnownImportBinding = { readonly identity: string; readonly local: string; readonly context: PairContext }

const importBindingsOf = (line: string): ReadonlyArray<KnownImportBinding> => {
  const sourceFile = ts.createSourceFile('import.ts', line, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const statement = sourceFile.statements[0]
  if (
    statement === undefined || !ts.isImportDeclaration(statement) || statement.importClause === undefined
    || statement.moduleSpecifier === undefined || !ts.isStringLiteral(statement.moduleSpecifier)
  ) {
    return []
  }
  const moduleName = statement.moduleSpecifier.text
  const bindings: Array<KnownImportBinding> = []
  if (statement.importClause.name !== undefined) {
    bindings.push({ identity: `default\0${moduleName}`, local: statement.importClause.name.text, context: 'value' })
  }
  const namedBindings = statement.importClause.namedBindings
  if (namedBindings !== undefined) {
    if (ts.isNamespaceImport(namedBindings)) {
      bindings.push({ identity: `namespace\0${moduleName}`, local: namedBindings.name.text, context: 'namespace' })
    } else {
      namedBindings.elements.forEach((element) => {
        bindings.push({
          identity: `named\0${moduleName}\0${(element.propertyName ?? element.name).text}`,
          local: element.name.text,
          context: 'value',
        })
      })
    }
  }
  return bindings
}

const importIdentitiesOf = (lines: ReadonlyArray<string>): Map<string, ReadonlyArray<KnownImportBinding>> => {
  const byIdentity = new Map<string, Array<KnownImportBinding>>()
  for (const line of lines) {
    for (const binding of importBindingsOf(line)) {
      const bindings = byIdentity.get(binding.identity) ?? []
      if (!bindings.some((existing) => existing.local === binding.local)) bindings.push(binding)
      byIdentity.set(binding.identity, bindings)
    }
  }
  return byIdentity
}

const declaredBlocksOf = (input: {
  readonly report: string
  readonly aliasTargets: ReadonlyMap<string, string>
  readonly qualifiedRenames: ReadonlyMap<string, string>
  readonly acceptedCanonicalNames?: ReadonlySet<string>
}): ReadonlyArray<{ readonly name: string; readonly canonicalName: string; readonly key: string }> =>
  reportBlocksOf(input.report).blocks.flatMap((block) => {
    if (block.name.startsWith('local:') || block.name === 'warnings' || /^block \d+$/.test(block.name)) return []
    const canonicalName = input.aliasTargets.get(block.name) ?? block.name
    if (input.acceptedCanonicalNames !== undefined && !input.acceptedCanonicalNames.has(canonicalName)) return []
    return [{
      name: block.name,
      canonicalName,
      key: normalizeBlockRaw(block.text, input.aliasTargets, input.qualifiedRenames),
    }]
  })

const seedKnownPairs = (input: {
  readonly oursReport: string
  readonly namespaceReport: string
  readonly aliasTargets: ReadonlyMap<string, string>
  readonly qualifiedRenames: ReadonlyMap<string, string>
  readonly oursToTheirs: Map<string, string>
  readonly theirsToOurs: Map<string, string>
}): void => {
  const addPair = (context: PairContext, ours: string, theirs: string): void => {
    const oursKey = pairKey(context, ours)
    const theirsKey = pairKey(context, theirs)
    const existingOurs = input.oursToTheirs.get(oursKey)
    const existingTheirs = input.theirsToOurs.get(theirsKey)
    if ((existingOurs !== undefined && existingOurs !== theirs) || (existingTheirs !== undefined && existingTheirs !== ours)) return
    input.oursToTheirs.set(oursKey, theirs)
    input.theirsToOurs.set(theirsKey, ours)
  }
  const pairImportLocals = (
    context: PairContext,
    oursLocals: ReadonlyArray<string>,
    theirsLocals: ReadonlyArray<string>,
  ): void => {
    const oursRemaining: Array<string> = []
    const theirsRemaining = [...theirsLocals]
    for (const name of oursLocals) {
      const index = theirsRemaining.indexOf(name)
      if (index === -1) {
        oursRemaining.push(name)
        continue
      }
      addPair(context, name, name)
      theirsRemaining.splice(index, 1)
    }
    while (oursRemaining.length > 0 && theirsRemaining.length > 0) {
      const ours = oursRemaining.shift()
      const theirs = theirsRemaining.shift()
      if (ours !== undefined && theirs !== undefined) addPair(context, ours, theirs)
    }
  }
  const oursImports = importIdentitiesOf(reportBlocksOf(input.oursReport).imports)
  const namespaceImports = importIdentitiesOf(reportBlocksOf(input.namespaceReport).imports)
  oursImports.forEach((oursBindings, identity) => {
    const theirsBindings = namespaceImports.get(identity)
    if (theirsBindings === undefined) return
    const context = oursBindings[0]?.context
    if (context === undefined || theirsBindings[0]?.context !== context) return
    pairImportLocals(context, oursBindings.map((binding) => binding.local), theirsBindings.map((binding) => binding.local))
  })
  const oursDeclared = declaredBlocksOf({
    report: input.oursReport,
    aliasTargets: input.aliasTargets,
    qualifiedRenames: input.qualifiedRenames,
  })
  const declaredByKey = new Map<string, Array<string>>()
  declaredBlocksOf({
    report: input.namespaceReport,
    aliasTargets: input.aliasTargets,
    qualifiedRenames: input.qualifiedRenames,
    acceptedCanonicalNames: new Set(oursDeclared.map((block) => block.canonicalName)),
  }).forEach((block) => {
    const key = `${block.canonicalName}\0${block.key}`
    const names = declaredByKey.get(key) ?? []
    if (!names.includes(block.name)) names.push(block.name)
    declaredByKey.set(key, names)
  })
  oursDeclared.forEach((block) => {
    const theirsNames = declaredByKey.get(`${block.canonicalName}\0${block.key}`)
    if (theirsNames === undefined) return
    for (const theirs of theirsNames) addPair('value', block.name, theirs)
  })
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
  const rawQualifiedRenames = new Map([
    ...namespaceExportRenamesOf(input.oursReport, aliasTargets, false),
    ...namespaceExportRenamesOf(input.namespaceReport, aliasTargets, false),
  ])
  const { namespace, namespaceBlocks } = matchItemsOf({
    namespaceReport: input.namespaceReport,
    metadata: input.metadata,
    aliasTargets,
    qualifiedRenames,
    rawQualifiedRenames,
  })
  const printedBlocks = printedBlocksOf({ report: input.oursReport, aliasTargets, qualifiedRenames })
  const oursItems: Array<OursMatchItem> = []
  const oursIndexByDifference = new Map<number, number>()
  input.differences.forEach((difference, differenceIndex) => {
    if (difference.microsoft !== '<missing>' || difference.piece === 'order') return
    if (difference.piece.startsWith('import ')) {
      const raw = difference.ours
      oursIndexByDifference.set(differenceIndex, oursItems.length)
      oursItems.push({
        differenceIndex,
        kind: 'import',
        raw,
        key: importCandidateKey(difference.ours, aliasTargets),
        tokens: [],
        importShape: importShapeOf(raw),
      })
      return
    }
    if (!difference.piece.startsWith('local:')) return
    const raw = normalizeBlockRaw(difference.ours, aliasTargets, rawQualifiedRenames, false)
    const candidate = normalizeBlockRaw(difference.ours, aliasTargets, qualifiedRenames)
    oursIndexByDifference.set(differenceIndex, oursItems.length)
    oursItems.push({
      differenceIndex,
      kind: 'block',
      raw,
      key: stripSuffixes(candidate),
      tokens: tokensOf(raw),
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
  seedKnownPairs({
    oursReport: input.oursReport,
    namespaceReport: input.namespaceReport,
    aliasTargets,
    qualifiedRenames,
    oursToTheirs,
    theirsToOurs,
  })
  const matchedOurs = new Map<number, number>()
  const conflicts = new Map<number, { readonly theirs: NamespaceMatchItem; readonly conflict: string }>()
  const consumeMatch = (oursIndex: number, theirs: NamespaceMatchItem, check: Extract<MatchCheck, { readonly ok: true }>): void => {
    matchedMs.add(theirs.index)
    matchedOurs.set(oursIndex, theirs.index)
    check.pairs.forEach(([context, oursName, theirsName]) => {
      oursToTheirs.set(pairKey(context, oursName), theirsName)
      theirsToOurs.set(pairKey(context, theirsName), oursName)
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
    if (matchedOurs.has(oursIndex)) {
      const matchedIndex = matchedOurs.get(oursIndex)
      const matchedItem = matchedIndex === undefined ? undefined : namespace[matchedIndex]
      const normalizedOurs = normalizeImportLine(difference.ours, aliasTargets)
      const normalizedMicrosoft = matchedItem?.kind === 'import' ? normalizeImportLine(matchedItem.piece, aliasTargets) : normalizedOurs
      if (difference.piece.startsWith('import ') && normalizedOurs !== normalizedMicrosoft) {
        result.push(difference)
      }
      return
    }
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
