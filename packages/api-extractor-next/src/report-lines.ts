import type { Declaration, DocInfo, Entity, ImportInfo } from './model.js'

const partIf = (include: boolean, part: string): ReadonlyArray<string> => (include ? [part] : [])

const hasOwnReleaseTag = (doc: DocInfo): boolean =>
  [!doc.releaseTagSameAsParent, doc.effectiveReleaseTag !== 'none'].every(Boolean)

const footerPartsOf = (doc: DocInfo): ReadonlyArray<string> => [
  ...partIf(hasOwnReleaseTag(doc), `@${doc.effectiveReleaseTag}`),
  ...partIf(doc.sealed, '@sealed'),
  ...partIf(doc.virtual, '@virtual'),
  ...partIf(doc.override, '@override'),
  ...partIf(doc.eventProperty, '@eventProperty'),
  ...partIf(doc.deprecated, '@deprecated'),
  ...partIf(!doc.documented, '(undocumented)'),
]

const warningsOf = (declaration: Declaration): string =>
  declaration.warnings.map((warning) => `// Warning: ${warning}\n`).join('')

const footerSynopsisOf = (doc: DocInfo): string => {
  const parts = footerPartsOf(doc)
  return parts.length === 0 ? '' : `// ${parts.join(' ')}\n`
}

const withWarnings = (warnings: string, footer: string): string =>
  footer === '' ? warnings : `${warnings}//\n${footer}`

export const synopsisOf = (declaration: Declaration): string => {
  const warnings = warningsOf(declaration)
  const footer = footerSynopsisOf(declaration.doc)
  return warnings === '' ? footer : withWarnings(warnings, footer)
}

const importPrefix = (info: ImportInfo): string => (info.isTypeOnlyEverywhere ? 'import type' : 'import')

const defaultImportLine = (info: ImportInfo, nameForEmit: string): string => {
  const prefix = importPrefix(info)
  return nameForEmit !== info.exportName
    ? `${prefix} { default as ${nameForEmit} } from '${info.modulePath}';`
    : `${prefix} ${info.exportName} from '${info.modulePath}';`
}

const namedImportLine = (info: ImportInfo, nameForEmit: string): string => {
  const prefix = importPrefix(info)
  return nameForEmit === info.exportName
    ? `${prefix} { ${info.exportName} } from '${info.modulePath}';`
    : `${prefix} { ${info.exportName} as ${nameForEmit} } from '${info.modulePath}';`
}

const starImportLine = (info: ImportInfo, nameForEmit: string): string =>
  `${importPrefix(info)} * as ${nameForEmit} from '${info.modulePath}';`

const equalsImportLine = (info: ImportInfo, nameForEmit: string): string =>
  `${importPrefix(info)} ${nameForEmit} = require('${info.modulePath}');`

const topSegmentOf = (text: string): string => {
  const first = text.split('.')[0]
  return first === undefined ? text : first
}

const namedImportTypeLine = (info: ImportInfo, nameForEmit: string): string => {
  const top = topSegmentOf(info.exportName)
  const prefix = importPrefix(info)
  return nameForEmit === top
    ? `${prefix} { ${top} } from '${info.modulePath}';`
    : `${prefix} { ${top} as ${nameForEmit} } from '${info.modulePath}';`
}

const importTypeLine = (info: ImportInfo, nameForEmit: string): string =>
  info.exportName === '' ? starImportLine(info, nameForEmit) : namedImportTypeLine(info, nameForEmit)

const IMPORT_LINES: Record<ImportInfo['importKind'], (info: ImportInfo, nameForEmit: string) => string> = {
  default: defaultImportLine,
  named: namedImportLine,
  star: starImportLine,
  equals: equalsImportLine,
  importType: importTypeLine,
}

export const importLineOf = (input: {
  readonly info: ImportInfo
  readonly nameForEmit: string
}): string => IMPORT_LINES[input.info.importKind](input.info, input.nameForEmit)

const namedExportLine = (entity: Entity, exportName: string): string =>
  entity.nameForEmit !== exportName
    ? `export { ${entity.nameForEmit} as ${exportName} };`
    : `export { ${exportName} };`

const exportLineOf = (entity: Entity, exportName: string): string =>
  exportName === 'default' ? `export default ${entity.nameForEmit};` : namedExportLine(entity, exportName)

export const exportLinesOf = (entity: Entity): ReadonlyArray<string> =>
  entity.shouldInlineExport
    ? []
    : entity.exportNames.map((exportName) => exportLineOf(entity, exportName))
