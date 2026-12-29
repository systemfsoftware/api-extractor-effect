import type { Node } from 'typescript/ast'
import { exportTableOf } from './descriptors-export-table.js'
import type { FileIndex } from './file-index.js'
import type { ImportInfo } from './model.js'
import {
  exportStatementsOf,
  importBindingsOf,
  type ExportStatement,
  type ImportBinding,
} from './syntax-imports.js'
import { importTypeUsesOf, type ImportTypeUse } from './syntax.js'

export type MutableImportDescriptor = {
  readonly key: string
  readonly modulePath: string
  readonly importKind: ImportInfo['importKind']
  readonly exportName: string
  readonly localName: string
  isTypeOnlyEverywhere: boolean
}

export type DescriptorOptions = {
  readonly modulePath: string
  readonly importKind: ImportInfo['importKind']
  readonly exportName: string
  readonly isTypeOnly: boolean
}

export type ImportDescriptorTable = {
  readonly get: (key: string) => MutableImportDescriptor | undefined
  readonly ensure: (options: DescriptorOptions) => MutableImportDescriptor
  readonly values: () => IterableIterator<MutableImportDescriptor>
}

const isStarOrEquals = (importKind: ImportInfo['importKind']): boolean =>
  [importKind === 'star', importKind === 'equals'].some(Boolean)

const starOrEqualsSuffix = (importKind: ImportInfo['importKind']): string => (importKind === 'star' ? '*' : '=')

const nonImportTypeSuffix = (options: DescriptorOptions): string =>
  isStarOrEquals(options.importKind) ? starOrEqualsSuffix(options.importKind) : options.exportName

const firstDotSegment = (text: string): string => {
  const first = text.split('.')[0]
  return first === undefined ? text : first
}

const suffixOf = (options: DescriptorOptions): string =>
  options.importKind === 'importType' ? firstDotSegment(options.exportName) : nonImportTypeSuffix(options)

const descriptorKey = (options: DescriptorOptions): string => `${options.modulePath}:${suffixOf(options)}`

const updateDescriptor = (descriptor: MutableImportDescriptor, isTypeOnly: boolean): MutableImportDescriptor => {
  descriptor.isTypeOnlyEverywhere = [descriptor.isTypeOnlyEverywhere, isTypeOnly].every(Boolean)
  return descriptor
}

const insertDescriptor = (
  byKey: Map<string, MutableImportDescriptor>,
  options: DescriptorOptions,
  key: string,
): MutableImportDescriptor => {
  const descriptor: MutableImportDescriptor = {
    key,
    modulePath: options.modulePath,
    importKind: options.importKind,
    exportName: options.exportName,
    localName: options.exportName,
    isTypeOnlyEverywhere: options.isTypeOnly,
  }
  byKey.set(key, descriptor)
  return descriptor
}

export const makeDescriptorTable = (): ImportDescriptorTable => {
  const byKey = new Map<string, MutableImportDescriptor>()
  return {
    get: (key) => byKey.get(key),
    ensure: (options) => {
      const key = descriptorKey(options)
      const existing = byKey.get(key)
      if (existing !== undefined) return updateDescriptor(existing, options.isTypeOnly)
      return insertDescriptor(byKey, options, key)
    },
    values: () => byKey.values(),
  }
}

export type ExtractionIndex = {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly descriptors: ImportDescriptorTable
  readonly identifierTargets: ReadonlyMap<Node, string>
  readonly importTypeTargets: ReadonlyMap<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly entryExports: ReadonlyArray<{ readonly exportName: string; readonly entityId: string }>
  readonly externalStarPaths: ReadonlyArray<string>
}

type RelativeImport = {
  readonly filePath: string
  readonly targetFile: string
  readonly importedName: string
}

export type IndexState = {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly resolvedSpecifiers: ReadonlyMap<Node, string>
  readonly descriptors: ImportDescriptorTable
  readonly externalBySymbol: Map<number, string>
  readonly relativeImports: Map<number, RelativeImport>
  readonly relativeTargets: Map<number, string>
  readonly importTypeTargets: Map<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly externalStarPaths: Set<string>
  readonly exportTables: Map<string, Map<string, string>>
  readonly building: Set<string>
}

const makeIndexState = (input: {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly resolvedSpecifiers: ReadonlyMap<Node, string>
}): IndexState => ({
  indexes: input.indexes,
  resolvedSpecifiers: input.resolvedSpecifiers,
  descriptors: makeDescriptorTable(),
  externalBySymbol: new Map(),
  relativeImports: new Map(),
  relativeTargets: new Map(),
  importTypeTargets: new Map(),
  externalStarPaths: new Set(),
  exportTables: new Map(),
  building: new Set(),
})

const addExternalBinding = (
  state: IndexState,
  symbolId: number | undefined,
  binding: ImportBinding,
): void => {
  const descriptor = state.descriptors.ensure({
    modulePath: binding.modulePath,
    importKind: binding.kind,
    exportName: binding.exportName,
    isTypeOnly: binding.isTypeOnly,
  })
  if (symbolId !== undefined) state.externalBySymbol.set(symbolId, descriptor.key)
}

const importedNameOfBinding = (binding: ImportBinding): string =>
  binding.kind === 'default' ? 'default' : binding.exportName

const registerNonStarRelativeBinding = (
  state: IndexState,
  filePath: string,
  symbolId: number,
  binding: ImportBinding,
  targetFile: string,
): void => {
  if (binding.kind === 'star') return
  state.relativeImports.set(symbolId, {
    filePath,
    targetFile,
    importedName: importedNameOfBinding(binding),
  })
}

