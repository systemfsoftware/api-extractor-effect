import { Order } from 'effect'
import { makeWriter, type Writer } from './indented-writer.js'
import type { ApiModel, ChildPiece, Declaration, Entity, Piece } from './model.js'
import { sortKeyOf } from './ordering.js'
import { exportLinesOf, importLineOf, synopsisOf } from './report-lines.js'

type ReportContext = { readonly entityNames: ReadonlyMap<string, string> }
type RenderState = {
  readonly context: ReportContext
  readonly ordered: ReadonlyArray<ChildPiece>
  readonly firstSeparator: string
  readonly lastSeparator: string
  sortIndex: number
}
type NonTextPiece = Exclude<Piece, { readonly kind: 'text' }>
type AfterBracePiece = Exclude<NonTextPiece, { readonly kind: 'brace' }>
type AfterRefPiece = Exclude<AfterBracePiece, { readonly kind: 'ref' }>
type AfterNamespaceExportPiece = Exclude<AfterRefPiece, { readonly kind: 'namespaceExport' }>
const INLINE_KINDS: ReadonlySet<string> = new Set(['class', 'enum', 'function', 'interface', 'namespace', 'typeAlias'])

const isChildPiece = (piece: Piece): piece is ChildPiece => piece.kind === 'child'
const isIncludedDeclaration = (declaration: Declaration): boolean => !declaration.private
const isSortableIncludedChild = (piece: ChildPiece): boolean => piece.sortable && isIncludedDeclaration(piece.declaration)
const sortedIncludedChildren = (content: ReadonlyArray<Piece>): ReadonlyArray<ChildPiece> =>
  content.filter(isChildPiece).filter(isSortableIncludedChild)
const orderChildren = (children: ReadonlyArray<ChildPiece>): ReadonlyArray<ChildPiece> =>
  [...children].sort((left, right) => Order.String(sortKeyOf(left.declaration.localName), sortKeyOf(right.declaration.localName)))
const entityNameOf = (context: ReportContext, id: string, fallback: string): string => context.entityNames.get(id) ?? fallback
const renderPiecesToString = (pieces: ReadonlyArray<Piece>, context: ReportContext): string => {
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  renderPieces(writer, pieces, context, false)
  return writer.toString()
}
const renderTextPiece = (writer: Writer, piece: Extract<Piece, { readonly kind: 'text' }>): void => { writer.write(piece.text) }
const renderBracePiece = (writer: Writer, piece: Extract<Piece, { readonly kind: 'brace' }>): void => {
  if (piece.text === '{') writer.increaseIndent()
  else writer.decreaseIndent()
  writer.write(piece.text)
}
const renderRefPiece = (writer: Writer, piece: Extract<Piece, { readonly kind: 'ref' }>, state: RenderState): void => {
  writer.write(entityNameOf(state.context, piece.entityId, piece.originalName))
}
const renderNamespaceExportPiece = (
  writer: Writer, piece: Extract<Piece, { readonly kind: 'namespaceExport' }>, state: RenderState,
): void => {
  const entityName = entityNameOf(state.context, piece.entityId, piece.originalName)
  writer.write(entityName === piece.exportedName ? piece.exportedName : `${entityName} as ${piece.exportedName}`)
}
const renderImportTypePiece = (
  writer: Writer, piece: Extract<Piece, { readonly kind: 'importType' }>, state: RenderState,
): void => {
  writer.write(`${entityNameOf(state.context, piece.entityId, '')}${piece.nestedQualifier}`)
  if (piece.typeArguments.length > 0) {
    const rendered = piece.typeArguments.map((argument) => renderPiecesToString(argument, state.context))
    writer.write(`<${rendered.join(', ')}>`)
  }
}
const usesOrdered = (piece: ChildPiece, state: RenderState): boolean => piece.sortable && state.ordered.length > 1
const renderSelectedChild = (writer: Writer, piece: ChildPiece, state: RenderState, inlineExport: boolean): void =>
  usesOrdered(piece, state)
    ? renderOrderedChild(writer, state, inlineExport)
    : renderChild(writer, piece, piece.separator, state.context, inlineExport)
