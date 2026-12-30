import {
  NodeFlags, SyntaxKind, isBindingPattern, isDeclareKeyword, isDefaultKeyword, isExportKeyword,
  isExpressionWithTypeArguments, isHeritageClause, isIdentifier, isImportTypeNode, isJSDoc, isModuleBlock,
  isSyntaxList, isTypeLiteralNode, isVariableDeclaration,
  type ImportTypeNode, type Node, type SourceFile,
} from 'typescript/ast'
import { collectBindingRenames, isPrivateDeclaration, localNameOf } from './cut-bindings.js'
import { appendGap, appendPieces, gapTextBefore } from './cut-pieces.js'
import type { DeclarationKind, RawChildPiece, RawDeclaration, RawPiece } from './model.js'
import type { IdentifierTarget } from './resolver-types.js'
import { commentOf } from './syntax.js'

export type CutMode = {
  readonly insideTypeLiteral: boolean
  readonly insideNamespace: boolean
  readonly preserveExports: boolean
}
export type CutContext = {
  readonly sourceFile: SourceFile
  readonly identifierTargets: ReadonlyMap<Node, IdentifierTarget>
  readonly importTypeTargets: ReadonlyMap<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly shadowedNames: ReadonlyMap<Node, ReadonlyArray<string>>
  readonly bindingRenames: ReadonlyMap<Node, string>
  readonly anonymousRoot?: Node
  readonly anonymousName?: { readonly entityId: string; readonly originalName: string }
}
type CutOptions = {
  readonly isRoot: boolean
  readonly comment?: string
  readonly variablePrefix?: string
  readonly localName?: string
  readonly mode?: CutMode
  readonly anonymousName?: { readonly entityId: string; readonly originalName: string }
}
type FlatResult = { readonly pieces: ReadonlyArray<RawPiece>; readonly skipGapAfter: boolean }
type FlattenState = { readonly pieces: Array<RawPiece>; cursor: number; omitNextGap: boolean }
type SpecialResult = { readonly result: FlatResult } | undefined

const DECLARATION_KINDS: Partial<Record<SyntaxKind, DeclarationKind>> = {
  [SyntaxKind.CallSignature]: 'callSignature', [SyntaxKind.ClassDeclaration]: 'class', [SyntaxKind.ConstructSignature]: 'constructSignature',
  [SyntaxKind.Constructor]: 'constructor', [SyntaxKind.EnumDeclaration]: 'enum', [SyntaxKind.EnumMember]: 'enumMember',
  [SyntaxKind.FunctionDeclaration]: 'function', [SyntaxKind.GetAccessor]: 'getter', [SyntaxKind.IndexSignature]: 'indexSignature',
  [SyntaxKind.InterfaceDeclaration]: 'interface', [SyntaxKind.MethodDeclaration]: 'method', [SyntaxKind.MethodSignature]: 'method',
  [SyntaxKind.ModuleDeclaration]: 'namespace', [SyntaxKind.PropertyDeclaration]: 'property', [SyntaxKind.PropertySignature]: 'property',
  [SyntaxKind.SetAccessor]: 'setter', [SyntaxKind.TypeAliasDeclaration]: 'typeAlias', [SyntaxKind.VariableDeclaration]: 'variable',
}
const SUPPORTED_KINDS: ReadonlySet<number> = new Set(Object.keys(DECLARATION_KINDS).map(Number))
const skipped: FlatResult = { pieces: [], skipGapAfter: true }
const DEFAULT_MODE: CutMode = { insideTypeLiteral: false, insideNamespace: false, preserveExports: false }
const heritageField = (heritage: boolean): { readonly heritage?: true } =>
  heritage ? { heritage: true } : {}
const qualifierField = (qualifier: boolean): { readonly qualifier?: true } =>
  qualifier ? { qualifier: true } : {}
const isConstField = (isConst: boolean): { readonly isConst?: true } =>
  isConst ? { isConst: true } : {}
const isConstVariable = (node: Node): boolean =>
  node.kind === SyntaxKind.VariableDeclaration && (node.parent.flags & NodeFlags.Const) !== 0
const textOf = (node: Node, sourceFile: SourceFile): string => node.getText(sourceFile)

