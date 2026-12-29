import {
  SyntaxKind,
  isBindingPattern,
  isDeclareKeyword,
  isDefaultKeyword,
  isExportKeyword,
  isIdentifier,
  isImportTypeNode,
  isJSDoc,
  isModuleBlock,
  isSyntaxList,
  isTypeLiteralNode,
  isVariableDeclaration,
  type ImportTypeNode,
  type Node,
  type SourceFile,
} from 'typescript/ast'
import { collectBindingRenames, isPrivateDeclaration, localNameOf } from './cut-bindings.js'
import { appendGap, appendPieces, gapTextBefore } from './cut-pieces.js'
import type { DeclarationKind, RawChildPiece, RawDeclaration, RawPiece } from './model.js'
import { commentOf } from './syntax.js'

export type CutMode = { readonly insideTypeLiteral: boolean; readonly insideNamespace: boolean }

export type CutContext = {
  readonly sourceFile: SourceFile
  readonly identifierTargets: ReadonlyMap<Node, string>
  readonly importTypeTargets: ReadonlyMap<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly bindingRenames: ReadonlyMap<Node, string>
}

const DECLARATION_KINDS: Partial<Record<SyntaxKind, DeclarationKind>> = {
  [SyntaxKind.CallSignature]: 'callSignature',
  [SyntaxKind.ClassDeclaration]: 'class',
  [SyntaxKind.ConstructSignature]: 'constructSignature',
  [SyntaxKind.Constructor]: 'constructor',
  [SyntaxKind.EnumDeclaration]: 'enum',
  [SyntaxKind.EnumMember]: 'enumMember',
  [SyntaxKind.FunctionDeclaration]: 'function',
  [SyntaxKind.GetAccessor]: 'getter',
  [SyntaxKind.IndexSignature]: 'indexSignature',
  [SyntaxKind.InterfaceDeclaration]: 'interface',
  [SyntaxKind.MethodDeclaration]: 'method',
  [SyntaxKind.MethodSignature]: 'method',
  [SyntaxKind.ModuleDeclaration]: 'namespace',
  [SyntaxKind.PropertyDeclaration]: 'property',
  [SyntaxKind.PropertySignature]: 'property',
  [SyntaxKind.SetAccessor]: 'setter',
  [SyntaxKind.TypeAliasDeclaration]: 'typeAlias',
  [SyntaxKind.VariableDeclaration]: 'variable',
}

const SUPPORTED_KINDS: ReadonlySet<number> = new Set(Object.keys(DECLARATION_KINDS).map(Number))

export const declarationKindOfNode = (node: Node): DeclarationKind | undefined => DECLARATION_KINDS[node.kind]

const isSupportedKind = (kind: SyntaxKind | undefined): boolean => kind !== undefined && SUPPORTED_KINDS.has(kind)

const skipped: FlatResult = { pieces: [], skipGapAfter: true }

type FlatResult = { readonly pieces: ReadonlyArray<RawPiece>; readonly skipGapAfter: boolean }

const DEFAULT_MODE: CutMode = { insideTypeLiteral: false, insideNamespace: false }

type CutOptions = {
  readonly isRoot: boolean
  readonly comment?: string
  readonly variablePrefix?: string
  readonly mode?: CutMode
}

const textOf = (node: Node, sourceFile: SourceFile): string => node.getText(sourceFile)

type FlattenState = {
  readonly pieces: Array<RawPiece>
  cursor: number
  omitNextGap: boolean
}

const flattenChildren = (
  node: Node,
  context: CutContext,
  mode: CutMode,
  sortChildren: boolean,
): FlatResult => {
  const { sourceFile } = context
  const state: FlattenState = { pieces: [], cursor: node.getStart(sourceFile), omitNextGap: false }
  node.getChildren(sourceFile).forEach((child) => processChild(child, state, node, context, mode, sortChildren))
  return finishChildren(state, node.getEnd(), sourceFile.text)
}

