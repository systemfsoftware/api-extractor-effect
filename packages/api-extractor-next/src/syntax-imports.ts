import {
  SyntaxKind, isExportDeclaration, isImportDeclaration, isImportEqualsDeclaration, isNamedExports,
  isNamespaceExport, isNamespaceImport, type ExportDeclaration, type ExportSpecifier,
  type ExternalModuleReference, type ImportClause, type ImportDeclaration, type ImportEqualsDeclaration,
  type ImportSpecifier, type Node, type SourceFile,
} from 'typescript/ast'
import type { ImportInfo } from './model.js'
import { identifierTextOf, stringValueOf } from './syntax.js'

export type SpecifierInfo = {
  readonly modulePath: string
  readonly moduleSpecifier: Node
  readonly sourceFile: SourceFile
  readonly importKind: ImportInfo['importKind']
  readonly exportName: string
  readonly localName: string
  readonly isTypeOnly: boolean
  readonly typeOnlyStyle?: 'phase' | 'inline'
  readonly namespaceExport: boolean
}
export type StarExportInfo = {
  readonly modulePath: string
  readonly moduleSpecifier: Node
  readonly sourceFile: SourceFile
  readonly isTypeOnly: boolean
}
export type FileImportSyntax = {
  readonly specifiersByNode: ReadonlyMap<Node, SpecifierInfo>
  readonly starExports: ReadonlyArray<StarExportInfo>
}
type MutableSyntax = { readonly specifiersByNode: Map<Node, SpecifierInfo>; readonly starExports: Array<StarExportInfo> }
type Entry = { readonly nodes: ReadonlyArray<Node>; readonly info: SpecifierInfo }
type InfoFields = Omit<SpecifierInfo, 'modulePath' | 'moduleSpecifier' | 'sourceFile'>

const textOf = (node: Node, sourceFile: SourceFile): string => identifierTextOf({ node, sourceFile })
const modulePathOf = (moduleSpecifier: Node | undefined): string | undefined => stringValueOf(moduleSpecifier)
const entryOf = (
  nodes: ReadonlyArray<Node>, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile, fields: InfoFields,
): Entry => ({ nodes, info: { modulePath, moduleSpecifier, sourceFile, ...fields } })
const recordSpecifier = (syntax: MutableSyntax, entry: Entry): void => {
  entry.nodes.forEach((node) => syntax.specifiersByNode.set(node, entry.info))
}
const combinedTypeOnly = (phase: boolean, element: { readonly isTypeOnly: boolean }): boolean => phase || element.isTypeOnly
const importedNodeOf = (element: ImportSpecifier | ExportSpecifier): Node => element.propertyName ?? element.name
const isExternalModuleReference = (node: Node): node is ExternalModuleReference => node.kind === SyntaxKind.ExternalModuleReference
const isPhaseTypeOnly = (clause: ImportClause): boolean => clause.phaseModifier === SyntaxKind.TypeKeyword

const defaultEntriesOf = (clause: ImportClause, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile): ReadonlyArray<Entry> => {
  const name = clause.name
  if (name === undefined) return []
  const localName = textOf(name, sourceFile)
  return [entryOf([clause, name], moduleSpecifier, modulePath, sourceFile, {
    importKind: 'default', exportName: localName, localName, isTypeOnly: isPhaseTypeOnly(clause), namespaceExport: false,
  })]
}
const namespaceImportEntry = (
  clause: ImportClause, bindings: Node, name: Node, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): Entry => {
  const localName = textOf(name, sourceFile)
  return entryOf([bindings, name], moduleSpecifier, modulePath, sourceFile, {
    importKind: 'star', exportName: localName, localName, isTypeOnly: isPhaseTypeOnly(clause), namespaceExport: false,
  })
}
const typeOnlyStyleOf = (
  phaseTypeOnly: boolean, elementTypeOnly: boolean,
): { readonly typeOnlyStyle?: 'phase' | 'inline' } =>
  elementTypeOnly ? { typeOnlyStyle: 'inline' } : phaseTypeOnly ? { typeOnlyStyle: 'phase' } : {}
