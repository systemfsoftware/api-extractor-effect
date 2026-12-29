import { Order } from 'effect'
import { makeWriter, type Writer } from './indented-writer.js'
import type { ApiModel, ChildPiece, Declaration, Entity, Piece } from './model.js'
import { sortKeyOf } from './ordering.js'
import { exportLinesOf, importLineOf, synopsisOf } from './report-lines.js'

type ReportContext = {
  readonly entityNames: ReadonlyMap<string, string>
}

const INLINE_KINDS: ReadonlySet<string> = new Set([
  'class',
  'enum',
  'function',
  'interface',
  'namespace',
  'typeAlias',
])

const isChildPiece = (piece: Piece): piece is ChildPiece => piece.kind === 'child'

const isIncludedDeclaration = (declaration: Declaration): boolean => !declaration.private

const isSortableIncludedChild = (piece: ChildPiece): boolean =>
  [piece.sortable, isIncludedDeclaration(piece.declaration)].every(Boolean)

const sortedIncludedChildren = (content: ReadonlyArray<Piece>): ReadonlyArray<ChildPiece> =>
  content.filter(isChildPiece).filter(isSortableIncludedChild)

const orderChildren = (children: ReadonlyArray<ChildPiece>): ReadonlyArray<ChildPiece> =>
  [...children].sort((left, right) =>
    Order.String(sortKeyOf(left.declaration.localName), sortKeyOf(right.declaration.localName)),
  )

const entityNameOf = (context: ReportContext, id: string, fallback: string): string => {
  const name = context.entityNames.get(id)
  return name === undefined ? fallback : name
}

type RenderState = {
  readonly context: ReportContext
  readonly ordered: ReadonlyArray<ChildPiece>
  readonly firstSeparator: string
  readonly lastSeparator: string
  sortIndex: number
}

const renderPiecesToString = (pieces: ReadonlyArray<Piece>, context: ReportContext): string => {
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  renderPieces(writer, pieces, context, false)
  return writer.toString()
}

const renderTextPiece = (writer: Writer, piece: Extract<Piece, { readonly kind: 'text' }>): void => {
  writer.write(piece.text)
}

const renderBracePiece = (writer: Writer, piece: Extract<Piece, { readonly kind: 'brace' }>): void => {
  if (piece.text === '{') writer.increaseIndent()
  else writer.decreaseIndent()
  writer.write(piece.text)
}

const renderRefPiece = (
  writer: Writer,
  piece: Extract<Piece, { readonly kind: 'ref' }>,
  state: RenderState,
): void => {
  writer.write(entityNameOf(state.context, piece.entityId, piece.originalName))
}

const renderImportTypePiece = (
  writer: Writer,
  piece: Extract<Piece, { readonly kind: 'importType' }>,
  state: RenderState,
): void => {
  const name = entityNameOf(state.context, piece.entityId, '')
  writer.write(`${name}${piece.nestedQualifier}`)
  if (piece.typeArguments.length > 0) {
    const rendered = piece.typeArguments.map((argument) => renderPiecesToString(argument, state.context))
    writer.write(`<${rendered.join(', ')}>`)
  }
}

const renderSelectedChild = (
  writer: Writer,
  piece: ChildPiece,
  state: RenderState,
  inlineExport: boolean,
): void => {
  const useOrdered = [piece.sortable, state.ordered.length > 1].every(Boolean)
  return useOrdered
    ? renderOrderedChild(writer, state, inlineExport)
    : renderChild(writer, piece, piece.separator, state.context, inlineExport)
}

const orderedSeparator = (state: RenderState): string =>
  state.sortIndex < state.ordered.length ? state.firstSeparator : state.lastSeparator

const renderOrderedChild = (writer: Writer, state: RenderState, inlineExport: boolean): void => {
  const next = state.ordered[state.sortIndex]
  state.sortIndex += 1
  if (next === undefined) return
  renderChild(writer, next, orderedSeparator(state), state.context, inlineExport)
}

const renderChildPiece = (
  writer: Writer,
  piece: ChildPiece,
  state: RenderState,
  inlineExport: boolean,
): void => {
  if (!isIncludedDeclaration(piece.declaration)) return
  renderSelectedChild(writer, piece, state, inlineExport)
}

type NonTextPiece = Exclude<Piece, { readonly kind: 'text' }>
type AfterBracePiece = Exclude<NonTextPiece, { readonly kind: 'brace' }>
type AfterRefPiece = Exclude<AfterBracePiece, { readonly kind: 'ref' }>

const renderAfterImportType = (
  writer: Writer,
  piece: AfterRefPiece,
  state: RenderState,
  inlineExport: boolean,
): void => {
  if (piece.kind === 'importType') {
    renderImportTypePiece(writer, piece, state)
    return
  }
  renderChildPiece(writer, piece, state, inlineExport)
}