const processChild = (
  child: Node,
  state: FlattenState,
  parent: Node,
  context: CutContext,
  mode: CutMode,
  sortChildren: boolean,
): void => {
  if (isJSDoc(child)) {
    skipJSDocChild(child, state)
    return
  }
  processNonJSDocChild(child, state, parent, context, mode, sortChildren)
}

const skipJSDocChild = (child: Node, state: FlattenState): void => {
  state.omitNextGap = true
  state.cursor = Math.max(state.cursor, child.getEnd())
}

const processNonJSDocChild = (
  child: Node,
  state: FlattenState,
  parent: Node,
  context: CutContext,
  mode: CutMode,
  sortChildren: boolean,
): void => {
  const childStart = child.getStart(context.sourceFile)
  if (childStart < state.cursor) return
  processChildAtPosition(child, childStart, state, parent, context, mode, sortChildren)
}

const gapForChild = (state: FlattenState, childStart: number, text: string): string =>
  [state.omitNextGap === false, childStart > state.cursor].every(Boolean)
    ? gapTextBefore({ text, start: state.cursor, end: childStart })
    : ''

const resultForChild = (
  child: Node,
  parent: Node,
  context: CutContext,
  mode: CutMode,
  sortChildren: boolean,
): FlatResult =>
  declarationKindOfNode(child) === undefined
    ? flattenNode(child, context, mode, parent.kind)
    : flattenDeclarationChild(child, context, mode, sortChildren)

const processChildAtPosition = (
  child: Node,
  childStart: number,
  state: FlattenState,
  parent: Node,
  context: CutContext,
  mode: CutMode,
  sortChildren: boolean,
): void => {
  appendGap({ pieces: state.pieces, gap: gapForChild(state, childStart, context.sourceFile.text) })
  state.omitNextGap = false
  const result = resultForChild(child, parent, context, mode, sortChildren)
  appendPieces({ pieces: state.pieces, next: result.pieces })
  state.omitNextGap = result.skipGapAfter
  state.cursor = child.getEnd()
}

const appendTrailingGap = (state: FlattenState, end: number, text: string): void => {
  const shouldAppend = [state.omitNextGap === false, end > state.cursor].every(Boolean)
  if (shouldAppend) appendGap({ pieces: state.pieces, gap: text.slice(state.cursor, end) })
}

const finishChildren = (state: FlattenState, end: number, text: string): FlatResult => {
  appendTrailingGap(state, end, text)
  return { pieces: state.pieces, skipGapAfter: [state.omitNextGap, state.cursor === end].every(Boolean) }
}

const flattenDeclarationChild = (
  child: Node,
  context: CutContext,
  mode: CutMode,
  sortChildren: boolean,
): FlatResult => {
  const declaration = cutDeclaration(child, context, { isRoot: false, mode })
  const piece: RawChildPiece = {
    kind: 'child',
    declaration,
    separator: '',
    sortable: sortChildren,
    synopsis: !mode.insideTypeLiteral,
  }
  return { pieces: [piece], skipGapAfter: false }
}

const isTypeLiteralOpen = (node: Node): boolean => isTypeLiteralNode(node)
const isNamespaceBlock = (node: Node): boolean => isModuleBlock(node)

const insideTypeLiteralMode = (mode: CutMode, node: Node): boolean =>
  [mode.insideTypeLiteral, isTypeLiteralOpen(node)].some(Boolean)
const insideNamespaceMode = (mode: CutMode, node: Node): boolean =>
  [mode.insideNamespace, isNamespaceBlock(node)].some(Boolean)

const sortableParent = (parentKind: SyntaxKind | undefined): boolean =>
  [isSupportedKind(parentKind), parentKind === SyntaxKind.ModuleBlock].some(Boolean)

const sortChildrenFor = (node: Node, parentKind: SyntaxKind | undefined): boolean =>
  [isSyntaxList(node), sortableParent(parentKind)].every(Boolean)

