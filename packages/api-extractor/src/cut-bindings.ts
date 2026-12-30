import cuttingCore from '@systemfsoftware/api-extractor-next-cutting-core'
import type { List, Parameter, RenameRequest } from '@systemfsoftware/api-extractor-next-cutting-core'
import {
  SyntaxKind, isBindingPattern, isFunctionLike, isJSDoc, isJSDocSignature, isPrivateIdentifier,
  type BindingPattern, type JSDocSignature, type Node, type ParameterDeclaration, type SignatureDeclaration, type SourceFile,
} from 'typescript/ast'
import { nameNodeOf } from './syntax.js'

const SPECIAL_LOCAL_NAMES: Partial<Record<SyntaxKind, string>> = {
  [SyntaxKind.Constructor]: 'constructor', [SyntaxKind.CallSignature]: 'call',
  [SyntaxKind.ConstructSignature]: 'new', [SyntaxKind.IndexSignature]: '[index]',
}
const localNameFromNode = (node: Node, sourceFile: SourceFile): string => {
  const name = nameNodeOf(node)
  return name === undefined ? node.kind.toString() : name.getText(sourceFile)
}
export const localNameOf = (input: { readonly node: Node; readonly sourceFile: SourceFile }): string =>
  SPECIAL_LOCAL_NAMES[input.node.kind] ?? localNameFromNode(input.node, input.sourceFile)

const nameIsPrivate = (node: Node): boolean => {
  const name = nameNodeOf(node)
  return name !== undefined && isPrivateIdentifier(name)
}
const hasPrivateModifier = (node: Node): boolean =>
  (node.getModifiers() ?? []).some((modifier) => modifier.kind === SyntaxKind.PrivateKeyword)
export const isPrivateDeclaration = (node: Node): boolean => hasPrivateModifier(node) || nameIsPrivate(node)

type BindingParameter = ParameterDeclaration & { readonly name: BindingPattern }
const isBindingParameter = (parameter: ParameterDeclaration): parameter is BindingParameter => isBindingPattern(parameter.name)
const listOf = <T>(items: ReadonlyArray<T>): List<T> =>
  items.reduceRight<List<T>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })
const itemsOf = <T>(list: List<T>): T[] => {
  const items: T[] = []
  let cursor = list
  while (cursor.$ === 'Con') {
    items.push(cursor.head)
    cursor = cursor.tail
  }
  return items
}

// Candidate index 0 is `input` (counter 2), index 1 is `input3`, and so on.
const candidateNameAt = (index: number): string => (index === 0 ? 'input' : `input${index + 2}`)

const collectBindingRenamesInto = (
  parameters: ReadonlyArray<ParameterDeclaration>, sourceFile: SourceFile, renames: Map<Node, string>,
): void => {
  const tokenByText = new Map<string, number>()
  const textByToken = new Map<number, string>()
  const tokenOf = (text: string): number => {
    const known = tokenByText.get(text)
    if (known !== undefined) return known
    const token = tokenByText.size + 1
    tokenByText.set(text, token)
    textByToken.set(token, text)
    return token
  }
  const coreParameters: Parameter[] = []
  const bindings: BindingParameter[] = []
  let namedCount = 0
  for (const parameter of parameters) {
    if (isBindingParameter(parameter)) {
      bindings.push(parameter)
      coreParameters.push({ $: 'BindingParameter' })
    } else {
      namedCount += 1
      coreParameters.push({ $: 'NamedParameter', token: tokenOf(parameter.name.getText(sourceFile).trim()) })
    }
  }
  if (bindings.length === 0) return
  const candidates = Array.from({ length: namedCount + bindings.length }, (_, index) => tokenOf(candidateNameAt(index)))
  const request: RenameRequest = {
    $: 'RenameRequest',
    parameters: listOf(coreParameters),
    candidates: listOf(candidates),
  }
  const chosen = itemsOf(cuttingCore.binding_rename_tokens(request))
  bindings.forEach((parameter, index) => {
    const token = chosen[index]
    const synthetic = token === undefined ? undefined : textByToken.get(token)
    if (synthetic === undefined) {
      throw new Error(`api-extractor-next invariant: cutting core returned no synthetic name for binding ${index}`)
    }
    renames.set(parameter.name, synthetic)
  })
}
const nonJSDocParameters = (node: SignatureDeclaration | JSDocSignature): ReadonlyArray<ParameterDeclaration> | undefined =>
  isJSDocSignature(node) ? undefined : node.parameters
const parametersOf = (node: Node): ReadonlyArray<ParameterDeclaration> | undefined =>
  isFunctionLike(node) ? nonJSDocParameters(node) : undefined
const visitFunctionRenames = (node: Node, sourceFile: SourceFile, renames: Map<Node, string>): void => {
  const parameters = parametersOf(node)
  if (parameters !== undefined) collectBindingRenamesInto(parameters, sourceFile, renames)
}
const visitBindingRenames = (node: Node, sourceFile: SourceFile, renames: Map<Node, string>): void => {
  if (isJSDoc(node)) return
  visitFunctionRenames(node, sourceFile, renames)
  node.getChildren(sourceFile).forEach((child) => visitBindingRenames(child, sourceFile, renames))
}
export const collectBindingRenames = (input: { readonly root: Node; readonly sourceFile: SourceFile }): ReadonlyMap<Node, string> => {
  const renames = new Map<Node, string>()
  visitBindingRenames(input.root, input.sourceFile, renames)
  return renames
}