const renderAfterRef = (
  writer: Writer,
  piece: AfterBracePiece,
  state: RenderState,
  inlineExport: boolean,
): void => {
  if (piece.kind === 'ref') {
    renderRefPiece(writer, piece, state)
    return
  }
  renderAfterImportType(writer, piece, state, inlineExport)
}

const renderAfterBrace = (
  writer: Writer,
  piece: NonTextPiece,
  state: RenderState,
  inlineExport: boolean,
): void => {
  if (piece.kind === 'brace') {
    renderBracePiece(writer, piece)
    return
  }
  renderAfterRef(writer, piece, state, inlineExport)
}

const renderPiece = (
  writer: Writer,
  piece: Piece,
  state: RenderState,
  inlineExport: boolean,
): void => {
  if (piece.kind === 'text') {
    renderTextPiece(writer, piece)
    return
  }
  renderAfterBrace(writer, piece, state, inlineExport)
}

const separatorAt = (pieces: ReadonlyArray<ChildPiece>, index: number): string => {
  const piece = pieces[index]
  return piece === undefined ? '' : piece.separator
}

const renderPieces = (
  writer: Writer,
  pieces: ReadonlyArray<Piece>,
  context: ReportContext,
  inlineExport: boolean,
): void => {
  const includedSortable = sortedIncludedChildren(pieces)
  const state: RenderState = {
    context,
    ordered: orderChildren(includedSortable),
    firstSeparator: separatorAt(includedSortable, 0),
    lastSeparator: separatorAt(includedSortable, includedSortable.length - 1),
    sortIndex: 0,
  }
  pieces.forEach((piece) => renderPiece(writer, piece, state, inlineExport))
}

const renderChild = (
  writer: Writer,
  piece: ChildPiece,
  separator: string,
  context: ReportContext,
  inlineExport: boolean,
): void => {
  if (piece.synopsis) writer.write(synopsisOf(piece.declaration))
  renderDeclaration(writer, piece.declaration, context, inlineExport, false)
  writer.write(separator)
}

const rootVariable = (kind: string, isRoot: boolean): boolean => [isRoot, kind === 'variable'].every(Boolean)

const kindCanInline = (declaration: Declaration, isRoot: boolean): boolean =>
  INLINE_KINDS.has(declaration.kind) ? true : rootVariable(declaration.kind, isRoot)

const inlinePrefix = (declaration: Declaration, inlineExport: boolean, isRoot: boolean): string =>
  [inlineExport, kindCanInline(declaration, isRoot)].every(Boolean) ? 'export ' : ''

const renderDeclaration = (
  writer: Writer,
  declaration: Declaration,
  context: ReportContext,
  inlineExport: boolean,
  isRoot: boolean,
): void => {
  const prefix = inlinePrefix(declaration, inlineExport, isRoot)
  if (prefix !== '') writer.write(prefix)
  renderPieces(writer, declaration.content, context, inlineExport)
}

const namespaceClauseOf = (
  context: ReportContext,
  item: { readonly exportName: string; readonly entityId: string },
): string => {
  const entityName = entityNameOf(context, item.entityId, item.exportName)
  return entityName === item.exportName ? item.exportName : `${entityName} as ${item.exportName}`
}

const renderNamespaceEntity = (
  writer: Writer,
  entity: Entity,
  context: ReportContext,
  namespaceExports: NonNullable<Entity['namespaceExports']>,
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

const renderDeclarationEntity = (
  writer: Writer,
  entity: Entity,
  context: ReportContext,
): void => {
  entity.declarations
    .filter(isIncludedDeclaration)
    .forEach((declaration) => writeDeclarationEntityDeclaration(writer, declaration, context, entity.shouldInlineExport))
}

const writeDeclarationEntityDeclaration = (
  writer: Writer,
  declaration: Declaration,
  context: ReportContext,
  inlineExport: boolean,
): void => {
  writer.ensureSkippedLine()
  writer.write(synopsisOf(declaration))
  renderDeclaration(writer, declaration, context, inlineExport, true)
  writer.ensureNewLine()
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

const writeImportLine = (writer: Writer, entity: Entity): void => {
  const importInfo = entity.importInfo
  if (importInfo !== undefined) writer.writeLine(importLineOf({ info: importInfo, nameForEmit: entity.nameForEmit }))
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
  model.starExportedExternalModulePaths.forEach((path) => writer.writeLine(`export * from "${path}";`))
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
  writer.writeLine(
    [
      `## API Report File for "${model.packageName}"`,
      '',
      '> Do not edit this file. It is a report generated by [API Extractor](https://api-extractor.com/).',
      '',
    ].join('\n'),
  )
  writer.writeLine('```ts\n')
  writeDirectiveLines(writer, model)
  writer.ensureSkippedLine()
  model.entities.forEach((entity) => writeImportLine(writer, entity))
  writer.ensureSkippedLine()
  writeEntities(writer, model, context)
  writeStarExports(writer, model)
  writePackageDocumentationNote(writer, model)
  writer.ensureSkippedLine()
  writer.writeLine('```')
  return writer.toString().replace(/ +$/gm, '')
}
