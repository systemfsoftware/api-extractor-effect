import { Effect } from 'effect'
import { isIdentifier, isStringLiteral, type Node, type SourceFile } from 'typescript/ast'
import type { Symbol } from 'typescript/async'
import { Compiler, type CompilerMethods } from './compiler.service.js'
import type { ExtractFailure } from './errors.schema.js'
import {
  commentOf, declarationStatementsOf, identifierTextOf,
  isDefaultExport, isExported, nameNodeOf, variableGroupsOf, type VariableDeclarationGroup,
} from './syntax.js'
import { scopedIdentifierNodesOf } from './syntax-scope.js'

export type LocalDeclarationRecord = {
  readonly filePath: string
  readonly symbolId: number
  readonly node: Node
  readonly nameNode: Node
  readonly localName: string
  readonly exported: boolean
  readonly isDefault: boolean
  readonly anonymousDefault?: true
  readonly comment?: string
  readonly variablePrefix?: string
}
export type FileIndex = {
  readonly filePath: string
  readonly sourceFile: SourceFile
  readonly symbolIdByNode: ReadonlyMap<Node, number>
  readonly symbolById: ReadonlyMap<number, Symbol>
  readonly declarations: ReadonlyArray<LocalDeclarationRecord>
  readonly shadowedNames: ReadonlyMap<Node, ReadonlyArray<string>>
}

const symbolForNode = (map: Map<Node, number>, node: Node, symbol: Symbol | undefined): void => {
  if (symbol !== undefined) map.set(node, symbol.id)
}
const symbolMapOf = (identifiers: ReadonlyArray<Node>, symbols: ReadonlyArray<Symbol | undefined>): ReadonlyMap<Node, number> => {
  const map = new Map<Node, number>()
  identifiers.forEach((node, index) => symbolForNode(map, node, symbols[index]))
  return map
}
const isNewSymbol = (map: ReadonlyMap<number, Symbol>, symbol: Symbol | undefined): symbol is Symbol =>
  symbol !== undefined && !map.has(symbol.id)
const addSymbolById = (map: Map<number, Symbol>, symbol: Symbol | undefined): void => {
  if (isNewSymbol(map, symbol)) map.set(symbol.id, symbol)
}
const symbolsByIdOf = (symbols: ReadonlyArray<Symbol | undefined>): ReadonlyMap<number, Symbol> => {
  const map = new Map<number, Symbol>()
  symbols.forEach((symbol) => addSymbolById(map, symbol))
  return map
}
const commentField = (comment: string | undefined): { readonly comment?: string } => (comment === undefined ? {} : { comment })
const recordForSymbol = <T>(
  symbolMap: ReadonlyMap<Node, number>, name: Node, make: (symbolId: number) => T,
): ReadonlyArray<T> => {
  const symbolId = symbolMap.get(name)
  return symbolId === undefined ? [] : [make(symbolId)]
}