const registerRelativeBinding = (
  state: IndexState,
  filePath: string,
  symbolId: number | undefined,
  binding: ImportBinding,
  targetFile: string,
): void => {
  if (symbolId === undefined) return
  registerNonStarRelativeBinding(state, filePath, symbolId, binding, targetFile)
}

const collectRelativeBinding = (
  state: IndexState,
  filePath: string,
  symbolId: number | undefined,
  binding: ImportBinding,
): void => {
  const targetFile = state.resolvedSpecifiers.get(binding.moduleSpecifier)
  if (targetFile === undefined) return
  registerRelativeBinding(state, filePath, symbolId, binding, targetFile)
}

const collectBinding = (state: IndexState, index: FileIndex, binding: ImportBinding): void => {
  const symbolId = index.symbolIdByNode.get(binding.localNameNode)
  if (binding.modulePath.startsWith('.')) {
    collectRelativeBinding(state, index.filePath, symbolId, binding)
    return
  }
  addExternalBinding(state, symbolId, binding)
}

const collectImportTypeUse = (state: IndexState, use: ImportTypeUse): void => {
  if (use.modulePath.startsWith('.')) return
  const descriptor = state.descriptors.ensure({
    modulePath: use.modulePath,
    importKind: 'importType',
    exportName: use.exportName,
    isTypeOnly: false,
  })
  state.importTypeTargets.set(use.node, { targetId: descriptor.key, nestedQualifier: use.nestedQualifier })
}

const addExternalStarPath = (state: IndexState, modulePath: string): void => {
  state.externalStarPaths.add(modulePath)
}

const registerExternalExportDescriptors = (
  state: IndexState,
  modulePath: string,
  statement: ExportStatement,
): void => {
  if (statement.star) {
    addExternalStarPath(state, modulePath)
    return
  }
  statement.specifiers.forEach((specifier) =>
    state.descriptors.ensure({
      modulePath,
      importKind: 'named',
      exportName: specifier.importedName,
      isTypeOnly: specifier.isTypeOnly,
    }),
  )
}

const collectExternalExportAtPath = (
  state: IndexState,
  modulePath: string,
  statement: ExportStatement,
): void => {
  if (modulePath.startsWith('.')) return
  registerExternalExportDescriptors(state, modulePath, statement)
}

const collectExportStatementDescriptors = (state: IndexState, statement: ExportStatement): void => {
  const modulePath = statement.modulePath
  if (modulePath === undefined) return
  collectExternalExportAtPath(state, modulePath, statement)
}

const collectFile = (state: IndexState, index: FileIndex): void => {
  importBindingsOf(index.sourceFile).forEach((binding) => collectBinding(state, index, binding))
  importTypeUsesOf(index.sourceFile).forEach((use) => collectImportTypeUse(state, use))
  exportStatementsOf(index.sourceFile).forEach((statement) => collectExportStatementDescriptors(state, statement))
}

const hasLocalDeclaration = (state: IndexState, filePath: string, symbolId: number): boolean => {
  const index = state.indexes.get(filePath)
  return index === undefined ? false : index.declarationsBySymbol.has(symbolId)
}

const resolveUncachedRelative = (
  state: IndexState,
  symbolId: number,
  relative: RelativeImport,
): string | undefined => {
  const key = exportTableOf({ state, filePath: relative.targetFile }).get(relative.importedName)
  if (key !== undefined) state.relativeTargets.set(symbolId, key)
  return key
}

const resolveCachedRelative = (
  state: IndexState,
  symbolId: number,
  relative: RelativeImport,
): string | undefined => {
  const cached = state.relativeTargets.get(symbolId)
  return cached === undefined ? resolveUncachedRelative(state, symbolId, relative) : cached
}

const resolveRelativeSymbol = (state: IndexState, symbolId: number): string | undefined => {
  const relative = state.relativeImports.get(symbolId)
  return relative === undefined ? undefined : resolveCachedRelative(state, symbolId, relative)
}

const resolveNonLocalSymbol = (state: IndexState, symbolId: number): string | undefined => {
  const external = state.externalBySymbol.get(symbolId)
  return external === undefined ? resolveRelativeSymbol(state, symbolId) : external
}

const resolveLocalSymbol = (state: IndexState, filePath: string, symbolId: number): string | undefined =>
  hasLocalDeclaration(state, filePath, symbolId) ? `local:${symbolId}` : resolveNonLocalSymbol(state, symbolId)

const addResolvedIdentifier = (
  state: IndexState,
  index: FileIndex,
  targets: Map<Node, string>,
  node: Node,
  symbolId: number,
): void => {
  const target = resolveLocalSymbol(state, index.filePath, symbolId)
  if (target !== undefined) targets.set(node, target)
}

const collectIdentifierTargets = (
  state: IndexState,
  index: FileIndex,
  targets: Map<Node, string>,
): void => {
  index.symbolIdByNode.forEach((symbolId, node) => addResolvedIdentifier(state, index, targets, node, symbolId))
  index.declarations.forEach((record) => targets.set(record.nameNode, `local:${record.symbolId}`))
}

export const buildExtractionIndex = (input: {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly resolvedSpecifiers: ReadonlyMap<Node, string>
  readonly entryPath: string
}): ExtractionIndex => {
  const state = makeIndexState(input)
  input.indexes.forEach((index) => collectFile(state, index))
  const entryTable = exportTableOf({ state, filePath: input.entryPath })
  const entryExports = [...entryTable.entries()].map(([exportName, entityId]) => ({ exportName, entityId }))
  const identifierTargets = new Map<Node, string>()
  input.indexes.forEach((index) => collectIdentifierTargets(state, index, identifierTargets))
  return {
    indexes: input.indexes,
    descriptors: state.descriptors,
    identifierTargets,
    importTypeTargets: state.importTypeTargets,
    entryExports,
    externalStarPaths: [...state.externalStarPaths].sort(),
  }
}
