import type { Node } from 'typescript/ast'
import type { FileIndex, LocalDeclarationRecord } from './file-index.js'
import type { IndexState } from './descriptors.js'
import { exportStatementsOf, type ExportStatement, type ReExportSpecifier } from './syntax-imports.js'
import { exportAssignmentsOf, isDefaultExport, type ExportAssignmentInfo } from './syntax.js'

export const exportTableOf = (input: { readonly state: IndexState; readonly filePath: string }): Map<string, string> => {
  const { state, filePath } = input
  const existing = state.exportTables.get(filePath)
  if (existing !== undefined) return existing
  const table = new Map<string, string>()
  state.exportTables.set(filePath, table)
  buildExportTable(state, filePath, table)
  return table
}

const buildExportTable = (state: IndexState, filePath: string, table: Map<string, string>): void => {
  if (state.building.has(filePath)) return
  state.building.add(filePath)
  populateQueuedExportTable(state, filePath, table)
  state.building.delete(filePath)
}

const populateQueuedExportTable = (state: IndexState, filePath: string, table: Map<string, string>): void => {
  const index = state.indexes.get(filePath)
  if (index === undefined) return
  populateExportTable(state, filePath, index, table)
}

const exportedNameOf = (record: LocalDeclarationRecord): string =>
  [record.isDefault, isDefaultExport(record.node)].some(Boolean) ? 'default' : record.localName

const addDeclarationExport = (table: Map<string, string>, record: LocalDeclarationRecord): void => {
  if (!record.exported) return
  table.set(exportedNameOf(record), `local:${record.symbolId}`)
}

const ensureExportDescriptor = (
  state: IndexState,
  modulePath: string,
  exportName: string,
  isTypeOnly: boolean,
): string => state.descriptors.ensure({ modulePath, importKind: 'named', exportName, isTypeOnly }).key

const addExternalReExport = (
  state: IndexState,
  modulePath: string,
  table: Map<string, string>,
  statement: ExportStatement,
): void => {
  if (statement.star) {
    state.externalStarPaths.add(modulePath)
    return
  }
  statement.specifiers.forEach((specifier) =>
    table.set(
      specifier.exportedName,
      ensureExportDescriptor(state, modulePath, specifier.importedName, specifier.isTypeOnly),
    ),
  )
}

const addTableSpecifier = (
  table: Map<string, string>,
  targetTable: ReadonlyMap<string, string>,
  specifier: ReExportSpecifier,
): void => {
  const key = targetTable.get(specifier.importedName)
  if (key !== undefined) table.set(specifier.exportedName, key)
}

const mergeStarExport = (table: Map<string, string>, targetTable: ReadonlyMap<string, string>): void => {
  targetTable.forEach((key, exportName) => {
    if ([exportName !== 'default', !table.has(exportName)].every(Boolean)) table.set(exportName, key)
  })
}

const resolvedTargetPath = (state: IndexState, statement: ExportStatement): string | undefined => {
  const specifierNode = statement.moduleSpecifier
  return specifierNode === undefined ? undefined : state.resolvedSpecifiers.get(specifierNode)
}

const targetTableFor = (state: IndexState, targetPath: string | undefined): Map<string, string> =>
  targetPath === undefined ? new Map<string, string>() : exportTableOf({ state, filePath: targetPath })

const addRelativeReExport = (
  state: IndexState,
  statement: ExportStatement,
  table: Map<string, string>,
): void => {
  const targetTable = targetTableFor(state, resolvedTargetPath(state, statement))
  if (statement.star) {
    mergeStarExport(table, targetTable)
    return
  }
  statement.specifiers.forEach((specifier) => addTableSpecifier(table, targetTable, specifier))
}

const addModuleExportStatement = (
  state: IndexState,
  modulePath: string,
  table: Map<string, string>,
  statement: ExportStatement,
): void => {
  if (modulePath.startsWith('.')) {
    addRelativeReExport(state, statement, table)
    return
  }
  addExternalReExport(state, modulePath, table, statement)
}

const fallbackLocalKeyOf = (index: FileIndex, node: Node): string | undefined => {
  const record = index.declarations.find((candidate) => candidate.nameNode === node)
  return record === undefined ? undefined : `local:${record.symbolId}`
}

const localKeyOf = (state: IndexState, filePath: string, index: FileIndex, node: Node): string | undefined => {
  const symbolId = index.symbolIdByNode.get(node)
  return symbolId === undefined
    ? fallbackLocalKeyOf(index, node)
    : resolveLocalKey(state, filePath, symbolId)
}

const resolveLocalKey = (state: IndexState, filePath: string, symbolId: number): string | undefined => {
  const index = state.indexes.get(filePath)
  return index === undefined ? undefined : localKeyForIndex(index, symbolId)
}

const localKeyForIndex = (index: FileIndex, symbolId: number): string | undefined =>
  index.declarationsBySymbol.has(symbolId) ? `local:${symbolId}` : undefined

const addLocalSpecifier = (
  state: IndexState,
  filePath: string,
  index: FileIndex,
  table: Map<string, string>,
  specifier: ReExportSpecifier,
): void => {
  const key = localKeyOf(state, filePath, index, specifier.localNameNode)
  if (key !== undefined) table.set(specifier.exportedName, key)
}

const addLocalExportStatement = (
  state: IndexState,
  filePath: string,
  index: FileIndex,
  table: Map<string, string>,
  statement: ExportStatement,
): void => {
  statement.specifiers.forEach((specifier) => addLocalSpecifier(state, filePath, index, table, specifier))
}

const addExportStatementToTable = (
  state: IndexState,
  filePath: string,
  index: FileIndex,
  table: Map<string, string>,
  statement: ExportStatement,
): void => {
  const modulePath = statement.modulePath
  return modulePath === undefined
    ? addLocalExportStatement(state, filePath, index, table, statement)
    : addModuleExportStatement(state, modulePath, table, statement)
}

const addExportAssignmentToTable = (
  state: IndexState,
  filePath: string,
  index: FileIndex,
  table: Map<string, string>,
  assignment: ExportAssignmentInfo,
): void => {
  const key = localKeyOf(state, filePath, index, assignment.localNameNode)
  if (key !== undefined) table.set(assignment.exportedName, key)
}

const populateExportTable = (
  state: IndexState,
  filePath: string,
  index: FileIndex,
  table: Map<string, string>,
): void => {
  index.declarations.forEach((record) => addDeclarationExport(table, record))
  exportStatementsOf(index.sourceFile).forEach((statement) =>
    addExportStatementToTable(state, filePath, index, table, statement),
  )
  exportAssignmentsOf(index.sourceFile).forEach((assignment) =>
    addExportAssignmentToTable(state, filePath, index, table, assignment),
  )
}
