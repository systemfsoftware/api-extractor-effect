import {
  SyntaxKind, isIdentifier, isImportTypeNode,
  type Node, type ParameterDeclaration, type SourceFile, type TypeParameterDeclaration,
} from 'typescript/ast'
import { nameNodeOf } from './syntax.js'

type Space = 'type' | 'value'
type Scope = { readonly type: ReadonlyArray<string>; readonly value: ReadonlyArray<string> }
type NodeWithTypeParameters = Node & { readonly typeParameters?: ReadonlyArray<TypeParameterDeclaration> }
type NodeWithParameters = Node & { readonly parameters?: ReadonlyArray<ParameterDeclaration> }
type ConditionalNode = Node & {
  readonly checkType: Node
  readonly extendsType: Node
  readonly trueType: Node
  readonly falseType: Node
}
type TypeQueryNodeLike = Node & { readonly exprName?: Node }
type MappedTypeNodeLike = Node & { readonly typeParameter?: TypeParameterDeclaration }
type InferTypeNodeLike = Node & { readonly typeParameter?: TypeParameterDeclaration }

export type ScopedIdentifiers = {
  readonly identifiers: ReadonlyArray<Node>
  readonly shadowedNames: ReadonlyMap<Node, ReadonlyArray<string>>
}

const hasTypeParameters = (node: Node): node is NodeWithTypeParameters => 'typeParameters' in node
const hasParameters = (node: Node): node is NodeWithParameters => 'parameters' in node
const isConditionalTypeNode = (node: Node): node is ConditionalNode => node.kind === SyntaxKind.ConditionalType
const isTypeQueryNode = (node: Node): node is TypeQueryNodeLike => node.kind === SyntaxKind.TypeQuery
const isMappedTypeNode = (node: Node): node is MappedTypeNodeLike => node.kind === SyntaxKind.MappedType
const isInferTypeNode = (node: Node): node is InferTypeNodeLike => node.kind === SyntaxKind.InferType

const unique = (values: ReadonlyArray<string>): ReadonlyArray<string> => [...new Set(values)]
const nodeText = (node: Node, sourceFile: SourceFile): string => node.getText(sourceFile)
const typeParameterNamesOf = (node: Node, sourceFile: SourceFile): ReadonlyArray<string> => {
  if (!hasTypeParameters(node) || node.typeParameters === undefined) return []
  return node.typeParameters.flatMap((parameter) =>
    isIdentifier(parameter.name) ? [nodeText(parameter.name, sourceFile)] : [])
}
const parameterNamesOf = (node: Node, sourceFile: SourceFile): ReadonlyArray<string> => {
  if (!hasParameters(node) || node.parameters === undefined) return []
  return node.parameters.flatMap((parameter) =>
    isIdentifier(parameter.name) ? [nodeText(parameter.name, sourceFile)] : [])
}
const mappedNameOf = (node: Node, sourceFile: SourceFile): ReadonlyArray<string> => {
  if (!isMappedTypeNode(node) || node.typeParameter === undefined) return []
  return isIdentifier(node.typeParameter.name) ? [nodeText(node.typeParameter.name, sourceFile)] : []
}
const inferNameOf = (node: Node, sourceFile: SourceFile): string | undefined => {
  if (!isInferTypeNode(node) || node.typeParameter === undefined) return undefined
  return isIdentifier(node.typeParameter.name) ? nodeText(node.typeParameter.name, sourceFile) : undefined
}
const inferNamesOf = (root: Node, sourceFile: SourceFile): ReadonlyArray<string> => {
  const names: Array<string> = []
  const visit = (node: Node): void => {
    if (isConditionalTypeNode(node)) {
      visit(node.checkType)
      visit(node.trueType)
      visit(node.falseType)
      return
    }
    const inferred = inferNameOf(node, sourceFile)
    if (inferred !== undefined) {
      names.push(inferred)
      return
    }
    node.forEachChild(visit)
  }
  visit(root)
  return unique(names)
}

export const scopedIdentifierNodesOf = (sourceFile: SourceFile): ScopedIdentifiers => {
  const identifiers: Array<Node> = []
  const shadowedNames = new Map<Node, ReadonlyArray<string>>()
  const walk = (node: Node, scope: Scope, space: Space): void => {
    if (isIdentifier(node)) {
      identifiers.push(node)
      shadowedNames.set(node, space === 'value' ? scope.value : scope.type)
    }
    if (isImportTypeNode(node)) {
      shadowedNames.set(node, node.isTypeOf ? scope.value : scope.type)
    }
    const addedType = unique([...typeParameterNamesOf(node, sourceFile), ...mappedNameOf(node, sourceFile)])
    const addedValue = unique(parameterNamesOf(node, sourceFile))
    const hasOwnBinders = addedType.length > 0 || addedValue.length > 0
    const ownName = nameNodeOf(node)
    const childScope: Scope = {
      type: unique([...scope.type, ...addedType]),
      value: unique([...scope.value, ...addedValue]),
    }
    const conditional = isConditionalTypeNode(node)
      ? { node, inferNames: inferNamesOf(node.extendsType, sourceFile) }
      : undefined
    const queryExprName = isTypeQueryNode(node) ? node.exprName : undefined
    const importType = isImportTypeNode(node)
    node.forEachChild((child) => {
      const skipAdded = hasOwnBinders && ownName !== undefined && child === ownName
      let nextScope = skipAdded ? scope : childScope
      if (conditional !== undefined && child === conditional.node.trueType && conditional.inferNames.length > 0) {
        nextScope = { ...nextScope, type: unique([...nextScope.type, ...conditional.inferNames]) }
      }
      const nextSpace: Space = queryExprName !== undefined && child === queryExprName
        ? 'value'
        : importType ? 'type' : space
      walk(child, nextScope, nextSpace)
    })
  }
  walk(sourceFile, { type: [], value: [] }, 'type')
  return { identifiers, shadowedNames }
}