const namedImportEntry = (
  element: ImportSpecifier, phaseTypeOnly: boolean, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): Entry => {
  const exportName = textOf(importedNodeOf(element), sourceFile)
  return entryOf([element, element.name], moduleSpecifier, modulePath, sourceFile, {
    importKind: 'named', exportName, localName: textOf(element.name, sourceFile),
    isTypeOnly: combinedTypeOnly(phaseTypeOnly, element), namespaceExport: false,
    ...typeOnlyStyleOf(phaseTypeOnly, element.isTypeOnly),
  })
}
const namedImportEntries = (
  phaseTypeOnly: boolean, elements: ReadonlyArray<ImportSpecifier>, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): ReadonlyArray<Entry> => elements.map((element) => namedImportEntry(element, phaseTypeOnly, moduleSpecifier, modulePath, sourceFile))
const bindingsEntriesOfClause = (
  clause: ImportClause, bindings: NonNullable<ImportClause['namedBindings']>, defaults: ReadonlyArray<Entry>,
  moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): ReadonlyArray<Entry> =>
  isNamespaceImport(bindings)
    ? [...defaults, namespaceImportEntry(clause, bindings, bindings.name, moduleSpecifier, modulePath, sourceFile)]
    : [...defaults, ...namedImportEntries(isPhaseTypeOnly(clause), bindings.elements, moduleSpecifier, modulePath, sourceFile)]
const importEntriesOfClause = (
  clause: ImportClause, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): ReadonlyArray<Entry> => {
  const defaults = defaultEntriesOf(clause, moduleSpecifier, modulePath, sourceFile)
  const bindings = clause.namedBindings
  if (bindings === undefined) return defaults
  return bindingsEntriesOfClause(clause, bindings, defaults, moduleSpecifier, modulePath, sourceFile)
}
const recordImportClause = (
  syntax: MutableSyntax, clause: ImportClause | undefined, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): void => {
  if (clause === undefined) return
  importEntriesOfClause(clause, moduleSpecifier, modulePath, sourceFile).forEach((entry) => recordSpecifier(syntax, entry))
}
const recordImportDeclaration = (syntax: MutableSyntax, declaration: ImportDeclaration, sourceFile: SourceFile): void => {
  const moduleSpecifier = declaration.moduleSpecifier
  const modulePath = modulePathOf(moduleSpecifier)
  if (modulePath === undefined) return
  recordImportClause(syntax, declaration.importClause, moduleSpecifier, modulePath, sourceFile)
}
const recordImportEqualsReference = (
  syntax: MutableSyntax, declaration: ImportEqualsDeclaration, reference: ExternalModuleReference, sourceFile: SourceFile,
): void => {
  const moduleSpecifier = reference.expression
  const modulePath = modulePathOf(moduleSpecifier)
  if (modulePath === undefined) return
  const localName = textOf(declaration.name, sourceFile)
  recordSpecifier(syntax, entryOf([declaration, declaration.name], moduleSpecifier, modulePath, sourceFile, {
    importKind: 'equals', exportName: localName, localName, isTypeOnly: declaration.isTypeOnly, namespaceExport: false,
  }))
}
const recordImportEquals = (syntax: MutableSyntax, declaration: ImportEqualsDeclaration, sourceFile: SourceFile): void => {
  const reference = declaration.moduleReference
  if (!isExternalModuleReference(reference)) return
  recordImportEqualsReference(syntax, declaration, reference, sourceFile)
}
const reExportEntry = (
  element: ExportSpecifier, statementTypeOnly: boolean, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): Entry => {
  const exportName = textOf(importedNodeOf(element), sourceFile)
  return entryOf([element, element.name], moduleSpecifier, modulePath, sourceFile, {
    importKind: 'named', exportName, localName: textOf(element.name, sourceFile),
    isTypeOnly: combinedTypeOnly(statementTypeOnly, element), namespaceExport: false,
    ...typeOnlyStyleOf(statementTypeOnly, element.isTypeOnly),
  })
}
const recordNamedExports = (
  syntax: MutableSyntax, declaration: ExportDeclaration, elements: ReadonlyArray<ExportSpecifier>,
  moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): void => {
  elements.forEach((element) =>
    recordSpecifier(syntax, reExportEntry(element, declaration.isTypeOnly, moduleSpecifier, modulePath, sourceFile)),
  )
}
const recordNamespaceExport = (
  syntax: MutableSyntax, declaration: ExportDeclaration, clause: NonNullable<ExportDeclaration['exportClause']>,
  moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): void => {
  if (!isNamespaceExport(clause)) return
  const localName = textOf(clause.name, sourceFile)
  recordSpecifier(syntax, entryOf([clause, clause.name], moduleSpecifier, modulePath, sourceFile, {
    importKind: 'star', exportName: localName, localName, isTypeOnly: declaration.isTypeOnly, namespaceExport: true,
  }))
}
const recordExportClause = (
  syntax: MutableSyntax, declaration: ExportDeclaration, clause: NonNullable<ExportDeclaration['exportClause']>,
  moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): void =>
  isNamedExports(clause)
    ? recordNamedExports(syntax, declaration, clause.elements, moduleSpecifier, modulePath, sourceFile)
    : recordNamespaceExport(syntax, declaration, clause, moduleSpecifier, modulePath, sourceFile)