export const declarationKindOfNode = (node: Node): DeclarationKind | undefined => DECLARATION_KINDS[node.kind]
const isSupportedKind = (kind: SyntaxKind | undefined): boolean => kind !== undefined && SUPPORTED_KINDS.has(kind)

const shouldGap = (state: FlattenState, childStart: number): boolean => !state.omitNextGap && childStart > state.cursor
const gapForChild = (state: FlattenState, childStart: number, text: string): string =>
  shouldGap(state, childStart) ? gapTextBefore({ text, start: state.cursor, end: childStart }) : ''
const shouldAppendTrailing = (state: FlattenState, end: number): boolean => !state.omitNextGap && end > state.cursor
const appendTrailingGap = (state: FlattenState, end: number, text: string): void => {
  if (shouldAppendTrailing(state, end)) appendGap({ pieces: state.pieces, gap: text.slice(state.cursor, end) })
}
const finishChildren = (state: FlattenState, end: number, text: string): FlatResult => {
  appendTrailingGap(state, end, text)
  return { pieces: state.pieces, skipGapAfter: state.omitNextGap && state.cursor === end }
}
const skipJSDocChild = (child: Node, state: FlattenState): void => {
  state.omitNextGap = true
  state.cursor = Math.max(state.cursor, child.getEnd())
}
const resultForChild = (child: Node, parent: Node, context: CutContext, mode: CutMode, sortChildren: boolean): FlatResult =>
  declarationKindOfNode(child) === undefined
    ? flattenNode(child, context, mode, parent.kind)
    : flattenDeclarationChild(child, context, mode, sortChildren)
const processChildAtPosition = (
  child: Node, childStart: number, state: FlattenState, parent: Node, context: CutContext, mode: CutMode, sortChildren: boolean,
): void => {
  appendGap({ pieces: state.pieces, gap: gapForChild(state, childStart, context.sourceFile.text) })
  state.omitNextGap = false
  const result = resultForChild(child, parent, context, mode, sortChildren)
  appendPieces({ pieces: state.pieces, next: result.pieces })
  state.omitNextGap = result.skipGapAfter
  state.cursor = child.getEnd()
}
const processNonJSDocChild = (
  child: Node, state: FlattenState, parent: Node, context: CutContext, mode: CutMode, sortChildren: boolean,
): void => {
  const childStart = child.getStart(context.sourceFile)
  if (childStart < state.cursor) return
  processChildAtPosition(child, childStart, state, parent, context, mode, sortChildren)
}
const processChild = (
  child: Node, state: FlattenState, parent: Node, context: CutContext, mode: CutMode, sortChildren: boolean,
): void => {
  if (isJSDoc(child)) {
    skipJSDocChild(child, state)
    return
  }
  processNonJSDocChild(child, state, parent, context, mode, sortChildren)
}
const isAnonymousNameKeyword = (node: Node): boolean =>
  node.kind === SyntaxKind.ClassKeyword || node.kind === SyntaxKind.FunctionKeyword
const appendAnonymousName = (state: FlattenState, context: CutContext): void => {
  const name = context.anonymousName
  if (name === undefined) return
  state.pieces.push(
    { kind: 'text', text: ' ' },
    { kind: 'ref', entityId: name.entityId, originalName: name.originalName },
  )
}
const flattenChildren = (node: Node, context: CutContext, mode: CutMode, sortChildren: boolean): FlatResult => {
  const { sourceFile } = context
  const state: FlattenState = { pieces: [], cursor: node.getStart(sourceFile), omitNextGap: false }
  node.getChildren(sourceFile).forEach((child) => {
    processChild(child, state, node, context, mode, sortChildren)
    if (context.anonymousRoot === node && isAnonymousNameKeyword(child)) appendAnonymousName(state, context)
  })
  return finishChildren(state, node.getEnd(), sourceFile.text)
}
const flattenDeclarationChild = (child: Node, context: CutContext, mode: CutMode, sortChildren: boolean): FlatResult => {
  const declaration = cutDeclaration(child, context, { isRoot: false, mode })
  const piece: RawChildPiece = {
    kind: 'child', declaration, separator: '', sortable: sortChildren, synopsis: !mode.insideTypeLiteral,
  }
  return { pieces: [piece], skipGapAfter: false }
}
const insideTypeLiteralMode = (mode: CutMode, node: Node): boolean => mode.insideTypeLiteral || isTypeLiteralNode(node)
const insideNamespaceMode = (mode: CutMode, node: Node): boolean => mode.insideNamespace || isModuleBlock(node)
const modeForNode = (mode: CutMode, node: Node): CutMode => ({
  ...mode,
  insideTypeLiteral: insideTypeLiteralMode(mode, node),
  insideNamespace: insideNamespaceMode(mode, node),
})
type QualifiedNameNode = Node & { readonly left: Node; readonly right: Node }
const isQualifiedNameNode = (node: Node): node is QualifiedNameNode => node.kind === SyntaxKind.QualifiedName
type PropertyAccessNode = Node & { readonly expression: Node; readonly name: Node }
const isPropertyAccessNode = (node: Node): node is PropertyAccessNode => node.kind === SyntaxKind.PropertyAccessExpression
const accessPartsOf = (node: Node): { readonly left: Node; readonly right: Node } | undefined =>
  isQualifiedNameNode(node)
    ? { left: node.left, right: node.right }
    : isPropertyAccessNode(node)
      ? { left: node.expression, right: node.name }
      : undefined