const flattenChildrenNode = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): FlatResult => {
  const nextMode: CutMode = {
    insideTypeLiteral: insideTypeLiteralMode(mode, node),
    insideNamespace: insideNamespaceMode(mode, node),
  }
  return flattenChildren(node, context, nextMode, sortChildrenFor(node, parentKind))
}

const closingBrace = (text: string): '}' | undefined => (text === '}' ? '}' : undefined)
const braceTextIfOpen = (text: string): '{' | '}' | undefined => (text === '{' ? '{' : closingBrace(text))

const textLeaf = (text: string): FlatResult => {
  const brace = braceTextIfOpen(text)
  return brace === undefined ? nonEmptyTextLeaf(text) : { pieces: [{ kind: 'brace', text: brace }], skipGapAfter: false }
}

const nonEmptyTextLeaf = (text: string): FlatResult =>
  text === '' ? { pieces: [], skipGapAfter: false } : { pieces: [{ kind: 'text', text }], skipGapAfter: false }

const identifierLeaf = (node: Node, text: string, context: CutContext): FlatResult => {
  const targetId = context.identifierTargets.get(node)
  return targetId === undefined
    ? textLeaf(text)
    : { pieces: [{ kind: 'ref', targetId, originalName: text }], skipGapAfter: false }
}

const textOrBraceLeaf = (node: Node, context: CutContext): FlatResult => {
  const text = textOf(node, context.sourceFile)
  return isIdentifier(node) ? identifierLeaf(node, text, context) : textLeaf(text)
}

const flattenOrdinaryNode = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): FlatResult => {
  const children = node.getChildren(context.sourceFile)
  return children.length === 0
    ? textOrBraceLeaf(node, context)
    : flattenChildrenNode(node, context, mode, parentKind)
}

const importTypePieces = (node: ImportTypeNode, context: CutContext, mode: CutMode): ReadonlyArray<ReadonlyArray<RawPiece>> =>
  (node.typeArguments ?? []).map((argument) => flattenNode(argument, context, mode, node.kind).pieces)

const importTypeTargetResult = (
  node: ImportTypeNode,
  target: { readonly targetId: string; readonly nestedQualifier: string },
  context: CutContext,
  mode: CutMode,
): FlatResult => ({
  pieces: [
    {
      kind: 'importType',
      targetId: target.targetId,
      nestedQualifier: target.nestedQualifier,
      typeArguments: importTypePieces(node, context, mode),
    },
  ],
  skipGapAfter: false,
})

const renamedBindingOf = (node: Node, context: CutContext): string | undefined => {
  const renamed = context.bindingRenames.get(node)
  return renamed === undefined ? undefined : bindingNameOrUndefined(node, renamed)
}

const bindingNameOrUndefined = (node: Node, renamed: string): string | undefined =>
  isBindingPattern(node) ? renamed : undefined

type SpecialResult = { readonly result: FlatResult } | undefined

const exportKeywordResult = (
  mode: CutMode,
  parentKind: SyntaxKind | undefined,
): FlatResult =>
  [mode.insideNamespace, parentKind === SyntaxKind.ExportDeclaration].every(Boolean)
    ? { pieces: [{ kind: 'text', text: 'export' }], skipGapAfter: false }
    : skipped

const keywordFlattenSpecial = (
  node: Node,
  mode: CutMode,
  parentKind: SyntaxKind | undefined,
): SpecialResult => {
  if (isExportKeyword(node)) return { result: exportKeywordResult(mode, parentKind) }
  return removedKeywordFlatten(node)
}

const removedKeywordFlatten = (node: Node): SpecialResult =>
  [isDeclareKeyword(node), isDefaultKeyword(node)].some(Boolean) ? { result: skipped } : undefined

const importTypeTargetSpecial = (
  node: ImportTypeNode,
  context: CutContext,
  mode: CutMode,
): SpecialResult => {
  const target = context.importTypeTargets.get(node)
  return target === undefined ? undefined : { result: importTypeTargetResult(node, target, context, mode) }
}

const importTypeSpecial = (node: Node, context: CutContext, mode: CutMode): SpecialResult => {
  if (!isImportTypeNode(node)) return undefined
  return importTypeTargetSpecial(node, context, mode)
}