const recordExportWithPath = (
  syntax: MutableSyntax, declaration: ExportDeclaration, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile,
): void => {
  const clause = declaration.exportClause
  if (clause === undefined) {
    syntax.starExports.push({ modulePath, moduleSpecifier, sourceFile, isTypeOnly: declaration.isTypeOnly })
    return
  }
  recordExportClause(syntax, declaration, clause, moduleSpecifier, modulePath, sourceFile)
}
const recordExportModulePath = (
  syntax: MutableSyntax, declaration: ExportDeclaration, moduleSpecifier: Node, modulePath: string | undefined, sourceFile: SourceFile,
): void => {
  if (modulePath === undefined) return
  recordExportWithPath(syntax, declaration, moduleSpecifier, modulePath, sourceFile)
}
const recordExportDeclaration = (syntax: MutableSyntax, declaration: ExportDeclaration, sourceFile: SourceFile): void => {
  const moduleSpecifier = declaration.moduleSpecifier
  if (moduleSpecifier === undefined) return
  recordExportModulePath(syntax, declaration, moduleSpecifier, modulePathOf(moduleSpecifier), sourceFile)
}
const recordExportIfDeclaration = (syntax: MutableSyntax, statement: Node, sourceFile: SourceFile): void => {
  if (isExportDeclaration(statement)) recordExportDeclaration(syntax, statement, sourceFile)
}
const recordNonImportStatement = (syntax: MutableSyntax, statement: Node, sourceFile: SourceFile): void => {
  if (isImportEqualsDeclaration(statement)) {
    recordImportEquals(syntax, statement, sourceFile)
    return
  }
  recordExportIfDeclaration(syntax, statement, sourceFile)
}
const recordStatement = (syntax: MutableSyntax, statement: Node, sourceFile: SourceFile): void => {
  if (isImportDeclaration(statement)) {
    recordImportDeclaration(syntax, statement, sourceFile)
    return
  }
  recordNonImportStatement(syntax, statement, sourceFile)
}
export const importSyntaxOf = (sourceFile: SourceFile): FileImportSyntax => {
  const syntax: MutableSyntax = { specifiersByNode: new Map(), starExports: [] }
  sourceFile.statements.forEach((statement) => recordStatement(syntax, statement, sourceFile))
  return syntax
}
