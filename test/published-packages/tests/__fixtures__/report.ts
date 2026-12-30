import { Order } from 'effect'
import type { DifferenceSide } from './differences.js'

const EXPORT_DECLARATION =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|type|function|const|let|var|enum|namespace|module)\s+([A-Za-z_$][\w$]*|"[^"]+")/
const EXPORT_LIST = /^export\s*\{\s*(?:([A-Za-z_$][\w$]*)\s+as\s+)?([A-Za-z_$][\w$]*)\s*\}/
const LOCAL_DECLARATION = /^declare\s+(?:abstract\s+)?(?:class|interface|type|function|const|let|var|enum|namespace|module)\s+([A-Za-z_$][\w$]*)/
const UNEXPORTED_DECLARATION = /^(?:abstract\s+)?(?:class|interface|type|function|const|let|var|enum|namespace|module)\s+([A-Za-z_$][\w$]*)/

const codeLinesOf = (text: string): ReadonlyArray<string> => {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''))
  const start = lines.findIndex((line) => line.trimStart().startsWith('```'))
  if (start < 0) return lines
  const end = lines.findIndex((line, index) => index > start && line.trim() === '```')
  return end < 0 ? lines.slice(start + 1) : lines.slice(start + 1, end)
}

const isImportLine = (line: string): boolean => line.startsWith('import ')

type ReportBlock = {
  readonly name: string
  readonly text: string
}

export const reportBlocksOf = (text: string): { readonly imports: ReadonlyArray<string>; readonly blocks: ReadonlyArray<ReportBlock> } => {
  const codeLines = codeLinesOf(text)
  return {
    imports: codeLines.filter(isImportLine),
    blocks: blocksOf(codeLines).map((block, index) => ({
      name: itemNameOf(block) ?? `block ${index + 1}`,
      text: block.join('\n'),
    })),
  }
}

const blocksOf = (lines: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> => {
  const blocks: Array<ReadonlyArray<string>> = []
  let current: Array<string> = []
  for (const line of lines) {
    if (isImportLine(line)) continue
    if (line.trim() === '') {
      if (current.length > 0) blocks.push(current)
      current = []
    } else {
      current.push(line)
    }
  }
  if (current.length > 0) blocks.push(current)
  return blocks
}

const quotedNameOf = (name: string): string => name.replace(/^"|"$/g, '')

const exportedNameOf = (block: ReadonlyArray<string>): string | undefined => {
  for (const line of block) {
    const trimmed = line.trim()
    if (/^export\s+default\b/.test(trimmed)) return 'default'
    const declaration = EXPORT_DECLARATION.exec(trimmed)
    if (declaration?.[1] !== undefined) return quotedNameOf(declaration[1])
    const exportList = EXPORT_LIST.exec(trimmed)
    if (exportList?.[2] !== undefined) return exportList[2]
  }
  return undefined
}

const itemNameOf = (block: ReadonlyArray<string>): string | undefined => {
  const exported = exportedNameOf(block)
  if (exported !== undefined) return exported
  for (const line of block) {
    const trimmed = line.trim()
    const local = LOCAL_DECLARATION.exec(trimmed) ?? UNEXPORTED_DECLARATION.exec(trimmed)
    if (local?.[1] !== undefined) return `local:${local[1]}`
  }
  if (block.every((line) => line.trim().startsWith('//'))) return 'warnings'
  return undefined
}

type ReportItems = {
  readonly byName: ReadonlyMap<string, string>
  readonly order: ReadonlyArray<string>
}

const reportItemsOf = (codeLines: ReadonlyArray<string>): ReportItems => {
  const texts = new Map<string, Array<string>>()
  const order: Array<string> = []
  const blocks = blocksOf(codeLines)
  for (const [index, block] of blocks.entries()) {
    const name = itemNameOf(block) ?? `block ${index + 1}`
    const existing = texts.get(name)
    if (existing === undefined) {
      texts.set(name, [block.join('\n')])
      order.push(name)
    } else {
      existing.push(block.join('\n'))
    }
  }
  const byName = new Map<string, string>()
  for (const [name, parts] of texts) byName.set(name, parts.join('\n\n'))
  return { byName, order }
}

const sortedUnion = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set([...left, ...right])].sort((a, b) => Order.String(a, b))

const importDifferencesOf = (
  oursImports: ReadonlyArray<string>,
  microsoftImports: ReadonlyArray<string>,
): ReadonlyArray<DifferenceSide> => {
  const oursSet = new Set(oursImports)
  const microsoftSet = new Set(microsoftImports)
  const pieces = sortedUnion(oursImports, microsoftImports)
  return pieces.flatMap((piece) => {
    const oursHas = oursSet.has(piece)
    const microsoftHas = microsoftSet.has(piece)
    if (oursHas === microsoftHas) return []
    return [
      {
        piece,
        ours: oursHas ? piece : '<missing>',
        microsoft: microsoftHas ? piece : '<missing>',
      },
    ]
  })
}

const itemDifferencesOf = (
  oursItems: ReportItems,
  microsoftItems: ReportItems,
): ReadonlyArray<DifferenceSide> => {
  const names = sortedUnion([...oursItems.byName.keys()], [...microsoftItems.byName.keys()])
  return names.flatMap((name) => {
    const ours = oursItems.byName.get(name)
    const microsoft = microsoftItems.byName.get(name)
    if (ours === microsoft) return []
    return [
      {
        piece: name,
        ours: ours ?? '<missing>',
        microsoft: microsoft ?? '<missing>',
      },
    ]
  })
}

const sameOrder = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean =>
  left.length === right.length && left.every((name, index) => name === right[index])

export const reportDifferencePartsOf = (texts: {
  readonly ours: string
  readonly microsoft: string
}): ReadonlyArray<DifferenceSide> => {
  const oursCode = codeLinesOf(texts.ours)
  const microsoftCode = codeLinesOf(texts.microsoft)
  const importDiffs = importDifferencesOf(
    oursCode.filter(isImportLine),
    microsoftCode.filter(isImportLine),
  )
  const oursItems = reportItemsOf(oursCode)
  const microsoftItems = reportItemsOf(microsoftCode)
  const orderDiffs: ReadonlyArray<DifferenceSide> = sameOrder(oursItems.order, microsoftItems.order)
    ? []
    : [
        {
          piece: 'order',
          ours: oursItems.order.join(', '),
          microsoft: microsoftItems.order.join(', '),
        },
      ]
  return [...importDiffs, ...itemDifferencesOf(oursItems, microsoftItems), ...orderDiffs]
}