const orderedSeparator = (state: RenderState): string =>
  state.sortIndex < state.ordered.length ? state.firstSeparator : state.lastSeparator
const renderOrderedChild = (writer: Writer, state: RenderState, inlineExport: boolean): void => {
  const next = state.ordered[state.sortIndex]
  state.sortIndex += 1
  if (next === undefined) return
  renderChild(writer, next, orderedSeparator(state), state.context, inlineExport)
}
const renderChildPiece = (writer: Writer, piece: ChildPiece, state: RenderState, inlineExport: boolean): void => {
  if (isIncludedDeclaration(piece.declaration)) renderSelectedChild(writer, piece, state, inlineExport)
}
const renderAfterImportType = (writer: Writer, piece: AfterNamespaceExportPiece, state: RenderState, inlineExport: boolean): void =>
  piece.kind === 'importType' ? renderImportTypePiece(writer, piece, state) : renderChildPiece(writer, piece, state, inlineExport)
const renderAfterNamespaceExport = (writer: Writer, piece: AfterRefPiece, state: RenderState, inlineExport: boolean): void =>
  piece.kind === 'namespaceExport' ? renderNamespaceExportPiece(writer, piece, state) : renderAfterImportType(writer, piece, state, inlineExport)
const renderAfterRef = (writer: Writer, piece: AfterBracePiece, state: RenderState, inlineExport: boolean): void =>
  piece.kind === 'ref' ? renderRefPiece(writer, piece, state) : renderAfterNamespaceExport(writer, piece, state, inlineExport)
const renderAfterBrace = (writer: Writer, piece: NonTextPiece, state: RenderState, inlineExport: boolean): void =>
  piece.kind === 'brace' ? renderBracePiece(writer, piece) : renderAfterRef(writer, piece, state, inlineExport)
const renderPiece = (writer: Writer, piece: Piece, state: RenderState, inlineExport: boolean): void =>
  piece.kind === 'text' ? renderTextPiece(writer, piece) : renderAfterBrace(writer, piece, state, inlineExport)
const separatorAt = (pieces: ReadonlyArray<ChildPiece>, index: number): string => {
  const piece = pieces[index]
  return piece === undefined ? '' : piece.separator
}
const renderPieces = (writer: Writer, pieces: ReadonlyArray<Piece>, context: ReportContext, inlineExport: boolean): void => {
  const includedSortable = sortedIncludedChildren(pieces)
  const state: RenderState = {
    context, ordered: orderChildren(includedSortable), firstSeparator: separatorAt(includedSortable, 0),
    lastSeparator: separatorAt(includedSortable, includedSortable.length - 1), sortIndex: 0,
  }
  pieces.forEach((piece) => renderPiece(writer, piece, state, inlineExport))
}
const renderChild = (
  writer: Writer, piece: ChildPiece, separator: string, context: ReportContext, inlineExport: boolean,
): void => {
  if (piece.synopsis) writer.write(synopsisOf(piece.declaration))
  renderDeclaration(writer, piece.declaration, context, inlineExport, false)
  writer.write(separator)
}
const isRootVariable = (declaration: Declaration, isRoot: boolean): boolean =>
  isRoot && declaration.kind === 'variable'
const kindCanInline = (declaration: Declaration, isRoot: boolean): boolean =>
  INLINE_KINDS.has(declaration.kind) || isRootVariable(declaration, isRoot)
const shouldInline = (declaration: Declaration, inlineExport: boolean, isRoot: boolean): boolean =>
  inlineExport && kindCanInline(declaration, isRoot)