const isQualifierIdentifier = (node: Node): boolean => {
  let current: Node = node
  let parent: Node = node.parent
  while (parent.kind !== SyntaxKind.SourceFile) {
    const parts = accessPartsOf(parent)
    if (parts === undefined) return false
    if (parts.left === current) return true
    if (parts.right !== current) return false
    current = parent
    parent = parent.parent
  }
  return false
}
const isClassExtendsReference = (node: Node): boolean => {
  let child: Node = node
  let parent: Node = node.parent
  while (parent.kind !== SyntaxKind.ExpressionWithTypeArguments) {
    if (
      parent.kind === SyntaxKind.HeritageClause ||
      parent.kind === SyntaxKind.ClassDeclaration ||
      parent.kind === SyntaxKind.SourceFile
    ) return false
    child = parent
    parent = parent.parent
  }
  if (!isExpressionWithTypeArguments(parent) || parent.expression !== child) return false
  const clause = parent.parent
  return isHeritageClause(clause) &&
    clause.token === SyntaxKind.ExtendsKeyword &&
    clause.parent.kind === SyntaxKind.ClassDeclaration
}
const sortableParent = (parentKind: SyntaxKind | undefined): boolean =>
  isSupportedKind(parentKind) || parentKind === SyntaxKind.ModuleBlock
const sortChildrenFor = (
  node: Node, parentKind: SyntaxKind | undefined, mode: CutMode,
): boolean => !mode.preserveExports && isSyntaxList(node) && sortableParent(parentKind)
const flattenChildrenNode = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): FlatResult =>
  flattenChildren(node, context, modeForNode(mode, node), sortChildrenFor(node, parentKind, mode))

const closingBrace = (text: string): '}' | undefined => (text === '}' ? '}' : undefined)
const braceTextIfOpen = (text: string): '{' | '}' | undefined => (text === '{' ? '{' : closingBrace(text))
const textLeaf = (text: string): FlatResult => {
  const brace = braceTextIfOpen(text)
  return brace === undefined ? nonEmptyTextLeaf(text) : { pieces: [{ kind: 'brace', text: brace }], skipGapAfter: false }
}
const nonEmptyTextLeaf = (text: string): FlatResult =>
  text === '' ? { pieces: [], skipGapAfter: false } : { pieces: [{ kind: 'text', text }], skipGapAfter: false }
const identifierLeaf = (node: Node, text: string, context: CutContext): FlatResult => {
  const target = context.identifierTargets.get(node)
  if (target === undefined) return textLeaf(text)
  const shadowedNames = context.shadowedNames.get(node)
  const ref: RawPiece = {
    kind: 'ref',
    entityId: target.entityId,
    originalName: target.originalName,
    ...heritageField(isClassExtendsReference(node)),
    ...qualifierField(isQualifierIdentifier(node)),
    ...(shadowedNames === undefined || shadowedNames.length === 0 ? {} : { shadowedNames }),
  }
  const suffix = target.suffix
  return suffix === undefined || suffix === ''
    ? { pieces: [ref], skipGapAfter: false }
    : { pieces: [ref, { kind: 'text', text: suffix }], skipGapAfter: false }
}
type ExportSpecifierNode = Node & { readonly propertyName?: Node; readonly name: Node }
const isExportSpecifier = (node: Node): node is ExportSpecifierNode => node.kind === SyntaxKind.ExportSpecifier
const isNamespaceExportSpecifier = (node: Node, mode: CutMode): node is ExportSpecifierNode =>
  mode.insideNamespace && isExportSpecifier(node)
