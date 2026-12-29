import {
  SyntaxKind,
  isBindingPattern,
  isFunctionLike,
  isJSDoc,
  isJSDocSignature,
  isPrivateIdentifier,
  type BindingPattern,
  type JSDocSignature,
  type Node,
  type ParameterDeclaration,
  type SignatureDeclaration,
  type SourceFile,
} from 'typescript/ast'
import { nameNodeOf } from './syntax.js'

const SPECIAL_LOCAL_NAMES: Partial<Record<SyntaxKind, string>> = {
  [SyntaxKind.Constructor]: 'constructor',
  [SyntaxKind.CallSignature]: 'call',
  [SyntaxKind.ConstructSignature]: 'new',
  [SyntaxKind.IndexSignature]: '[index]',
}

const localNameFromNode = (node: Node, sourceFile: SourceFile): string => {
  const name = nameNodeOf(node)
  return name === undefined ? node.kind.toString() : name.getText(sourceFile)
}

export const localNameOf = (input: { readonly node: Node; readonly sourceFile: SourceFile }): string => {
  const special = SPECIAL_LOCAL_NAMES[input.node.kind]
  return special === undefined ? localNameFromNode(input.node, input.sourceFile) : special
}

const nameIsPrivate = (node: Node): boolean => {
  const name = nameNodeOf(node)
  return name === undefined ? false : isPrivateIdentifier(name)
}

const hasPrivateModifier = (node: Node): boolean =>
  (node.getModifiers() ?? []).some((modifier) => modifier.kind === SyntaxKind.PrivateKeyword)

export const isPrivateDeclaration = (node: Node): boolean =>
  [hasPrivateModifier(node), nameIsPrivate(node)].some(Boolean)

type BindingParameter = ParameterDeclaration & { readonly name: BindingPattern }

const isBindingParameter = (parameter: ParameterDeclaration): parameter is BindingParameter =>
  isBindingPattern(parameter.name)

const syntheticCandidate = (counter: number): string => (counter === 2 ? 'input' : `input${counter}`)

const syntheticNameFor = (used: ReadonlyArray<string>, counter: number): string => {
  const candidate = syntheticCandidate(counter)
  return used.includes(candidate) ? syntheticNameFor(used, counter + 1) : candidate
}

const collectBindingRenamesInto = (
  parameters: ReadonlyArray<ParameterDeclaration>,
  sourceFile: SourceFile,
  renames: Map<Node, string>,
): void => {
  const firstBinding = parameters.findIndex(isBindingParameter)
  if (firstBinding < 0) return
  const used = parameters
    .filter((parameter) => !isBindingParameter(parameter))
    .map((parameter) => parameter.name.getText(sourceFile).trim())
  parameters
    .slice(firstBinding)
    .filter(isBindingParameter)
    .forEach((parameter) => {
      const synthetic = syntheticNameFor(used, 2)
      used.push(synthetic)
      renames.set(parameter.name, synthetic)
    })
}

const nonJSDocParameters = (
  node: SignatureDeclaration | JSDocSignature,
): ReadonlyArray<ParameterDeclaration> | undefined =>
  isJSDocSignature(node) ? undefined : node.parameters

const parametersOf = (node: Node): ReadonlyArray<ParameterDeclaration> | undefined =>
  isFunctionLike(node) ? nonJSDocParameters(node) : undefined

const visitFunctionRenames = (
  node: Node,
  sourceFile: SourceFile,
  renames: Map<Node, string>,
): void => {
  const parameters = parametersOf(node)
  if (parameters !== undefined) collectBindingRenamesInto(parameters, sourceFile, renames)
}

const visitBindingRenames = (
  node: Node,
  sourceFile: SourceFile,
  renames: Map<Node, string>,
): void => {
  if (isJSDoc(node)) return
  visitFunctionRenames(node, sourceFile, renames)
  node.getChildren(sourceFile).forEach((child) => visitBindingRenames(child, sourceFile, renames))
}

export const collectBindingRenames = (input: {
  readonly root: Node
  readonly sourceFile: SourceFile
}): ReadonlyMap<Node, string> => {
  const renames = new Map<Node, string>()
  visitBindingRenames(input.root, input.sourceFile, renames)
  return renames
}
