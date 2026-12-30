import {
  SyntaxKind, getLeadingCommentRanges, isImportTypeNode, isLiteralTypeNode, isModuleDeclaration,
  isNoSubstitutionTemplateLiteral, isStringLiteral, isStringLiteralLikeNode, isVariableStatement,
  type CommentRange, type ImportTypeNode, type ModuleDeclaration, type Node, type SourceFile,
  type VariableStatement,
} from 'typescript/ast'

const isObjectValue = (value: unknown): value is object => typeof value === 'object' && value !== null
const isNodeValue = (value: unknown): value is Node => isObjectValue(value) && 'kind' in value
type NamedNode = Node & { readonly name: object }
const hasNameProperty = (node: Node): node is NamedNode => 'name' in node
const namedValueOf = (node: Node): object | undefined => (hasNameProperty(node) ? node.name : undefined)
export const nameNodeOf = (node: Node): Node | undefined => {
  const value = namedValueOf(node)
  return isNodeValue(value) ? value : undefined
}

const templateTextOf = (node: Node): string | undefined => (isNoSubstitutionTemplateLiteral(node) ? node.text : undefined)
const literalTextOf = (node: Node): string | undefined => (isStringLiteral(node) ? node.text : templateTextOf(node))
const literalTextOrUndefined = (node: Node | undefined): string | undefined =>
  node === undefined ? undefined : literalTextOf(node)
const stringValueFromLiteralType = (node: Node): string | undefined =>
  isLiteralTypeNode(node) ? literalTextOrUndefined(node.literal) : undefined
const stringValueOfDefined = (node: Node): string | undefined =>
  literalTextOrUndefined(node) ?? stringValueFromLiteralType(node)
export const stringValueOf = (node: Node | undefined): string | undefined =>
  node === undefined ? undefined : stringValueOfDefined(node)

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  (node.getModifiers() ?? []).some((modifier) => modifier.kind === kind)
const trailingWhitespaceEnd = (text: string, start: number): number => text.slice(0, start).replace(/\s+$/, '').length
const dedentCommentBody = (body: string, indent: number): string => {
  if (indent === 0) return body
  const [first, ...rest] = body.split('\n')
  const dedented = rest.map((line) => (line.slice(0, indent).trim() === '' ? line.slice(indent) : line))
  return [first ?? '', ...dedented].join('\n')
}
const singleCommentOf = (text: string, open: number, end: number): string | undefined => {
  const body = text.slice(open, end)
  if (body.indexOf('/*', 2) !== -1) return undefined
  const lineStart = text.lastIndexOf('\n', open - 1) + 1
  return dedentCommentBody(body, open - lineStart)
}
const isJSDocStyleComment = (comment: string): boolean => /^\s*\/\*\*/.test(comment)
export type PackageDocumentationRange = { readonly pos: number; readonly end: number; readonly comment: string }
export const packageDocumentationRangeOf = (sourceFile: SourceFile): PackageDocumentationRange | undefined => {
  const ranges: ReadonlyArray<CommentRange> = getLeadingCommentRanges(sourceFile.text, sourceFile.getFullStart()) ?? []
  for (const range of ranges) {
    if (range.kind !== SyntaxKind.MultiLineCommentTrivia) continue
    const comment = sourceFile.text.slice(range.pos, range.end)
    if (!isJSDocStyleComment(comment)) continue
    return /@packageDocumentation/i.test(comment) ? { pos: range.pos, end: range.end, comment } : undefined
  }
  return undefined
}
export const commentOf = (input: { readonly node: Node; readonly sourceFile: SourceFile }): string | undefined => {
  const text = input.sourceFile.text
  const end = trailingWhitespaceEnd(text, input.node.getStart(input.sourceFile))
  if (!text.slice(0, end).endsWith('*/')) return undefined
  const open = text.lastIndexOf('/**', end - 2)
  if (open < 0 || packageDocumentationRangeOf(input.sourceFile)?.pos === open) return undefined
  return singleCommentOf(text, open, end)
}
export const identifierTextOf = (input: { readonly node: Node; readonly sourceFile: SourceFile }): string =>
  input.node.getText(input.sourceFile)

export type VariableDeclarationGroup = {
  readonly statement: Node
  readonly declarations: ReadonlyArray<Node>
  readonly prefix: string
  readonly exported: boolean
  readonly isDefault: boolean
}
const variableGroupOfStatement = (statement: VariableStatement, sourceFile: SourceFile): ReadonlyArray<VariableDeclarationGroup> => {
  const declarations = statement.declarationList.declarations
  const first = declarations[0]
  if (first === undefined) return []
  return [{
    statement, declarations,
    prefix: sourceFile.text.slice(statement.declarationList.getStart(sourceFile), first.getStart(sourceFile)),
    exported: hasModifier(statement, SyntaxKind.ExportKeyword),
    isDefault: hasModifier(statement, SyntaxKind.DefaultKeyword),
  }]
}
const variableGroupOf = (statement: Node, sourceFile: SourceFile): ReadonlyArray<VariableDeclarationGroup> =>
  isVariableStatement(statement) ? variableGroupOfStatement(statement, sourceFile) : []
export const variableGroupsOf = (sourceFile: SourceFile): ReadonlyArray<VariableDeclarationGroup> =>
  sourceFile.statements.flatMap((statement) => variableGroupOf(statement, sourceFile))

