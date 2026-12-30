import { Match, Order, pipe } from 'effect'
import { makeWriter, type Writer } from './indented-writer.js'
import type { ApiModel, Augmentation, ChildPiece, Declaration, Entity, Piece } from './model.js'
import { sortKeyOf } from './ordering.js'
import { entityIdsOfPieces } from './piece-ids.js'
import { exportLinesFor, exportLinesOf, importLineOf, synopsisOf } from './report-lines.js'

export type ReportContext = {
  readonly entityNames: ReadonlyMap<string, string>
  readonly namespaceExportNames: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>
  readonly includeSynopsis?: boolean
}
type RenderState = {
  readonly context: ReportContext
  readonly ordered: ReadonlyArray<ChildPiece>
  readonly firstSeparator: string
  readonly lastSeparator: string
  sortIndex: number
}
const INLINE_KINDS: ReadonlySet<string> = new Set(['class', 'enum', 'function', 'interface', 'namespace', 'typeAlias'])

const isChildPiece = (piece: Piece): piece is ChildPiece => piece.kind === 'child'
const isIncludedDeclaration = (declaration: { readonly private: boolean }): boolean => !declaration.private
const isSortableIncludedChild = (piece: ChildPiece): boolean => piece.sortable && isIncludedDeclaration(piece.declaration)
const sortedIncludedChildren = (content: ReadonlyArray<Piece>): ReadonlyArray<ChildPiece> =>
  content.filter(isChildPiece).filter(isSortableIncludedChild)
const signatureSortKeys: Partial<Record<Declaration['kind'], string>> = {
  callSignature: '\u0000call',
  constructor: '\u0000constructor',
  constructSignature: '\u0000constructSignature',
  indexSignature: '\u0000indexSignature',
}
const childSortKeyOf = (declaration: Declaration): string =>
  signatureSortKeys[declaration.kind] ?? sortKeyOf(declaration.localName)
const orderChildren = (children: ReadonlyArray<ChildPiece>): ReadonlyArray<ChildPiece> =>
  [...children].sort((left, right) => Order.String(childSortKeyOf(left.declaration), childSortKeyOf(right.declaration)))
