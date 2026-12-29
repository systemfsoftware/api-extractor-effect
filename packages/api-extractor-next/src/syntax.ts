import {
  SyntaxKind,
  isExportAssignment,
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isNoSubstitutionTemplateLiteral,
  isStringLiteral,
  isVariableStatement,
  type ExportAssignment,
  type ImportTypeNode,
  type Node,
  type SourceFile,
  type VariableStatement,
} from 'typescript/ast'

export const isNodeValue = (value: unknown): value is Node =>
  [typeof value === 'object', value !== null, 'kind' in Object(value)].every(Boolean)

type NamedNode = Node & { readonly name: object }

const hasNameProperty = (node: Node): node is NamedNode => 'name' in node

const nameValueOf = (node: Node): object | undefined => (hasNameProperty(node) ? node.name : undefined)

export const nameNodeOf = (node: Node): Node | undefined => {
  const value = nameValueOf(node)
  return isNodeValue(value) ? value : undefined
}

const literalTextOf = (node: Node | undefined): string | undefined =>
  node === undefined ? undefined : literalTextFromNode(node)

const templateTextOf = (node: Node): string | undefined =>
  isNoSubstitutionTemplateLiteral(node) ? node.text : undefined

const literalTextFromNode = (node: Node): string | undefined => {
  if (isStringLiteral(node)) return node.text
  return templateTextOf(node)
}

export const stringValueOf = (node: Node | undefined): string | undefined =>
  node === undefined ? undefined : stringValueFromNode(node)

const stringValueFromNode = (node: Node): string | undefined => {
  const literal = literalTextOf(node)
  return literal === undefined ? stringValueFromLiteralType(node) : literal
}

const stringValueFromLiteralType = (node: Node): string | undefined =>
  isLiteralTypeNode(node) ? literalTextOf(node.literal) : undefined

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  (node.getModifiers() ?? []).some((modifier) => modifier.kind === kind)

const trailingWhitespaceEnd = (text: string, start: number): number =>
  text.slice(0, start).replace(/\s+$/, '').length

const commentFromOpen = (text: string, end: number): string | undefined => {
  const open = text.lastIndexOf('/**', end - 2)
  return open < 0 ? undefined : singleCommentOf(text, open, end)
}

const commentEndingAt = (text: string, end: number): string | undefined =>
  text.slice(0, end).endsWith('*/') ? commentFromOpen(text, end) : undefined

const singleCommentOf = (text: string, open: number, end: number): string | undefined => {
  const body = text.slice(open, end)
  return body.lastIndexOf('/*', 1) === -1 ? body : undefined
}

export const commentOf = (input: { readonly node: Node; readonly sourceFile: SourceFile }): string | undefined =>
  commentEndingAt(
    input.sourceFile.text,
    trailingWhitespaceEnd(input.sourceFile.text, input.node.getStart(input.sourceFile)),
  )

export const identifierTextOf = (input: { readonly node: Node; readonly sourceFile: SourceFile }): string =>
  input.node.getText(input.sourceFile)

export type VariableDeclarationGroup = {
  readonly statement: Node
  readonly declarations: ReadonlyArray<Node>
  readonly prefix: string
  readonly exported: boolean
  readonly isDefault: boolean
}

const variableGroupOfStatement = (
  statement: VariableStatement,
  sourceFile: SourceFile,
): ReadonlyArray<VariableDeclarationGroup> => {
  const declarations = statement.declarationList.declarations
  const first = declarations[0]
  return first === undefined
    ? []
    : [
        {
          statement,
          declarations,
          prefix: sourceFile.text.slice(statement.declarationList.getStart(sourceFile), first.getStart(sourceFile)),
          exported: hasModifier(statement, SyntaxKind.ExportKeyword),
          isDefault: hasModifier(statement, SyntaxKind.DefaultKeyword),
        },
      ]
}

const variableGroupOf = (statement: Node, sourceFile: SourceFile): ReadonlyArray<VariableDeclarationGroup> =>
  isVariableStatement(statement) ? variableGroupOfStatement(statement, sourceFile) : []

export const variableGroupsOf = (sourceFile: SourceFile): ReadonlyArray<VariableDeclarationGroup> =>
  sourceFile.statements.flatMap((statement) => variableGroupOf(statement, sourceFile))

const DECLARATION_KINDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.ClassDeclaration,
  SyntaxKind.EnumDeclaration,
  SyntaxKind.FunctionDeclaration,
  SyntaxKind.InterfaceDeclaration,
  SyntaxKind.ModuleDeclaration,
  SyntaxKind.TypeAliasDeclaration,
])

export const declarationStatementsOf = (sourceFile: SourceFile): ReadonlyArray<Node> =>
  sourceFile.statements.filter((statement) => DECLARATION_KINDS.has(statement.kind))

export const isExported = (node: Node): boolean => hasModifier(node, SyntaxKind.ExportKeyword)
export const isDefaultExport = (node: Node): boolean => hasModifier(node, SyntaxKind.DefaultKeyword)

const collectNodes = <T extends Node>(root: Node, matches: (node: Node) => node is T): ReadonlyArray<T> => {
  const nodes: Array<T> = []
  visitNodes({ root, visitor: (node) => collectMatchingNode(nodes, node, matches) })
  return nodes
}