const DECLARATION_KINDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.ClassDeclaration, SyntaxKind.EnumDeclaration, SyntaxKind.FunctionDeclaration,
  SyntaxKind.InterfaceDeclaration, SyntaxKind.ModuleDeclaration, SyntaxKind.TypeAliasDeclaration,
])
const isGlobalDeclaration = (sourceFile: SourceFile, node: ModuleDeclaration): boolean => {
  if (node.name.kind !== SyntaxKind.Identifier || node.name.getText(sourceFile) !== 'global') return false
  return !node.getChildren(sourceFile).some((child) =>
    child.kind === SyntaxKind.NamespaceKeyword || child.kind === SyntaxKind.ModuleKeyword)
}
export const isAugmentationModuleDeclaration = (input: {
  readonly sourceFile: SourceFile; readonly node: ModuleDeclaration
}): boolean =>
  isStringLiteral(input.node.name) || isGlobalDeclaration(input.sourceFile, input.node)
export const declarationStatementsOf = (sourceFile: SourceFile): ReadonlyArray<Node> =>
  sourceFile.statements.filter((statement) =>
    DECLARATION_KINDS.has(statement.kind) &&
    !(isModuleDeclaration(statement) && isAugmentationModuleDeclaration({ sourceFile, node: statement })))
export const isExported = (node: Node): boolean => hasModifier(node, SyntaxKind.ExportKeyword)
export const isDefaultExport = (node: Node): boolean => hasModifier(node, SyntaxKind.DefaultKeyword)

const collectMatchingNode = <T extends Node>(nodes: Array<T>, node: Node, matches: (node: Node) => node is T): void => {
  if (matches(node)) nodes.push(node)
}
const visitNodes = (input: { readonly root: Node; readonly visitor: (node: Node) => void }): void => {
  input.visitor(input.root)
  input.root.forEachChild((child) => visitNodes({ root: child, visitor: input.visitor }))
}
const collectNodes = <T extends Node>(root: Node, matches: (node: Node) => node is T): ReadonlyArray<T> => {
  const nodes: Array<T> = []
  visitNodes({ root, visitor: (node) => collectMatchingNode(nodes, node, matches) })
  return nodes
}
export const declarationNameAt = (input: { readonly sourceFile: SourceFile; readonly node: Node }): string => {
  const start = input.node.getStart(input.sourceFile)
  const end = input.node.getEnd()
  let statement: Node | undefined
  for (const candidate of input.sourceFile.statements) {
    if (candidate.getStart(input.sourceFile) <= start && end <= candidate.getEnd()) statement = candidate
  }
  if (statement === undefined) return input.node.getText(input.sourceFile)
  const name = nameNodeOf(statement)
  return name === undefined ? statement.getText(input.sourceFile).slice(0, 80) : name.getText(input.sourceFile)
}

export type ImportTypeUse = {
  readonly node: Node
  readonly moduleSpecifier: Node
  readonly modulePath: string
  readonly exportName: string
  readonly localName: string
  readonly nestedQualifier: string
  readonly isTypeOf: boolean
  readonly hasAttributes: boolean
}
const capitalize = (part: string): string => (part[0] ?? '').toUpperCase() + part.slice(1)
const camelCase = (text: string): string =>
  text.replace(/^@/, '').split(/[^A-Za-z0-9_$]+/).filter((part) => part !== '')
    .map((part, index) => (index === 0 ? part : capitalize(part))).join('')
const qualifierTextOf = (node: ImportTypeNode, sourceFile: SourceFile): string =>
  node.qualifier === undefined ? '' : node.qualifier.getText(sourceFile).trim()
const exportNameOf = (node: ImportTypeNode, sourceFile: SourceFile): string => qualifierTextOf(node, sourceFile)
const nestedQualifierOf = (exportName: string): string => {
  const dot = exportName.indexOf('.')
  return dot >= 0 ? exportName.slice(dot) : ''
}
export const moduleNamespaceNameOf = (modulePath: string): string =>
  camelCase(modulePath.replace(/\.(?:d\.[cm]?ts|[cm]?[jt]s|json)$/i, ''))
const localNameOf = (exportName: string, modulePath: string): string =>
  exportName === '' ? camelCase(modulePath) : exportName
const useFromPath = (node: ImportTypeNode, moduleSpecifier: Node, modulePath: string, sourceFile: SourceFile): ImportTypeUse => {
  const exportName = exportNameOf(node, sourceFile)
  return {
    node, moduleSpecifier, modulePath, exportName, localName: localNameOf(exportName, modulePath),
    nestedQualifier: nestedQualifierOf(exportName), isTypeOf: node.isTypeOf,
    hasAttributes: node.attributes !== undefined,
  }
}
const literalArgumentOf = (node: ImportTypeNode): Node | undefined =>
  isLiteralTypeNode(node.argument) ? node.argument.literal : undefined
const isStringLiteralNode = (node: Node | undefined): node is Node => node !== undefined && isStringLiteralLikeNode(node)
const importTypeArgumentOf = (node: ImportTypeNode): Node | undefined => {
  const literal = literalArgumentOf(node)
  return isStringLiteralNode(literal) ? literal : undefined
}
const importTypeUsesAtPath = (
  node: ImportTypeNode, moduleSpecifier: Node, sourceFile: SourceFile, modulePath: string | undefined,
): ReadonlyArray<ImportTypeUse> => (modulePath === undefined ? [] : [useFromPath(node, moduleSpecifier, modulePath, sourceFile)])
const importTypeUseOf = (node: ImportTypeNode, sourceFile: SourceFile): ReadonlyArray<ImportTypeUse> => {
  const moduleSpecifier = importTypeArgumentOf(node)
  return moduleSpecifier === undefined
    ? []
    : importTypeUsesAtPath(node, moduleSpecifier, sourceFile, stringValueOf(node.argument))
}
export const importTypeUsesOf = (sourceFile: SourceFile): ReadonlyArray<ImportTypeUse> =>
  collectNodes(sourceFile, isImportTypeNode).flatMap((node) => importTypeUseOf(node, sourceFile))
