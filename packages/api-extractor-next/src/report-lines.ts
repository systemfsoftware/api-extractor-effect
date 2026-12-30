import type { Declaration, DocInfo, Entity, ImportInfo } from './model.js'

const partIf = (include: boolean, part: string): ReadonlyArray<string> => (include ? [part] : [])
const hasOwnReleaseTag = (doc: DocInfo): boolean => !doc.releaseTagSameAsParent && doc.effectiveReleaseTag !== 'none'
const footerPartsOf = (doc: DocInfo): ReadonlyArray<string> => [
  ...partIf(hasOwnReleaseTag(doc), `@${doc.effectiveReleaseTag}`), ...partIf(doc.sealed, '@sealed'),
  ...partIf(doc.virtual, '@virtual'), ...partIf(doc.override, '@override'),
  ...partIf(doc.eventProperty, '@eventProperty'), ...partIf(doc.deprecated, '@deprecated'),
  ...partIf(!doc.documented, '(undocumented)'),
]
const warningsOf = (declaration: Declaration): string =>
  declaration.warnings.map((warning) => `// Warning: ${warning}\n`).join('')
const footerSynopsisOf = (doc: DocInfo): string => {
  const parts = footerPartsOf(doc)
  return parts.length === 0 ? '' : `// ${parts.join(' ')}\n`
}
const withWarnings = (warnings: string, footer: string): string => (footer === '' ? warnings : `${warnings}//\n${footer}`)
export const synopsisOf = (declaration: Declaration): string => {
  const warnings = warningsOf(declaration)
  const footer = footerSynopsisOf(declaration.doc)
  return warnings === '' ? footer : withWarnings(warnings, footer)
}
const importPrefix = (info: ImportInfo): string => (info.isTypeOnlyEverywhere ? 'import type' : 'import')
const namedImportPrefix = (info: ImportInfo): string =>
  info.isTypeOnlyEverywhere && info.typeOnlyStyle !== 'inline' ? 'import type' : 'import'
const defaultImportLine = (info: ImportInfo, nameForEmit: string): string => {
  const prefix = importPrefix(info)
  return nameForEmit !== info.exportName
    ? `${prefix} { default as ${nameForEmit} } from '${info.modulePath}';`
    : `${prefix} ${info.exportName} from '${info.modulePath}';`
}
const namedSpecifier = (info: ImportInfo, clause: string): string =>
  info.isTypeOnlyEverywhere && info.typeOnlyStyle === 'inline' ? `type ${clause}` : clause
const namedImportLine = (info: ImportInfo, nameForEmit: string): string => {
  const clause = nameForEmit === info.exportName ? info.exportName : `${info.exportName} as ${nameForEmit}`
  return `${namedImportPrefix(info)} { ${namedSpecifier(info, clause)} } from '${info.modulePath}';`
}
const starImportLine = (info: ImportInfo, nameForEmit: string): string =>
  `${importPrefix(info)} * as ${nameForEmit} from '${info.modulePath}';`
const equalsImportLine = (info: ImportInfo, nameForEmit: string): string =>
  `${importPrefix(info)} ${nameForEmit} = require('${info.modulePath}');`
const topSegmentOf = (text: string): string => text.split('.')[0] ?? text
const namedImportTypeLine = (info: ImportInfo, nameForEmit: string): string => {
  const top = topSegmentOf(info.exportName)
  const clause = nameForEmit === top ? top : `${top} as ${nameForEmit}`
  return `${namedImportPrefix(info)} { ${namedSpecifier(info, clause)} } from '${info.modulePath}';`
}
const importTypeLine = (info: ImportInfo, nameForEmit: string): string =>
  info.exportName === '' ? starImportLine(info, nameForEmit) : namedImportTypeLine(info, nameForEmit)
const IMPORT_LINES: Record<ImportInfo['importKind'], (info: ImportInfo, nameForEmit: string) => string> = {
  default: defaultImportLine, named: namedImportLine, star: starImportLine, equals: equalsImportLine, importType: importTypeLine,
}
export const importLineOf = (input: { readonly info: ImportInfo; readonly nameForEmit: string }): string =>
  IMPORT_LINES[input.info.importKind](input.info, input.nameForEmit)
const exportClauseOf = (entity: Entity, exportName: string): string =>
  entity.nameForEmit !== exportName ? `${entity.nameForEmit} as ${exportName}` : exportName
const exportKeywordOf = (typeOnly: boolean): string => (typeOnly ? 'export type' : 'export')
const namedExportLine = (entity: Entity, exportName: string, typeOnly: boolean): string =>
  `${exportKeywordOf(typeOnly)} { ${exportClauseOf(entity, exportName)} }`
const defaultExportLine = (entity: Entity, typeOnly: boolean): string =>
  typeOnly ? `export type { ${entity.nameForEmit} as default }` : `export default ${entity.nameForEmit};`
const exportLineOf = (
  entity: Entity, exportName: string, typeOnlyNames: ReadonlyArray<string>,
): string => {
  const typeOnly = typeOnlyNames.includes(exportName)
  return exportName === 'default'
    ? defaultExportLine(entity, typeOnly)
    : namedExportLine(entity, exportName, typeOnly)
}
export type ExportLinesForOptions = {
  readonly entity: Entity
  readonly exportNames: ReadonlyArray<string>
  readonly typeOnlyNames?: ReadonlyArray<string>
  readonly inline?: boolean
}
export const exportLinesFor = (options: ExportLinesForOptions): ReadonlyArray<string> => {
  const typeOnlyNames = options.typeOnlyNames ?? options.entity.typeOnlyExportNames
  const inline = options.inline ?? options.entity.shouldInlineExport
  return inline
    ? []
    : options.exportNames.map((exportName) => exportLineOf(options.entity, exportName, typeOnlyNames))
}
export const exportLinesOf = (entity: Entity): ReadonlyArray<string> =>
  exportLinesFor({ entity, exportNames: entity.exportNames })