const entityNameOf = (context: ReportContext, id: string, fallback: string): string => context.entityNames.get(id) ?? fallback
const namespaceAliasOf = (aliases: ReadonlySet<string> | undefined, originalName: string): string | undefined => {
  if (aliases === undefined) return undefined
  if (aliases.has(originalName)) return originalName
  return [...aliases].sort((left, right) => Order.String(left, right))[0]
}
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
const renderRefPiece = (
  writer: Writer,
  piece: Extract<Piece, { readonly kind: 'ref' }>,
  state: RenderState,
  qualifiedName?: string,
): void => {
  writer.write(qualifiedName ?? entityNameOf(state.context, piece.entityId, piece.originalName))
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
const renderPieceMatch = pipe(
  Match.fn((_writer: Writer, _state: RenderState, _inlineExport: boolean, piece: Piece) => piece),
  Match.discriminatorsExhaustive('kind')({
    text: (piece, writer) => renderTextPiece(writer, piece),
    brace: (piece, writer) => renderBracePiece(writer, piece),
    ref: (piece, writer, state) => renderRefPiece(writer, piece, state),
    namespaceExport: (piece, writer, state) => renderNamespaceExportPiece(writer, piece, state),
    importType: (piece, writer, state) => renderImportTypePiece(writer, piece, state),
    child: (piece, writer, state, inlineExport) => renderChildPiece(writer, piece, state, inlineExport),
  }),
)
const renderPiece = (writer: Writer, piece: Piece, state: RenderState, inlineExport: boolean): void => renderPieceMatch(writer, state, inlineExport, piece)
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
  let qualifier: string | undefined
  let lastRef: string | undefined
  pieces.forEach((piece) => {
    if (piece.kind === 'ref') {
      const qualifiedName = namespaceAliasOf(
        qualifier === undefined ? undefined : context.namespaceExportNames.get(qualifier)?.get(piece.entityId),
        piece.originalName,
      )
      renderRefPiece(writer, piece, state, qualifiedName)
      lastRef = piece.entityId
      qualifier = undefined
      return
    }
    if (piece.kind === 'text') {
      renderTextPiece(writer, piece)
      if (piece.text === '.' && lastRef !== undefined) {
        qualifier = lastRef
      } else {
        qualifier = undefined
        if (piece.text.trim() !== '') lastRef = undefined
      }
      return
    }
    qualifier = undefined
    lastRef = undefined
    renderPiece(writer, piece, state, inlineExport)
  })
}
const renderChild = (
  writer: Writer, piece: ChildPiece, separator: string, context: ReportContext, inlineExport: boolean,
): void => {
  if (piece.synopsis && context.includeSynopsis !== false) writer.write(synopsisOf(piece.declaration))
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
const renderDeclarationEntity = (
  writer: Writer, entity: Entity, context: ReportContext, inlineExport: boolean,
): void => {
  entity.declarations.filter(isIncludedDeclaration).forEach((declaration) =>
    writeDeclarationEntityDeclaration(writer, declaration, context, inlineExport),
  )
}
const renderEntityBody = (
  writer: Writer, entity: Entity, context: ReportContext, inlineExport: boolean,
): void => {
  const namespaceExports = entity.namespaceExports
  return namespaceExports === undefined
    ? renderDeclarationEntity(writer, entity, context, inlineExport)
    : renderNamespaceEntity(writer, entity, context, namespaceExports)
}
export type ReportEntityOptions = {
  readonly exportNames?: ReadonlyArray<string>
  readonly typeOnlyNames?: ReadonlyArray<string>
  readonly inlineExport?: boolean
  readonly renderBody?: boolean
}
export type ReportEntityRender = ReportEntityOptions & {
  readonly writer: Writer
  readonly entity: Entity
  readonly context: ReportContext
}
export const renderReportEntity = (input: ReportEntityRender): void => {
  const { writer, entity, context } = input
  if (!entity.consumable) return
  const inlineExport = input.inlineExport ?? entity.shouldInlineExport
  if (input.renderBody !== false) renderEntityBody(writer, entity, context, inlineExport)
  const lines = exportLinesFor({
    entity,
    exportNames: input.exportNames ?? entity.exportNames,
    typeOnlyNames: input.typeOnlyNames ?? entity.typeOnlyExportNames,
    inline: inlineExport,
  })
  lines.forEach((line) => writer.writeLine(line))
  writer.ensureSkippedLine()
}
const renderEntity = (writer: Writer, entity: Entity, context: ReportContext): void => {
  renderReportEntity({ writer, entity, context })
}
const entityUsedIdsOf = (entity: Entity): ReadonlyArray<string> => {
  const namespaceExports = entity.namespaceExports
  if (namespaceExports !== undefined) return namespaceExports.map((item) => item.entityId)
  const content = entity.declarations
    .filter(isIncludedDeclaration)
    .flatMap((declaration) => declaration.content)
  return entityIdsOfPieces(isIncludedDeclaration)(content)
}
const collectUsedIdsOfConsumableEntity = (entity: Entity, ids: Set<string>): void => {
  if (exportLinesOf(entity).length > 0) ids.add(entity.id)
  entityUsedIdsOf(entity).forEach((id) => ids.add(id))
}
const collectUsedIdsOfEntity = (entity: Entity, ids: Set<string>): void => {
  if (entity.consumable) collectUsedIdsOfConsumableEntity(entity, ids)
}
export const usedImportIdsOf = (model: ApiModel): ReadonlySet<string> => {
  const ids = new Set<string>()
  model.entities.forEach((entity) => collectUsedIdsOfEntity(entity, ids))
  model.augmentations.forEach((augmentation) =>
    entityIdsOfPieces(isIncludedDeclaration)(augmentation.declaration.content)
      .forEach((id) => ids.add(id)))
  return ids
}
const writeUsedImportLine = (writer: Writer, entity: Entity, usedImportIds: ReadonlySet<string>, importInfo: NonNullable<Entity['importInfo']>): void => {
  if (usedImportIds.has(entity.id)) writer.writeLine(importLineOf({ info: importInfo, nameForEmit: entity.nameForEmit }))
}
export const writeImportLine = (input: {
  readonly writer: Writer
  readonly entity: Entity
  readonly usedImportIds: ReadonlySet<string>
}): void => {
  const { writer, entity, usedImportIds } = input
  if (entity.importInfo !== undefined) writeUsedImportLine(writer, entity, usedImportIds, entity.importInfo)
}
export const writeDirectiveLines = (input: { readonly writer: Writer; readonly model: ApiModel }): void => {
  const { writer, model } = input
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
const addNamespaceAlias = (
  names: Map<string, Set<string>>,
  entityId: string,
  exportName: string,
): void => {
  const aliases = names.get(entityId) ?? new Set<string>()
  aliases.add(exportName)
  names.set(entityId, aliases)
}
const namespaceExportNamesOfEntity = (entity: Entity): ReadonlyMap<string, ReadonlySet<string>> | undefined => {
  const names = new Map<string, Set<string>>()
  entity.namespaceExports?.forEach((item) => addNamespaceAlias(names, item.entityId, item.exportName))
  entity.declarations.forEach((declaration) => {
    declaration.content.forEach((piece) => {
      if (piece.kind === 'namespaceExport') addNamespaceAlias(names, piece.entityId, piece.exportedName)
    })
  })
  return names.size === 0 ? undefined : names
}
export const reportContextOf = (model: ApiModel): ReportContext => ({
  entityNames: new Map(model.entities.map((entity) => [entity.id, entity.nameForEmit])),
  namespaceExportNames: new Map(
    model.entities.flatMap((entity) => {
      const names = namespaceExportNamesOfEntity(entity)
      return names === undefined ? [] : [[entity.id, names] as const]
    }),
  ),
})
const writeAugmentation = (writer: Writer, augmentation: Augmentation, context: ReportContext): void => {
  writer.ensureSkippedLine()
  writer.write(synopsisOf(augmentation.declaration))
  writer.write('declare ')
  renderPieces(writer, augmentation.declaration.content, { ...context, includeSynopsis: false }, false)
  writer.ensureNewLine()
}
export const writeReportAugmentations = (input: {
  readonly writer: Writer
  readonly augmentations: ReadonlyArray<Augmentation>
  readonly context: ReportContext
}): void => {
  input.augmentations.forEach((augmentation) => writeAugmentation(input.writer, augmentation, input.context))
}
export const formatApiReport = (model: ApiModel): string => {
  const context = reportContextOf(model)
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  writer.writeLine([
    `## API Report File for "${model.packageName}"`, '',
    '> Do not edit this file. It is a report generated by [API Extractor](https://api-extractor.com/).', '',
  ].join('\n'))
  writer.writeLine('```ts\n')
  writeDirectiveLines({ writer, model })
  writer.ensureSkippedLine()
  const usedImportIds = usedImportIdsOf(model)
  model.entities.forEach((entity) => writeImportLine({ writer, entity, usedImportIds }))
  writer.ensureSkippedLine()
  writeEntities(writer, model, context)
  writeReportAugmentations({ writer, augmentations: model.augmentations, context })
  writeStarExports(writer, model)
  writePackageDocumentationNote(writer, model)
  writer.ensureSkippedLine()
  writer.writeLine('```')
  return writer.toString().replace(/ +$/gm, '')
}