const writePrefixIfPresent = (writer: Writer, prefix: string): void => {
  if (prefix !== '') writer.write(prefix)
}
const renderDeclaration = (
  writer: Writer, declaration: Declaration, context: ReportContext, inlineExport: boolean, isRoot: boolean,
): void => {
  writePrefixIfPresent(writer, shouldInline(declaration, inlineExport, isRoot) ? 'export ' : '')
  renderPieces(writer, declaration.content, context, inlineExport)
}
const namespaceClauseOf = (context: ReportContext, item: { readonly exportName: string; readonly entityId: string }): string => {
  const entityName = entityNameOf(context, item.entityId, item.exportName)
  return entityName === item.exportName ? item.exportName : `${entityName} as ${item.exportName}`
}
const renderNamespaceEntity = (
  writer: Writer, entity: Entity, context: ReportContext, namespaceExports: NonNullable<Entity['namespaceExports']>,
): void => {
  writer.ensureSkippedLine()
  writer.writeLine(`declare namespace ${entity.nameForEmit} {`)
  writer.increaseIndent()
  writer.writeLine('export {')
  writer.increaseIndent()
  writer.writeLine(namespaceExports.map((item) => namespaceClauseOf(context, item)).join(',\n'))
  writer.decreaseIndent()
  writer.writeLine('}')
  writer.decreaseIndent()
  writer.writeLine('}')
}
const writeDeclarationEntityDeclaration = (
  writer: Writer, declaration: Declaration, context: ReportContext, inlineExport: boolean,
): void => {
  writer.ensureSkippedLine()
  writer.write(synopsisOf(declaration))
  renderDeclaration(writer, declaration, context, inlineExport, true)
  writer.ensureNewLine()
}
const renderDeclarationEntity = (writer: Writer, entity: Entity, context: ReportContext): void => {
  entity.declarations.filter(isIncludedDeclaration).forEach((declaration) =>
    writeDeclarationEntityDeclaration(writer, declaration, context, entity.shouldInlineExport),
  )
}
const renderEntityBody = (writer: Writer, entity: Entity, context: ReportContext): void => {
  const namespaceExports = entity.namespaceExports
  return namespaceExports === undefined
    ? renderDeclarationEntity(writer, entity, context)
    : renderNamespaceEntity(writer, entity, context, namespaceExports)
}
const writeExportLines = (writer: Writer, entity: Entity): void => {
  exportLinesOf(entity).forEach((line) => writer.writeLine(line))
}
const renderEntity = (writer: Writer, entity: Entity, context: ReportContext): void => {
  if (!entity.consumable) return
  renderEntityBody(writer, entity, context)
  writeExportLines(writer, entity)
  writer.ensureSkippedLine()
}
const collectImportTypeIds = (piece: Extract<Piece, { readonly kind: 'importType' }>, ids: Set<string>): void => {
  ids.add(piece.entityId); piece.typeArguments.forEach((argument) => collectPieceEntityIds(argument, ids))
}
const collectIncludedDeclarationIds = (declaration: Declaration, ids: Set<string>): void => {
  if (isIncludedDeclaration(declaration)) collectPieceEntityIds(declaration.content, ids)
}
const collectPieceEntityIdAfterImportType = (piece: Exclude<Piece, { readonly kind: 'ref' | 'namespaceExport' | 'importType' }>, ids: Set<string>): void => {
  if (piece.kind === 'child') collectIncludedDeclarationIds(piece.declaration, ids)
}
const collectPieceEntityIdAfterNamespace = (piece: Exclude<Piece, { readonly kind: 'ref' | 'namespaceExport' }>, ids: Set<string>): void =>
  piece.kind === 'importType' ? collectImportTypeIds(piece, ids) : collectPieceEntityIdAfterImportType(piece, ids)
const addEntityId = (ids: Set<string>, id: string): void => { ids.add(id) }
const collectPieceEntityIdAfterRef = (piece: Exclude<Piece, { readonly kind: 'ref' }>, ids: Set<string>): void =>
  piece.kind === 'namespaceExport' ? addEntityId(ids, piece.entityId) : collectPieceEntityIdAfterNamespace(piece, ids)
const collectPieceEntityId = (piece: Piece, ids: Set<string>): void =>
  piece.kind === 'ref' ? addEntityId(ids, piece.entityId) : collectPieceEntityIdAfterRef(piece, ids)