const exportSpecifierTargetNodeOf = (node: ExportSpecifierNode): Node => node.propertyName ?? node.name
type NamespaceExportTarget = { readonly targetNode: Node; readonly targetId: string }
const namespaceExportTargetOf = (
  node: ExportSpecifierNode, context: CutContext,
): NamespaceExportTarget | undefined => {
  const targetNode = exportSpecifierTargetNodeOf(node)
  const target = context.identifierTargets.get(targetNode)
  if (target === undefined || (target.suffix !== undefined && target.suffix !== '')) return undefined
  return { targetNode, targetId: target.entityId }
}
const namespaceExportResultFor = (
  node: ExportSpecifierNode, context: CutContext, target: NamespaceExportTarget,
): FlatResult => ({
  pieces: [{
    kind: 'namespaceExport', entityId: target.targetId, originalName: textOf(target.targetNode, context.sourceFile),
    exportedName: textOf(node.name, context.sourceFile),
  }],
  skipGapAfter: false,
})
const namespaceExportFor = (node: ExportSpecifierNode, context: CutContext): FlatResult | undefined => {
  const target = namespaceExportTargetOf(node, context)
  return target === undefined ? undefined : namespaceExportResultFor(node, context, target)
}
const namespaceExportResult = (node: Node, context: CutContext, mode: CutMode): FlatResult | undefined =>
  isNamespaceExportSpecifier(node, mode) ? namespaceExportFor(node, context) : undefined
const isAccessDotNode = (node: Node): boolean => {
  if (node.kind !== SyntaxKind.DotToken) return false
  const parentKind = node.parent.kind
  return parentKind === SyntaxKind.QualifiedName || parentKind === SyntaxKind.PropertyAccessExpression
}
const textOrBraceLeaf = (node: Node, context: CutContext): FlatResult => {
  if (isAccessDotNode(node)) {
    return { pieces: [{ kind: 'text', text: '.', accessDot: true }], skipGapAfter: false }
  }
  const text = textOf(node, context.sourceFile)
  return isIdentifier(node) ? identifierLeaf(node, text, context) : textLeaf(text)
}
const flattenOrdinaryNode = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): FlatResult =>
  node.getChildren(context.sourceFile).length === 0
    ? textOrBraceLeaf(node, context)
    : flattenChildrenNode(node, context, mode, parentKind)

const importTypePieces = (node: ImportTypeNode, context: CutContext, mode: CutMode): ReadonlyArray<ReadonlyArray<RawPiece>> =>
  (node.typeArguments ?? []).map((argument) => flattenNode(argument, context, mode, node.kind).pieces)
const importTypeTargetResult = (
  node: ImportTypeNode, target: { readonly targetId: string; readonly nestedQualifier: string }, context: CutContext, mode: CutMode,
): FlatResult => {
  const shadowedNames = context.shadowedNames.get(node)
  const piece: RawPiece = {
    kind: 'importType',
    entityId: target.targetId,
    nestedQualifier: target.nestedQualifier,
    typeArguments: importTypePieces(node, context, mode),
    ...(shadowedNames === undefined || shadowedNames.length === 0 ? {} : { shadowedNames }),
  }
  return {
    pieces: node.isTypeOf ? [{ kind: 'text', text: 'typeof ' }, piece] : [piece],
    skipGapAfter: false,
  }
}
const bindingNameFor = (node: Node, renamed: string): string | undefined => (isBindingPattern(node) ? renamed : undefined)
const renamedBindingOf = (node: Node, context: CutContext): string | undefined => {
  const renamed = context.bindingRenames.get(node)
  return renamed === undefined ? undefined : bindingNameFor(node, renamed)
}
const shouldExportInNamespace = (mode: CutMode, parentKind: SyntaxKind | undefined): boolean =>
  mode.preserveExports || (mode.insideNamespace && parentKind === SyntaxKind.ExportDeclaration)
const exportKeywordResult = (mode: CutMode, parentKind: SyntaxKind | undefined): FlatResult =>
  shouldExportInNamespace(mode, parentKind) ? { pieces: [{ kind: 'text', text: 'export' }], skipGapAfter: false } : skipped
