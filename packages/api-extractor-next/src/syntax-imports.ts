import {
  SyntaxKind,
  isExportDeclaration,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isNamedExports,
  isNamedImports,
  isNamespaceExport,
  isNamespaceImport,
  type ExportDeclaration,
  type ExportSpecifier,
  type ExternalModuleReference,
  type ImportClause,
  type ImportDeclaration,
  type ImportEqualsDeclaration,
  type ImportSpecifier,
  type Node,
  type NamespaceExport,
  type NamespaceImport,
  type NamedExports,
  type NamedImports,
  type SourceFile,
} from 'typescript/ast'
import { identifierTextOf, stringValueOf } from './syntax.js'

export type ImportBinding = {
  readonly localNameNode: Node
  readonly localName: string
  readonly exportName: string
  readonly kind: 'named' | 'default' | 'star' | 'equals'
  readonly isTypeOnly: boolean
  readonly modulePath: string
  readonly moduleSpecifier: Node
}

const isExternalModuleReferenceNode = (node: Node): node is ExternalModuleReference =>
  node.kind === SyntaxKind.ExternalModuleReference

const equalsBindingOf = (
  declaration: ImportEqualsDeclaration,
  moduleReference: ExternalModuleReference,
  modulePath: string,
  sourceFile: SourceFile,
): ImportBinding => {
  const localName = identifierTextOf({ node: declaration.name, sourceFile })
  return {
    localNameNode: declaration.name,
    localName,
    exportName: localName,
    kind: 'equals',
    isTypeOnly: declaration.isTypeOnly,
    modulePath,
    moduleSpecifier: moduleReference,
  }
}

const equalsBindingAtPath = (
  declaration: ImportEqualsDeclaration,
  moduleReference: ExternalModuleReference,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  const modulePath = stringValueOf(moduleReference.expression)
  return modulePath === undefined
    ? []
    : [equalsBindingOf(declaration, moduleReference, modulePath, sourceFile)]
}

const equalsBindingsOf = (
  declaration: ImportEqualsDeclaration,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  const moduleReference = declaration.moduleReference
  if (!isExternalModuleReferenceNode(moduleReference)) return []
  return equalsBindingAtPath(declaration, moduleReference, sourceFile)
}

const defaultBindingOf = (
  name: Node | undefined,
  isTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  if (name === undefined) return []
  const localName = identifierTextOf({ node: name, sourceFile })
  return [
    {
      localNameNode: name,
      localName,
      exportName: localName,
      kind: 'default',
      isTypeOnly,
      modulePath,
      moduleSpecifier,
    },
  ]
}

const namespaceBindingOf = (
  bindings: NamedImports | NamespaceImport,
  isTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  if (!isNamespaceImport(bindings)) return []
  const localName = identifierTextOf({ node: bindings.name, sourceFile })
  return [
    {
      localNameNode: bindings.name,
      localName,
      exportName: localName,
      kind: 'star',
      isTypeOnly,
      modulePath,
      moduleSpecifier,
    },
  ]
}

