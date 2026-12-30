import {
  SyntaxKind, isIdentifier, isImportEqualsDeclaration,
  type ImportEqualsDeclaration, type Node, type SourceFile,
} from 'typescript/ast'
import type { ImportDescriptorTable } from './descriptors.js'
import type { FileIndex } from './file-index.js'
import type { IdentifierTarget } from './resolver-types.js'

export type QualifiedImportAlias = {
  readonly aliasSymbolId: number
  readonly declarationNameNode: Node
  readonly declarationText: string
  readonly target?: IdentifierTarget
  readonly unsupportedReason?: string
}

type QualifiedNameNode = Node & { readonly left: Node; readonly right: Node }
const isQualifiedNameNode = (node: Node): node is QualifiedNameNode => node.kind === SyntaxKind.QualifiedName

const entityNameParts = (node: Node, sourceFile: SourceFile): { readonly base: Node; readonly suffix: string } | undefined => {
  if (isIdentifier(node)) return { base: node, suffix: '' }
  if (!isQualifiedNameNode(node)) return undefined
  const left = entityNameParts(node.left, sourceFile)
  if (left === undefined) return undefined
  return { base: left.base, suffix: `${left.suffix}.${node.right.getText(sourceFile)}` }
}

const aliasOfDeclaration = (input: {
  readonly index: FileIndex
  readonly declaration: ImportEqualsDeclaration
  readonly entityIds: ReadonlyMap<number, string>
  readonly descriptors: ImportDescriptorTable
}): QualifiedImportAlias | undefined => {
  const reference = input.declaration.moduleReference
  if (reference.kind === SyntaxKind.ExternalModuleReference) return undefined
  const parts = entityNameParts(reference, input.index.sourceFile)
  if (parts === undefined) return undefined
  const nameNode = input.declaration.name
  const aliasSymbolId = input.index.symbolIdByNode.get(nameNode)
  if (aliasSymbolId === undefined) return undefined
  const baseSymbolId = input.index.symbolIdByNode.get(parts.base)
  const baseEntityId = baseSymbolId === undefined ? undefined : input.entityIds.get(baseSymbolId)
  const descriptor = baseEntityId === undefined ? undefined : input.descriptors.get(baseEntityId)
  const declarationText = input.declaration.getText(input.index.sourceFile)
  if (baseEntityId === undefined || descriptor === undefined || descriptor.importKind !== 'star') {
    return {
      aliasSymbolId,
      declarationNameNode: nameNode,
      declarationText,
      unsupportedReason: 'only an alias of an external namespace import (`import * as ns from "..."`) can be written',
    }
  }
  const suffix = parts.suffix
  return {
    aliasSymbolId,
    declarationNameNode: nameNode,
    declarationText,
    target: {
      entityId: baseEntityId,
      originalName: parts.base.getText(input.index.sourceFile),
      ...(suffix === '' ? {} : { suffix }),
    },
  }
}

export const qualifiedImportAliasesOf = (input: {
  readonly indexes: ReadonlyArray<FileIndex>
  readonly entityIds: ReadonlyMap<number, string>
  readonly descriptors: ImportDescriptorTable
}): ReadonlyArray<QualifiedImportAlias> =>
  input.indexes.flatMap((index) =>
    index.sourceFile.statements.flatMap((statement) => {
      if (!isImportEqualsDeclaration(statement)) return []
      const alias = aliasOfDeclaration({ index, declaration: statement, entityIds: input.entityIds, descriptors: input.descriptors })
      return alias === undefined ? [] : [alias]
    }))