const specialAfterKeyword = (node: Node, context: CutContext, mode: CutMode): SpecialResult => {
  const renamed = renamedBindingOf(node, context)
  return renamed === undefined
    ? importTypeSpecial(node, context, mode)
    : { result: { pieces: [{ kind: 'text', text: renamed }], skipGapAfter: false } }
}

const specialAfterJSDoc = (
  node: Node,
  context: CutContext,
  mode: CutMode,
  parentKind: SyntaxKind | undefined,
): SpecialResult => {
  const keyword = keywordFlattenSpecial(node, mode, parentKind)
  return keyword === undefined ? specialAfterKeyword(node, context, mode) : keyword
}

const specialFlatten = (
  node: Node,
  context: CutContext,
  mode: CutMode,
  parentKind: SyntaxKind | undefined,
): SpecialResult =>
  isJSDoc(node) ? { result: skipped } : specialAfterJSDoc(node, context, mode, parentKind)

const flattenNode = (
  node: Node,
  context: CutContext,
  mode: CutMode,
  parentKind: SyntaxKind | undefined,
): FlatResult => {
  const special = specialFlatten(node, context, mode, parentKind)
  return special === undefined ? flattenOrdinaryNode(node, context, mode, parentKind) : special.result
}

const kindOrDefault = (node: Node): DeclarationKind => {
  const kind = declarationKindOfNode(node)
  return kind === undefined ? 'entryPoint' : kind
}

const modeOf = (options: CutOptions): CutMode => options.mode ?? DEFAULT_MODE

const contextForNode = (node: Node, context: CutContext): CutContext => ({
  ...context,
  bindingRenames: collectBindingRenames({ root: node, sourceFile: context.sourceFile }),
})

const commentField = (comment: string | undefined): { readonly comment?: string } =>
  comment === undefined ? {} : { comment }

const commentForCut = (node: Node, options: CutOptions, sourceFile: SourceFile): string | undefined => {
  const comment = options.comment
  return comment === undefined ? commentOf({ node, sourceFile }) : comment
}

const isRootVariable = (node: Node, options: CutOptions): boolean =>
  [options.isRoot, isVariableDeclaration(node)].every(Boolean)

const appendRootPrefix = (content: Array<RawPiece>, node: Node, options: CutOptions): void => {
  if (!isRootVariable(node, options)) return
  appendVariablePrefix(content, options.variablePrefix)
}

const appendVariablePrefix = (content: Array<RawPiece>, prefix: string | undefined): void => {
  if (prefix !== undefined) content.push({ kind: 'text', text: prefix })
}

const appendRootSuffix = (content: Array<RawPiece>, node: Node, options: CutOptions): void => {
  if (isRootVariable(node, options)) content.push({ kind: 'text', text: ';' })
}

const cutContent = (node: Node, context: CutContext, options: CutOptions): ReadonlyArray<RawPiece> => {
  const content: Array<RawPiece> = []
  const mode = modeOf(options)
  appendRootPrefix(content, node, options)
  appendPieces({ pieces: content, next: flattenNode(node, context, mode, undefined).pieces })
  appendRootSuffix(content, node, options)
  return content
}

const cutDeclaration = (node: Node, context: CutContext, options: CutOptions): RawDeclaration => {
  const { sourceFile } = context
  const start = node.getStart(sourceFile)
  const localContext = contextForNode(node, context)
  const comment = commentForCut(node, options, sourceFile)
  return {
    id: `${sourceFile.fileName}:${start}`,
    kind: kindOrDefault(node),
    localName: localNameOf({ node, sourceFile }),
    private: isPrivateDeclaration(node),
    ...commentField(comment),
    content: cutContent(node, localContext, options),
  }
}

export const cutDeclarationAt = (input: {
  readonly node: Node
  readonly context: CutContext
  readonly options: CutOptions
}): RawDeclaration => cutDeclaration(input.node, input.context, input.options)