const variableRecordOf = (
  filePath: string, symbolId: number, declaration: Node, name: Node,
  group: VariableDeclarationGroup, single: boolean, sourceFile: SourceFile,
): LocalDeclarationRecord => {
  const comment = single ? commentOf({ node: group.statement, sourceFile }) : commentOf({ node: declaration, sourceFile })
  return {
    filePath, symbolId, node: declaration, nameNode: name, localName: identifierTextOf({ node: name, sourceFile }),
    exported: group.exported, isDefault: group.isDefault, ...commentField(comment), variablePrefix: group.prefix,
  }
}
const variableRecordForName = (
  filePath: string, symbolMap: ReadonlyMap<Node, number>, declaration: Node, name: Node,
  group: VariableDeclarationGroup, single: boolean, sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  isIdentifier(name)
    ? recordForSymbol(symbolMap, name, (symbolId) => variableRecordOf(filePath, symbolId, declaration, name, group, single, sourceFile))
    : []
const variableRecordForDeclaration = (
  filePath: string, symbolMap: ReadonlyMap<Node, number>, declaration: Node,
  group: VariableDeclarationGroup, single: boolean, sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const name = nameNodeOf(declaration)
  return name === undefined ? [] : variableRecordForName(filePath, symbolMap, declaration, name, group, single, sourceFile)
}
const variableRecordsOf = (
  filePath: string, symbolMap: ReadonlyMap<Node, number>, sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  variableGroupsOf(sourceFile).flatMap((group) => {
    const single = group.declarations.length === 1
    return group.declarations.flatMap((declaration) =>
      variableRecordForDeclaration(filePath, symbolMap, declaration, group, single, sourceFile),
    )
  })

const isNamedStatementNode = (node: Node): boolean => isIdentifier(node) || isStringLiteral(node)
const statementRecordOf = (
  filePath: string, symbolId: number, statement: Node, name: Node, sourceFile: SourceFile,
): LocalDeclarationRecord => ({
  filePath, symbolId, node: statement, nameNode: name, localName: identifierTextOf({ node: name, sourceFile }),
  exported: isExported(statement), isDefault: isDefaultExport(statement),
  ...commentField(commentOf({ node: statement, sourceFile })),
})
const statementRecordForName = (
  filePath: string, symbolMap: ReadonlyMap<Node, number>, statement: Node, name: Node, sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  isNamedStatementNode(name)
    ? recordForSymbol(symbolMap, name, (symbolId) => statementRecordOf(filePath, symbolId, statement, name, sourceFile))
    : []
const statementRecordFor = (
  filePath: string, symbolMap: ReadonlyMap<Node, number>, statement: Node, sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> => {
  const name = nameNodeOf(statement)
  return name === undefined ? [] : statementRecordForName(filePath, symbolMap, statement, name, sourceFile)
}
const statementRecordsOf = (
  filePath: string, symbolMap: ReadonlyMap<Node, number>, sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  declarationStatementsOf(sourceFile).flatMap((statement) => statementRecordFor(filePath, symbolMap, statement, sourceFile))

const anonymousDefaultStatementsOf = (sourceFile: SourceFile): ReadonlyArray<Node> =>
  declarationStatementsOf(sourceFile).filter((statement) =>
    isDefaultExport(statement) && nameNodeOf(statement) === undefined)
const anonymousRecordOf = (
  filePath: string, statement: Node, symbol: Symbol, sourceFile: SourceFile,
): LocalDeclarationRecord => ({
  filePath, symbolId: symbol.id, node: statement, nameNode: statement, localName: 'default',
  exported: true, isDefault: true, anonymousDefault: true,
  ...commentField(commentOf({ node: statement, sourceFile })),
})
const anonymousRecordsOf = (
  filePath: string, statements: ReadonlyArray<Node>, symbols: ReadonlyArray<Symbol | undefined>,
  sourceFile: SourceFile,
): ReadonlyArray<LocalDeclarationRecord> =>
  statements.flatMap((statement, index) => {
    const symbol = symbols[index]
    return symbol === undefined ? [] : [anonymousRecordOf(filePath, statement, symbol, sourceFile)]
  })
const sourceOrdered = <T extends { readonly node: Node }>(records: ReadonlyArray<T>): ReadonlyArray<T> =>
  [...records].sort((left, right) => left.node.pos - right.node.pos)
const defaultExportSymbolOf = (
  compiler: CompilerMethods,
  sourceFile: SourceFile,
): Effect.Effect<ReadonlyArray<Symbol>, ExtractFailure> =>
  compiler.symbolAt(sourceFile).pipe(
    Effect.flatMap((moduleSymbol) =>
      moduleSymbol === undefined
        ? Effect.succeed<ReadonlyArray<Symbol>>([])
        : compiler.exportsOf(moduleSymbol).pipe(
          Effect.map((symbols) => symbols.filter((symbol) => symbol.name === 'default')),
        )),
  )
const buildFileIndex = (
  sourceFile: SourceFile,
  identifiers: ReadonlyArray<Node>,
  symbols: ReadonlyArray<Symbol | undefined>,
  shadowedNames: ReadonlyMap<Node, ReadonlyArray<string>>,
  anonymousStatements: ReadonlyArray<Node>,
  defaultSymbols: ReadonlyArray<Symbol | undefined>,
): FileIndex => {
  const filePath = sourceFile.fileName
  const symbolIdByNode = symbolMapOf(identifiers, symbols)
  const declarations = sourceOrdered([
    ...variableRecordsOf(filePath, symbolIdByNode, sourceFile),
    ...statementRecordsOf(filePath, symbolIdByNode, sourceFile),
    ...anonymousRecordsOf(filePath, anonymousStatements, defaultSymbols, sourceFile),
  ])
  return {
    filePath, sourceFile, symbolIdByNode,
    symbolById: symbolsByIdOf([...symbols, ...defaultSymbols]),
    declarations, shadowedNames,
  }
}
export const indexFile = (input: {
  readonly sourceFile: SourceFile
}): Effect.Effect<FileIndex, ExtractFailure, Compiler> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const scoped = scopedIdentifierNodesOf(input.sourceFile)
    const identifiers = scoped.identifiers
    const anonymousStatements = anonymousDefaultStatementsOf(input.sourceFile)
    const symbols = identifiers.length === 0
      ? yield* Effect.succeed<ReadonlyArray<Symbol | undefined>>([])
      : yield* compiler.symbolsAt(identifiers)
    const defaultExports = anonymousStatements.length === 0
      ? []
      : yield* defaultExportSymbolOf(compiler, input.sourceFile)
    const defaultSymbol = defaultExports[0]
    const defaultSymbols = anonymousStatements.map((_statement, index) =>
      (index === 0 ? defaultSymbol : undefined))
    return buildFileIndex(
      input.sourceFile, identifiers, symbols, scoped.shadowedNames,
      anonymousStatements, defaultSymbols,
    )
  })