const collectPieceEntityIds = (pieces: ReadonlyArray<Piece>, ids: Set<string>): void => {
  pieces.forEach((piece) => collectPieceEntityId(piece, ids))
}
const collectNamespaceExportIds = (namespaceExports: NonNullable<Entity['namespaceExports']>, ids: Set<string>): void => {
  namespaceExports.forEach((item) => ids.add(item.entityId))
}
const collectDeclarationUsedIds = (declarations: ReadonlyArray<Declaration>, ids: Set<string>): void => {
  declarations.filter(isIncludedDeclaration).forEach((declaration) => collectPieceEntityIds(declaration.content, ids))
}
const collectNonNamespaceUsedImportIds = (entity: Entity, ids: Set<string>): void => {
  if (entity.importInfo === undefined) collectDeclarationUsedIds(entity.declarations, ids)
}
const collectEntityContentUsedImportIds = (entity: Entity, ids: Set<string>): void => {
  if (entity.namespaceExports !== undefined) collectNamespaceExportIds(entity.namespaceExports, ids)
  else collectNonNamespaceUsedImportIds(entity, ids)
}
const collectConsumableEntityUsedImportIds = (entity: Entity, ids: Set<string>): void => {
  if (exportLinesOf(entity).length > 0) ids.add(entity.id)
  collectEntityContentUsedImportIds(entity, ids)
}
const collectEntityUsedImportIds = (entity: Entity, ids: Set<string>): void => {
  if (entity.consumable) collectConsumableEntityUsedImportIds(entity, ids)
}
const usedImportIdsOf = (model: ApiModel): ReadonlySet<string> => {
  const ids = new Set<string>(); model.entities.forEach((entity) => collectEntityUsedImportIds(entity, ids)); return ids
}
const writeUsedImportLine = (writer: Writer, entity: Entity, usedImportIds: ReadonlySet<string>, importInfo: NonNullable<Entity['importInfo']>): void => {
  if (usedImportIds.has(entity.id)) writer.writeLine(importLineOf({ info: importInfo, nameForEmit: entity.nameForEmit }))
}
const writeImportLine = (writer: Writer, entity: Entity, usedImportIds: ReadonlySet<string>): void => {
  if (entity.importInfo !== undefined) writeUsedImportLine(writer, entity, usedImportIds, entity.importInfo)
}
const writeDirectiveLines = (writer: Writer, model: ApiModel): void => {
  model.typeReferenceDirectives.forEach((directive) => writer.writeLine(`/// <reference types="${directive}" />`))
  model.libReferenceDirectives.forEach((directive) => writer.writeLine(`/// <reference lib="${directive}" />`))
}
const writeEntities = (writer: Writer, model: ApiModel, context: ReportContext): void => {
  model.entities.forEach((entity) => renderEntity(writer, entity, context))
}
const writeStarExports = (writer: Writer, model: ApiModel): void => {
  if (model.starExportedExternalModulePaths.length === 0) return
  writer.writeLine()
  model.starExportedExternalModulePaths.forEach((entry) =>
    writer.writeLine(`${entry.typeOnly ? 'export type' : 'export'} * from "${entry.path}";`),
  )
}
const writeLineAsComments = (writer: Writer, line: string): void => {
  line.split('\n').forEach((part) => {
    writer.write('// ')
    writer.write(part)
    writer.writeLine()
  })
}
const writePackageDocumentationNote = (writer: Writer, model: ApiModel): void => {
  if (model.hasPackageDocumentation) return
  writer.ensureSkippedLine()
  writeLineAsComments(writer, '(No @packageDocumentation comment for this package)')
}
export const formatApiReport = (model: ApiModel): string => {
  const context: ReportContext = {
    entityNames: new Map(model.entities.map((entity) => [entity.id, entity.nameForEmit])),
  }
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  writer.writeLine([
    `## API Report File for "${model.packageName}"`, '',
    '> Do not edit this file. It is a report generated by [API Extractor](https://api-extractor.com/).', '',
  ].join('\n'))
  writer.writeLine('```ts\n')
  writeDirectiveLines(writer, model)
  writer.ensureSkippedLine()
  const usedImportIds = usedImportIdsOf(model)
  model.entities.forEach((entity) => writeImportLine(writer, entity, usedImportIds))
  writer.ensureSkippedLine()
  writeEntities(writer, model, context)
  writeStarExports(writer, model)
  writePackageDocumentationNote(writer, model)
  writer.ensureSkippedLine()
  writer.writeLine('```')
  return writer.toString().replace(/ +$/gm, '')
}
