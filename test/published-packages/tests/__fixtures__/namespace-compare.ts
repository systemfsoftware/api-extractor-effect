import type { DifferenceSide } from './differences.js'
import type { NamespaceEntryMetadata } from './namespace-reachability.js'
import { reportBlocksOf } from './report.js'

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const importAliasSuffix = /\b([A-Za-z_$][\w$]*?)(?:\$|_)\d+\b/g
const declarationExport = /^(\s*)export\s+(?=(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|type|function|const|let|var|enum|namespace|module)\b)/
const topLevelExportList = /^export\s*\{\s*[^}]+\}\s*;?$/

const naturalAliasTargetsOf = (metadata: NamespaceEntryMetadata): ReadonlyMap<string, string> =>
  new Map(metadata.aliases.map(({ alias, name }) => [alias, name]))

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
      if (imported === undefined || local === undefined || imported !== local) return specifier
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
      if (local === undefined || exported === undefined || local !== exported) return specifier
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
      const opens = (line.match(/\{/g) ?? []).length
      const closes = (line.match(/\}/g) ?? []).length
      depth += opens - closes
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
          const exportedNames = exportedByLocal.get(local) ?? []
          exportedNames.push(exported)
          exportedByLocal.set(local, exportedNames)
        })
      exportedByLocal.forEach((exportedNames) => {
        const canonical = exportedNames[0]
        if (canonical === undefined) return
        exportedNames.forEach((exported) => {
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

const normalizeBlock = (
  block: string,
  aliasTargets: ReadonlyMap<string, string>,
  qualifiedRenames: ReadonlyMap<string, string>,
): string =>
  stripSuffixes(
    stripDeclarationExport(
      replaceQualifiedAliases(replaceAliases(block, aliasTargets), qualifiedRenames).split('\n'),
    ).join('\n'),
  )
    .split('\n')
    .map(normalizeExportListLine)
    .join('\n')

const namespaceBlocksOf = (input: {
  readonly namespaceReport: string
  readonly metadata: NamespaceEntryMetadata
  readonly aliasTargets: ReadonlyMap<string, string>
  readonly qualifiedRenames: ReadonlyMap<string, string>
}): ReadonlyMap<string, number> => {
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
  const texts = new Map<string, number>()
  grouped.forEach((parts) => {
    const normalized = normalizeBlock(parts.join('\n\n'), input.aliasTargets, input.qualifiedRenames)
    texts.set(normalized, (texts.get(normalized) ?? 0) + 1)
  })
  return texts
}

export const namespaceMatchedDifferencesOf = (input: {
  readonly differences: ReadonlyArray<DifferenceSide>
  readonly oursReport: string
  readonly namespaceReport: string
  readonly metadata: NamespaceEntryMetadata
}): ReadonlyArray<DifferenceSide> => {
  const aliasTargets = naturalAliasTargetsOf(input.metadata)
  const qualifiedRenames = new Map([
    ...namespaceExportRenamesOf(input.oursReport, aliasTargets),
    ...namespaceExportRenamesOf(input.namespaceReport, aliasTargets),
  ])
  const namespaceParts = reportBlocksOf(input.namespaceReport)
  const namespaceImports = new Set(
    namespaceParts.imports.map((line) => normalizeImportLine(line, aliasTargets)),
  )
  const remainingBlocks = new Map(namespaceBlocksOf({
    namespaceReport: input.namespaceReport,
    metadata: input.metadata,
    aliasTargets,
    qualifiedRenames,
  }))
  return input.differences.filter((difference) => {
    if (difference.microsoft !== '<missing>') return true
    if (difference.piece === 'order') return true
    if (difference.piece.startsWith('import ')) {
      return !namespaceImports.has(normalizeImportLine(difference.ours, aliasTargets))
    }
    if (!difference.piece.startsWith('local:')) return true
    const normalized = normalizeBlock(difference.ours, aliasTargets, qualifiedRenames)
    const count = remainingBlocks.get(normalized) ?? 0
    if (count === 0) return true
    remainingBlocks.set(normalized, count - 1)
    return false
  })
}