const removedKeyword = (node: Node, mode: CutMode): boolean =>
  isDeclareKeyword(node) || (isDefaultKeyword(node) && !mode.preserveExports)
const removedKeywordFlatten = (node: Node, mode: CutMode): SpecialResult =>
  removedKeyword(node, mode) ? { result: skipped } : undefined
const keywordFlattenSpecial = (node: Node, mode: CutMode, parentKind: SyntaxKind | undefined): SpecialResult => {
  if (isExportKeyword(node)) return { result: exportKeywordResult(mode, parentKind) }
  return removedKeywordFlatten(node, mode)
}
const importTypeTargetSpecial = (node: ImportTypeNode, context: CutContext, mode: CutMode): SpecialResult => {
  const target = context.importTypeTargets.get(node)
  return target === undefined ? undefined : { result: importTypeTargetResult(node, target, context, mode) }
}
const importTypeSpecial = (node: Node, context: CutContext, mode: CutMode): SpecialResult =>
  isImportTypeNode(node) ? importTypeTargetSpecial(node, context, mode) : undefined
const specialAfterKeyword = (node: Node, context: CutContext, mode: CutMode): SpecialResult => {
  const renamed = renamedBindingOf(node, context)
  return renamed === undefined
    ? importTypeSpecial(node, context, mode)
    : { result: { pieces: [{ kind: 'text', text: renamed }], skipGapAfter: false } }
}
const specialAfterJSDoc = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): SpecialResult => {
  const keyword = keywordFlattenSpecial(node, mode, parentKind)
  return keyword === undefined ? specialAfterKeyword(node, context, mode) : keyword
}
const specialFlatten = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): SpecialResult =>
  isJSDoc(node) ? { result: skipped } : specialAfterJSDoc(node, context, mode, parentKind)
const flattenWithSpecials = (
  node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined,
): FlatResult => {
  const special = specialFlatten(node, context, mode, parentKind)
  return special === undefined ? flattenOrdinaryNode(node, context, mode, parentKind) : special.result
}
const flattenNode = (node: Node, context: CutContext, mode: CutMode, parentKind: SyntaxKind | undefined): FlatResult => {
  const namespaceExport = namespaceExportResult(node, context, mode)
  if (namespaceExport !== undefined) return namespaceExport
  return flattenWithSpecials(node, context, mode, parentKind)
}

const kindOrDefault = (node: Node): DeclarationKind => declarationKindOfNode(node) ?? 'entryPoint'
const modeOf = (options: CutOptions): CutMode => options.mode ?? DEFAULT_MODE
const contextForNode = (node: Node, context: CutContext): CutContext => ({
  ...context, bindingRenames: collectBindingRenames({ root: node, sourceFile: context.sourceFile }),
})
const commentForCut = (node: Node, options: CutOptions, sourceFile: SourceFile): string | undefined =>
  options.comment ?? commentOf({ node, sourceFile })
const isRootVariable = (node: Node, options: CutOptions): boolean => options.isRoot && isVariableDeclaration(node)
const appendVariablePrefix = (content: Array<RawPiece>, prefix: string | undefined): void => {
  if (prefix !== undefined) content.push({ kind: 'text', text: prefix })
}
const appendRootPrefix = (content: Array<RawPiece>, node: Node, options: CutOptions): void => {
  if (isRootVariable(node, options)) appendVariablePrefix(content, options.variablePrefix)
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
  const comment = commentForCut(node, options, sourceFile)
  return {
    id: `${sourceFile.fileName}:${start}`, kind: kindOrDefault(node),
    localName: options.localName ?? localNameOf({ node, sourceFile }),
    private: isPrivateDeclaration(node), ...isConstField(isConstVariable(node)),
    ...(comment === undefined ? {} : { comment }),
    content: cutContent(node, contextForNode(node, context), options),
  }
}
export const cutDeclarationAt = (input: { readonly node: Node; readonly context: CutContext; readonly options: CutOptions }): RawDeclaration => {
  const context = input.options.anonymousName === undefined
    ? input.context
    : {
      ...input.context,
      anonymousRoot: input.node,
      anonymousName: input.options.anonymousName,
    }
  return cutDeclaration(input.node, context, input.options)
}