const namedSpecifierBinding = (
  element: ImportSpecifier,
  phaseTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ImportBinding => {
  const importedNameNode = element.propertyName ?? element.name
  return {
    localNameNode: element.name,
    localName: identifierTextOf({ node: element.name, sourceFile }),
    exportName: identifierTextOf({ node: importedNameNode, sourceFile }),
    kind: 'named',
    isTypeOnly: [phaseTypeOnly, element.isTypeOnly].some(Boolean),
    modulePath,
    moduleSpecifier,
  }
}

const namedBindingsOf = (
  bindings: NamedImports,
  phaseTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> =>
  bindings.elements.map((element) =>
    namedSpecifierBinding(element, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile),
  )

const namedBindingArrayOf = (
  bindings: NamedImports | NamespaceImport,
  phaseTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> =>
  isNamedImports(bindings)
    ? namedBindingsOf(bindings, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile)
    : []

const namedBindingListOf = (
  bindings: NonNullable<ImportClause['namedBindings']>,
  phaseTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> =>
  isNamespaceImport(bindings)
    ? namespaceBindingOf(bindings, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile)
    : namedBindingArrayOf(bindings, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile)

const namedBindingsFieldOf = (
  clause: ImportClause,
  phaseTypeOnly: boolean,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  const bindings = clause.namedBindings
  return bindings === undefined
    ? []
    : namedBindingListOf(bindings, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile)
}

const bindingsOfClause = (
  clause: ImportClause,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  const phaseTypeOnly = clause.phaseModifier === SyntaxKind.TypeKeyword
  return [
    ...defaultBindingOf(clause.name, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile),
    ...namedBindingsFieldOf(clause, phaseTypeOnly, modulePath, moduleSpecifier, sourceFile),
  ]
}

const bindingsOfImportDeclaration = (
  declaration: ImportDeclaration,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> => {
  const moduleSpecifier = declaration.moduleSpecifier
  const modulePath = stringValueOf(moduleSpecifier)
  return modulePath === undefined
    ? []
    : bindingsOfImportClause(declaration.importClause, modulePath, moduleSpecifier, sourceFile)
}

const bindingsOfImportClause = (
  clause: ImportClause | undefined,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ImportBinding> =>
  clause === undefined ? [] : bindingsOfClause(clause, modulePath, moduleSpecifier, sourceFile)

const importDeclarationBindingsOf = (statement: Node, sourceFile: SourceFile): ReadonlyArray<ImportBinding> =>
  isImportDeclaration(statement) ? bindingsOfImportDeclaration(statement, sourceFile) : []

const importBindingsOfStatement = (statement: Node, sourceFile: SourceFile): ReadonlyArray<ImportBinding> =>
  isImportEqualsDeclaration(statement)
    ? equalsBindingsOf(statement, sourceFile)
    : importDeclarationBindingsOf(statement, sourceFile)

export const importBindingsOf = (sourceFile: SourceFile): ReadonlyArray<ImportBinding> =>
  sourceFile.statements.flatMap((statement) => importBindingsOfStatement(statement, sourceFile))

export type ReExportSpecifier = {
  readonly node: Node
  readonly importedName: string
  readonly exportedName: string
  readonly isTypeOnly: boolean
  readonly hasModuleSpecifier: boolean
  readonly localNameNode: Node
}

export type ExportStatement = {
  readonly statement: Node
  readonly modulePath?: string
  readonly moduleSpecifier?: Node
  readonly isTypeOnly: boolean
  readonly star: boolean
  readonly namespaceExportName?: string
  readonly specifiers: ReadonlyArray<ReExportSpecifier>
}

const modulePathField = (modulePath: string | undefined): { readonly modulePath?: string } =>
  modulePath === undefined ? {} : { modulePath }

const moduleSpecifierField = (moduleSpecifier: Node | undefined): { readonly moduleSpecifier?: Node } =>
  moduleSpecifier === undefined ? {} : { moduleSpecifier }

const reExportSpecifierOf = (
  element: ExportSpecifier,
  sourceFile: SourceFile,
  modulePath: string | undefined,
  statementTypeOnly: boolean,
): ReExportSpecifier => {
  const localNameNode = element.propertyName ?? element.name
  return {
    node: element,
    importedName: identifierTextOf({ node: localNameNode, sourceFile }),
    exportedName: identifierTextOf({ node: element.name, sourceFile }),
    isTypeOnly: [statementTypeOnly, element.isTypeOnly].some(Boolean),
    hasModuleSpecifier: modulePath !== undefined,
    localNameNode,
  }
}

const namedExportsOf = (
  clause: NamedExports,
  statement: ExportDeclaration,
  modulePath: string | undefined,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> => [
  {
    statement,
    ...modulePathField(modulePath),
    ...moduleSpecifierField(statement.moduleSpecifier),
    isTypeOnly: statement.isTypeOnly,
    star: false,
    specifiers: clause.elements.map((element) =>
      reExportSpecifierOf(element, sourceFile, modulePath, statement.isTypeOnly),
    ),
  },
]

const namespaceExportWithSpecifier = (
  clause: NamespaceExport,
  statement: ExportDeclaration,
  modulePath: string,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> => [
  {
    statement,
    modulePath,
    moduleSpecifier,
    isTypeOnly: statement.isTypeOnly,
    star: false,
    namespaceExportName: identifierTextOf({ node: clause.name, sourceFile }),
    specifiers: [],
  },
]

const namespaceExportFromPath = (
  clause: NamespaceExport,
  statement: ExportDeclaration,
  modulePath: string | undefined,
  moduleSpecifier: Node,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> =>
  modulePath === undefined
    ? []
    : namespaceExportWithSpecifier(clause, statement, modulePath, moduleSpecifier, sourceFile)

const namespaceExportOf = (
  clause: NamespaceExport,
  statement: ExportDeclaration,
  modulePath: string | undefined,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> => {
  const moduleSpecifier = statement.moduleSpecifier
  if (moduleSpecifier === undefined) return []
  return namespaceExportFromPath(clause, statement, modulePath, moduleSpecifier, sourceFile)
}

const namedClauseExports = (
  declaration: ExportDeclaration,
  clause: NamedExports | NamespaceExport,
  modulePath: string | undefined,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> =>
  isNamedExports(clause)
    ? namedExportsOf(clause, declaration, modulePath, sourceFile)
    : []

const exportStatementsFromClause = (
  declaration: ExportDeclaration,
  clause: NonNullable<ExportDeclaration['exportClause']>,
  modulePath: string | undefined,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> =>
  isNamespaceExport(clause)
    ? namespaceExportOf(clause, declaration, modulePath, sourceFile)
    : namedClauseExports(declaration, clause, modulePath, sourceFile)

const starExportWithSpecifier = (
  declaration: ExportDeclaration,
  modulePath: string,
  moduleSpecifier: Node,
): ReadonlyArray<ExportStatement> => [
  {
    statement: declaration,
    modulePath,
    moduleSpecifier,
    isTypeOnly: declaration.isTypeOnly,
    star: true,
    specifiers: [],
  },
]

const starExportFromPath = (
  declaration: ExportDeclaration,
  modulePath: string | undefined,
  moduleSpecifier: Node,
): ReadonlyArray<ExportStatement> =>
  modulePath === undefined
    ? []
    : starExportWithSpecifier(declaration, modulePath, moduleSpecifier)

const starExportStatementOf = (
  declaration: ExportDeclaration,
  modulePath: string | undefined,
): ReadonlyArray<ExportStatement> => {
  const moduleSpecifier = declaration.moduleSpecifier
  if (moduleSpecifier === undefined) return []
  return starExportFromPath(declaration, modulePath, moduleSpecifier)
}

const exportStatementOfDeclaration = (
  declaration: ExportDeclaration,
  sourceFile: SourceFile,
): ReadonlyArray<ExportStatement> => {
  const modulePath = stringValueOf(declaration.moduleSpecifier)
  const clause = declaration.exportClause
  return clause === undefined
    ? starExportStatementOf(declaration, modulePath)
    : exportStatementsFromClause(declaration, clause, modulePath, sourceFile)
}

export const exportStatementsOf = (sourceFile: SourceFile): ReadonlyArray<ExportStatement> =>
  sourceFile.statements.flatMap((statement) =>
    isExportDeclaration(statement) ? exportStatementOfDeclaration(statement, sourceFile) : [],
  )

