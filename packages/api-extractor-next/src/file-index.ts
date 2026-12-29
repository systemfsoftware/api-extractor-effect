import { isIdentifier, isStringLiteral, type Node, type SourceFile } from 'typescript/ast'
import type { Checker, Symbol } from 'typescript/async'
import {
  commentOf,
  declarationStatementsOf,
  identifierNodesOf,
  identifierTextOf,
  isDefaultExport,
  isExported,
  nameNodeOf,
  variableGroupsOf,
  type VariableDeclarationGroup,
} from './syntax.js'

export type LocalDeclarationRecord = {
  readonly filePath: string
  readonly symbolId: number
  readonly node: Node
  readonly nameNode: Node
  readonly localName: string
  readonly exported: boolean
  readonly isDefault: boolean
  readonly comment?: string
  readonly variablePrefix?: string
}

export type FileIndex = {
  readonly filePath: string
  readonly sourceFile: SourceFile
  readonly symbolIdByNode: ReadonlyMap<Node, number>
  readonly declarations: ReadonlyArray<LocalDeclarationRecord>
  readonly declarationsBySymbol: ReadonlyMap<number, ReadonlyArray<LocalDeclarationRecord>>
}

const addSymbolForNode = (
  map: Map<Node, number>,
  node: Node,
  symbol: Symbol | undefined,
): void => {
  if (symbol !== undefined) map.set(node, symbol.id)
}

const addSymbolIfPresent = (
  map: Map<Node, number>,
  node: Node | undefined,
  symbol: Symbol | undefined,
): void => {
  if (node === undefined) return
  addSymbolForNode(map, node, symbol)
}

const symbolIdMapOf = (
  identifiers: ReadonlyArray<Node>,
  symbols: ReadonlyArray<Symbol | undefined>,
): ReadonlyMap<Node, number> => {
  const map = new Map<Node, number>()
  identifiers.forEach((node, index) => addSymbolIfPresent(map, node, symbols[index]))
  return map
}

const commentField = (comment: string | undefined): { readonly comment?: string } =>
  comment === undefined ? {} : { comment }

const variableCommentOf = (
  group: VariableDeclarationGroup,
  declaration: Node,
  single: boolean,
  sourceFile: SourceFile,
): string | undefined =>
  single ? commentOf({ node: group.statement, sourceFile }) : commentOf({ node: declaration, sourceFile })

const variableRecordOf = (
  filePath: string,
  symbolId: number,
  declaration: Node,
  name: Node,
  group: VariableDeclarationGroup,
  single: boolean,
  sourceFile: SourceFile,
): LocalDeclarationRecord => {
  const comment = variableCommentOf(group, declaration, single, sourceFile)
  return {
    filePath,
    symbolId,
    node: declaration,
    nameNode: name,
    localName: identifierTextOf({ node: name, sourceFile }),
    exported: group.exported,
    isDefault: group.isDefault,
    ...commentField(comment),
    variablePrefix: group.prefix,
  }
}

const variableDeclarationsOfGroup = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  group: VariableDeclarationGroup,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const single = group.declarations.length === 1
  return group.declarations.flatMap((declaration) =>
    variableRecordForDeclaration(filePath, symbolMap, declaration, group, single, sourceFile),
  )
}

const variableRecordForIdentifier = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  declaration: Node,
  name: Node,
  group: VariableDeclarationGroup,
  single: boolean,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const symbolId = symbolMap.get(name)
  return symbolId === undefined
    ? []
    : [variableRecordOf(filePath, symbolId, declaration, name, group, single, sourceFile)]
}

const variableRecordForName = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  declaration: Node,
  name: Node,
  group: VariableDeclarationGroup,
  single: boolean,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  if (!isIdentifier(name)) return []
  return variableRecordForIdentifier(filePath, symbolMap, declaration, name, group, single, sourceFile)
}

const variableRecordForDeclaration = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  declaration: Node,
  group: VariableDeclarationGroup,
  single: boolean,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const name = nameNodeOf(declaration)
  return name === undefined
    ? []
    : variableRecordForName(filePath, symbolMap, declaration, name, group, single, sourceFile)
}

const variableRecordsOf = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  variableGroupsOf(sourceFile).flatMap((group) =>
    variableDeclarationsOfGroup(filePath, symbolMap, group, sourceFile),
  )

const isNamedStatementNode = (node: Node): boolean => [isIdentifier(node), isStringLiteral(node)].some(Boolean)

const statementRecordOf = (
  filePath: string,
  symbolId: number,
  statement: Node,
  name: Node,
  sourceFile: SourceFile,
): LocalDeclarationRecord => {
  const comment = commentOf({ node: statement, sourceFile })
  return {
    filePath,
    symbolId,
    node: statement,
    nameNode: name,
    localName: identifierTextOf({ node: name, sourceFile }),
    exported: isExported(statement),
    isDefault: isDefaultExport(statement),
    ...commentField(comment),
  }
}

const statementRecordForNamed = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  statement: Node,
  name: Node,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const symbolId = symbolMap.get(name)
  return symbolId === undefined
    ? []
    : [statementRecordOf(filePath, symbolId, statement, name, sourceFile)]
}

const statementRecordForName = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  statement: Node,
  name: Node,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  if (!isNamedStatementNode(name)) return []
  return statementRecordForNamed(filePath, symbolMap, statement, name, sourceFile)
}

const statementRecordFor = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  statement: Node,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const name = nameNodeOf(statement)
  return name === undefined ? [] : statementRecordForName(filePath, symbolMap, statement, name, sourceFile)
}

const statementRecordsOf = (
  filePath: string,
  symbolMap: ReadonlyMap<Node, number>,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  declarationStatementsOf(sourceFile).flatMap((statement) =>
    statementRecordFor(filePath, symbolMap, statement, sourceFile),
  )

const appendRecord = (
  bySymbol: Map<number, Array<LocalDeclarationRecord>>,
  record: LocalDeclarationRecord,
): void => {
  const list = bySymbol.get(record.symbolId)
  if (list === undefined) {
    bySymbol.set(record.symbolId, [record])
    return
  }
  list.push(record)
}

const declarationsBySymbolOf = (
  declarations: ReadonlyArray<LocalDeclarationRecord>,
): ReadonlyMap<number, ReadonlyArray<LocalDeclarationRecord>> => {
  const bySymbol = new Map<number, Array<LocalDeclarationRecord>>()
  declarations.forEach((record) => appendRecord(bySymbol, record))
  return bySymbol
}

const buildFileIndex = (
  sourceFile: SourceFile,
  identifiers: ReadonlyArray<Node>,
  symbols: ReadonlyArray<Symbol | undefined>,
): FileIndex => {
  const filePath = sourceFile.fileName
  const symbolIdByNode = symbolIdMapOf(identifiers, symbols)
  const declarations = [
    ...variableRecordsOf(filePath, symbolIdByNode, sourceFile),
    ...statementRecordsOf(filePath, symbolIdByNode, sourceFile),
  ]
  return {
    filePath,
    sourceFile,
    symbolIdByNode,
    declarations,
    declarationsBySymbol: declarationsBySymbolOf(declarations),
  }
}

export const indexFile = (input: {
  readonly checker: Checker
  readonly sourceFile: SourceFile
}): Promise<FileIndex> => {
  const identifiers = identifierNodesOf(input.sourceFile)
  const symbols = identifiers.length === 0
    ? Promise.resolve<ReadonlyArray<Symbol | undefined>>([])
    : input.checker.getSymbolAtLocation(identifiers)
  return symbols.then((resolved) => buildFileIndex(input.sourceFile, identifiers, resolved))
}