const visitNodes = (input: { readonly root: Node; readonly visitor: (node: Node) => void }): void => {
  input.visitor(input.root)
  input.root.forEachChild((child) => visitNodes({ root: child, visitor: input.visitor }))
}

const collectMatchingNode = <T extends Node>(
  nodes: Array<T>,
  node: Node,
  matches: (node: Node) => node is T,
): void => {
  if (matches(node)) nodes.push(node)
}

const exportDeclarationSpecifier = (statement: Node): Node | undefined =>
  isExportDeclaration(statement) ? statement.moduleSpecifier : undefined

const moduleSpecifierOfStatement = (statement: Node): Node | undefined =>
  isImportDeclaration(statement) ? statement.moduleSpecifier : exportDeclarationSpecifier(statement)

const isRelativePath = (path: string | undefined): boolean => path?.startsWith('.') === true

const relativeSpecifierOf = (specifier: Node): ReadonlyArray<Node> => {
  const path = stringValueOf(specifier)
  return isRelativePath(path) ? [specifier] : []
}

const relativeSpecifierOfStatement = (statement: Node): ReadonlyArray<Node> => {
  const specifier = moduleSpecifierOfStatement(statement)
  return specifier === undefined ? [] : relativeSpecifierOf(specifier)
}

const relativeImportTypeOf = (node: ImportTypeNode): ReadonlyArray<Node> => {
  const path = stringValueOf(node.argument)
  return isRelativePath(path) ? [node] : []
}

export const relativeSpecifiersOf = (sourceFile: SourceFile): ReadonlyArray<Node> => [
  ...sourceFile.statements.flatMap((statement) => relativeSpecifierOfStatement(statement)),
  ...collectNodes(sourceFile, isImportTypeNode).flatMap((node) => relativeImportTypeOf(node)),
]

export const identifierNodesOf = (sourceFile: SourceFile): ReadonlyArray<Node> =>
  collectNodes(sourceFile, isIdentifier)

export type ExportAssignmentInfo = {
  readonly exportedName: string
  readonly localNameNode: Node
}

const exportedNameOfAssignment = (statement: ExportAssignment): string =>
  statement.isExportEquals ? 'export=' : 'default'

const exportAssignmentInfoOf = (statement: ExportAssignment): ReadonlyArray<ExportAssignmentInfo> => {
  if (!isIdentifier(statement.expression)) return []
  return [{ exportedName: exportedNameOfAssignment(statement), localNameNode: statement.expression }]
}

export const exportAssignmentsOf = (sourceFile: SourceFile): ReadonlyArray<ExportAssignmentInfo> =>
  sourceFile.statements.flatMap((statement) =>
    isExportAssignment(statement) ? exportAssignmentInfoOf(statement) : [],
  )

export type ImportTypeUse = {
  readonly node: Node
  readonly modulePath: string
  readonly exportName: string
  readonly nestedQualifier: string
  readonly subKey: string
}

const firstUpper = (part: string): string => {
  const first = part[0]
  return first === undefined ? '' : first.toUpperCase()
}

const capitalize = (part: string): string => firstUpper(part) + part.slice(1)

const camelCase = (text: string): string =>
  text
    .replace(/^@/, '')
    .split(/[^A-Za-z0-9_$]+/)
    .filter((part) => part !== '')
    .map((part, index) => (index === 0 ? part : capitalize(part)))
    .join('')

const qualifierTextOf = (node: ImportTypeNode, sourceFile: SourceFile): string => {
  const qualifier = node.qualifier
  return qualifier === undefined ? '' : qualifier.getText(sourceFile).trim()
}

const exportNameOf = (node: ImportTypeNode, modulePath: string, sourceFile: SourceFile): string => {
  const qualifierText = qualifierTextOf(node, sourceFile)
  return qualifierText === '' ? camelCase(modulePath) : qualifierText
}

const dotIndex = (text: string): number => text.indexOf('.')

const beforeDot = (text: string): string => {
  const dot = dotIndex(text)
  return dot >= 0 ? text.slice(0, dot) : text
}

const nestedQualifierOf = (exportName: string): string => {
  const dot = dotIndex(exportName)
  return dot >= 0 ? exportName.slice(dot) : ''
}

const subKeyOf = (exportName: string): string => (exportName === '' ? '*' : beforeDot(exportName))

const useFromPath = (node: ImportTypeNode, modulePath: string, sourceFile: SourceFile): ImportTypeUse => {
  const exportName = exportNameOf(node, modulePath, sourceFile)
  return {
    node,
    modulePath,
    exportName,
    nestedQualifier: nestedQualifierOf(exportName),
    subKey: subKeyOf(exportName),
  }
}

const importTypeUseOf = (node: ImportTypeNode, sourceFile: SourceFile): ReadonlyArray<ImportTypeUse> => {
  const modulePath = stringValueOf(node.argument)
  return modulePath === undefined ? [] : [useFromPath(node, modulePath, sourceFile)]
}

export const importTypeUsesOf = (sourceFile: SourceFile): ReadonlyArray<ImportTypeUse> =>
  collectNodes(sourceFile, isImportTypeNode).flatMap((node) => importTypeUseOf(node, sourceFile))
