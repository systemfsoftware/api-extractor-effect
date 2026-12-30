import { makeWriter, type Writer } from './indented-writer.js'
import type { ApiModel, Declaration, DeclarationKind, Entity, Piece, ReleaseTag } from './model.js'
import { entityIdsOfPieces } from './piece-ids.js'
import type { RollupVariant } from './request.schema.js'
import { namespaceMemberAliasesOf, type NamespaceMemberAliases } from './rollup-aliases.js'
import { trimmedIndices } from './trimming/trimmed.js'

const RELEASE_RANK: Record<ReleaseTag, number> = { none: 3, internal: 0, alpha: 1, beta: 2, public: 3 }
const THRESHOLD: Record<RollupVariant, number> = { untrimmed: -1, alpha: 1, beta: 2, public: 3 }

export type RollupFormatOptions = {
  readonly model: ApiModel
  readonly variant: RollupVariant
  readonly omitTrimmingComments?: boolean
}

type RollupContext = {
  readonly names: ReadonlyMap<string, string>
  readonly byId: ReadonlyMap<string, Entity>
  readonly namespaceMemberAliases: NamespaceMemberAliases
  readonly threshold: number
  readonly omitTrimmingComments: boolean
}

const releaseRank = (tag: ReleaseTag): number => RELEASE_RANK[tag]

const entityLevel = (entity: Entity): number =>
  entity.kind === 'import'
    ? (entity.exportNames.length > 0 ? 3 : -1)
    : releaseRank(entity.maxEffectiveReleaseTag)

const isIncludedDeclaration = (declaration: { readonly private: boolean }): boolean => !declaration.private
const mentionIdsOf = (entity: Entity): ReadonlyArray<string> => {
  if (entity.namespaceExports !== undefined) {
    return entity.namespaceExports.map((item) => item.entityId)
  }
  const content = entity.declarations
    .filter(isIncludedDeclaration)
    .flatMap((declaration) => declaration.content)
  return [...new Set(entityIdsOfPieces(isIncludedDeclaration)(content))]
}

const reachableEntitiesOf = (
  model: ApiModel,
  byId: ReadonlyMap<string, Entity>,
): ReadonlyArray<Entity> => {
  const reachable = new Set<string>()
  const stack: Array<string> = model.entities
    .filter((entity) => entity.exportNames.length > 0)
    .map((entity) => entity.id)
  while (stack.length > 0) {
    const id = stack.pop()
    if (id === undefined || reachable.has(id)) continue
    reachable.add(id)
    const entity = byId.get(id)
    if (entity === undefined) continue
    mentionIdsOf(entity).forEach((target) => {
      if (!reachable.has(target)) stack.push(target)
    })
  }
  return model.entities.filter((entity) => reachable.has(entity.id))
}

const keptEntityIdsOf = (
  reachable: ReadonlyArray<Entity>,
  threshold: number,
): ReadonlySet<string> => {
  const indexById = new Map(reachable.map((entity, index) => [entity.id, index]))
  const levels = reachable.map(entityLevel)
  const mentions = reachable.map((entity) =>
    mentionIdsOf(entity).flatMap((id) => {
      const index = indexById.get(id)
      return index === undefined ? [] : [index]
    }))
  const kept = trimmedIndices({ levels, mentions, threshold })
  return new Set(kept.map((index) => reachable[index]?.id).filter((id): id is string => id !== undefined))
}

const isInlineExport = (entity: Entity): boolean =>
  entity.shouldInlineExport ||
  (entity.kind === 'namespace' &&
    entity.exportNames.length === 1 &&
    entity.exportNames[0] === entity.rollupNameForEmit &&
    !entity.typeOnlyExportNames.includes(entity.rollupNameForEmit))

const importLineOfRollup = (entity: Entity, info: NonNullable<Entity['importInfo']>): string => {
  const name = entity.rollupNameForEmit
  const typeOnly = info.isTypeOnlyEverywhere
  const namedClause = (imported: string): string => {
    const clause = imported === name ? imported : `${imported} as ${name}`
    return typeOnly
      ? `import { type ${clause} } from '${info.modulePath}';`
      : `import { ${clause} } from '${info.modulePath}';`
  }
  if (info.importKind === 'default') {
    if (typeOnly) {
      return name === info.exportName
        ? `import type ${name} from '${info.modulePath}';`
        : `import type { default as ${name} } from '${info.modulePath}';`
    }
    return name === info.exportName
      ? `import ${name} from '${info.modulePath}';`
      : `import { default as ${name} } from '${info.modulePath}';`
  }
  if (info.importKind === 'named') return namedClause(info.exportName)
  if (info.importKind === 'star') {
    return `${typeOnly ? 'import type' : 'import'} * as ${name} from '${info.modulePath}';`
  }
  if (info.importKind === 'equals') {
    return `${typeOnly ? 'import type' : 'import'} ${name} = require('${info.modulePath}');`
  }
  const top = info.exportName.split('.')[0] ?? ''
  if (top === '') {
    return `${typeOnly ? 'import type' : 'import'} * as ${name} from '${info.modulePath}';`
  }
  const clause = top === name ? top : `${top} as ${name}`
  return typeOnly
    ? `import type { ${clause} } from '${info.modulePath}';`
    : `import { ${clause} } from '${info.modulePath}';`
}

const exportLineOfRollup = (entity: Entity, exportName: string): string => {
  const typeOnly = entity.typeOnlyExportNames.includes(exportName)
  if (exportName === 'default') {
    return typeOnly
      ? `export type { ${entity.rollupNameForEmit} as default };`
      : `export default ${entity.rollupNameForEmit};`
  }
  const clause = entity.rollupNameForEmit === exportName ? exportName : `${entity.rollupNameForEmit} as ${exportName}`
  return `export ${typeOnly ? 'type ' : ''}{ ${clause} };`
}

const exportLinesOfRollup = (entity: Entity): ReadonlyArray<string> =>
  isInlineExport(entity) ? [] : entity.exportNames.map((exportName) => exportLineOfRollup(entity, exportName))

const namespaceExportText = (context: RollupContext, piece: Extract<Piece, { readonly kind: 'namespaceExport' }>): string => {
  const name = context.names.get(piece.entityId) ?? piece.originalName
  return name === piece.exportedName ? name : `${name} as ${piece.exportedName}`
}

type RenderParent = 'root' | DeclarationKind

const renderPiecesToString = (pieces: ReadonlyArray<Piece>, context: RollupContext): string => {
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  renderPieces(writer, pieces, context, 'root', false)
  return writer.toString()
}
const isNamespaceEntity = (context: RollupContext, entityId: string): boolean => {
  const entity = context.byId.get(entityId)
  return entity !== undefined &&
    (entity.kind === 'namespace' || entity.declarations.some((declaration) => declaration.kind === 'namespace'))
}
const renderRefPiece = (
  writer: Writer,
  piece: Extract<Piece, { readonly kind: 'ref' }>,
  context: RollupContext,
  qualifiedNamespaceId: string | undefined,
): void => {
  const aliases = qualifiedNamespaceId === undefined
    ? undefined
    : context.namespaceMemberAliases.get(qualifiedNamespaceId)?.get(piece.entityId)
  const alias = aliases === undefined
    ? undefined
    : aliases.has(piece.originalName) ? piece.originalName : aliases.values().next().value
  writer.write(alias ?? context.names.get(piece.entityId) ?? piece.originalName)
}

const renderPiece = (
  writer: Writer,
  piece: Piece,
  context: RollupContext,
  parent: RenderParent,
  trimChildren: boolean,
  qualifiedNamespaceId: string | undefined,
): void => {
  if (piece.kind === 'text') {
    writer.write(piece.text)
    return
  }
  if (piece.kind === 'brace') {
    if (piece.text === '{') writer.increaseIndent()
    else writer.decreaseIndent()
    writer.write(piece.text)
    return
  }
  if (piece.kind === 'ref') {
    renderRefPiece(writer, piece, context, qualifiedNamespaceId)
    return
  }
  if (piece.kind === 'importType') {
    writer.write(`${context.names.get(piece.entityId) ?? ''}${piece.nestedQualifier}`)
    if (piece.typeArguments.length > 0) {
      const rendered = piece.typeArguments.map((argument) => renderPiecesToString(argument, context))
      writer.write(`<${rendered.join(', ')}>`)
    }
    return
  }
  if (piece.kind === 'namespaceExport') {
    writer.write(namespaceExportText(context, piece))
    return
  }
  renderChild(writer, piece, context, parent, trimChildren)
}

const renderChild = (
  writer: Writer,
  piece: Extract<Piece, { readonly kind: 'child' }>,
  context: RollupContext,
  parent: RenderParent,
  trimChildren: boolean,
): void => {
  const child = piece.declaration
  const trimmed =
    trimChildren &&
    context.threshold >= 0 &&
    releaseRank(child.doc.effectiveReleaseTag) < context.threshold
  if (trimmed) {
    if (!context.omitTrimmingComments) {
      writer.write(`/* Excluded from this release type: ${child.localName} */`)
      writer.write(piece.separator)
    }
    return
  }
  if (child.comment !== undefined) {
    writer.write(child.comment)
    writer.writeLine()
  }
  if (parent === 'namespace') writer.write('export ')
  renderPieces(writer, child.content, context, child.kind, trimChildren)
  writer.write(piece.separator)
}

const renderPieces = (
  writer: Writer,
  pieces: ReadonlyArray<Piece>,
  context: RollupContext,
  parent: RenderParent,
  trimChildren: boolean,
): void => {
  const hasNamespaceExports = pieces.some((piece) => piece.kind === 'namespaceExport')
  let wroteNamespaceExport = false
  let namespaceId: string | undefined
  let afterQualifierDot = false
  pieces.forEach((piece) => {
    if (piece.kind === 'namespaceExport') {
      if (wroteNamespaceExport) writer.write(', ')
      writer.write(namespaceExportText(context, piece))
      wroteNamespaceExport = true
      namespaceId = undefined
      afterQualifierDot = false
      return
    }
    if (hasNamespaceExports && piece.kind === 'text' && /^\s*,\s*$/.test(piece.text)) return
    if (piece.kind === 'ref') {
      renderPiece(writer, piece, context, parent, trimChildren, afterQualifierDot ? namespaceId : undefined)
      namespaceId = isNamespaceEntity(context, piece.entityId) ? piece.entityId : undefined
      afterQualifierDot = false
      return
    }
    if (piece.kind === 'text' && piece.text === '.' && namespaceId !== undefined) {
      writer.write(piece.text)
      afterQualifierDot = true
      return
    }
    namespaceId = undefined
    afterQualifierDot = false
    renderPiece(writer, piece, context, parent, trimChildren, undefined)
  })
}

const renderDeclaration = (
  writer: Writer,
  declaration: Declaration,
  context: RollupContext,
  inlineExport: boolean,
  includeComment: boolean,
  trimChildren: boolean,
): void => {
  writer.ensureSkippedLine()
  if (includeComment && declaration.comment !== undefined) {
    writer.write(declaration.comment)
    writer.writeLine()
  }
  writer.write(inlineExport ? 'export declare ' : 'declare ')
  renderPieces(writer, declaration.content, context, 'root', trimChildren)
  writer.ensureNewLine()
}

const renderSyntheticNamespace = (
  writer: Writer,
  entity: Entity,
  context: RollupContext,
  inlineExport: boolean,
): void => {
  writer.ensureSkippedLine()
  writer.writeLine(`${inlineExport ? 'export ' : ''}declare namespace ${entity.rollupNameForEmit} {`)
  writer.increaseIndent()
  const clauses = (entity.namespaceExports ?? [])
    .map((item) => {
      const name = context.names.get(item.entityId) ?? item.exportName
      return name === item.exportName ? name : `${name} as ${item.exportName}`
    })
  writer.writeLine(clauses.length === 0 ? 'export { };' : `export { ${clauses.join(', ')} };`)
  writer.decreaseIndent()
  writer.writeLine('}')
}

const writeExportClauseLines = (writer: Writer, entity: Entity): boolean => {
  const lines = exportLinesOfRollup(entity)
  if (lines.length === 0) return false
  writer.ensureSkippedLine()
  lines.forEach((line) => writer.writeLine(line))
  return true
}

const renderEntity = (
  writer: Writer,
  entity: Entity,
  context: RollupContext,
  keptBelowLevel: boolean,
): boolean => {
  const inlineExport = !keptBelowLevel && isInlineExport(entity)
  if (entity.kind === 'namespace') {
    renderSyntheticNamespace(writer, entity, context, inlineExport)
    return keptBelowLevel ? false : writeExportClauseLines(writer, entity)
  }
  entity.declarations.forEach((declaration) => {
    const trimmed =
      !keptBelowLevel &&
      context.threshold >= 0 &&
      releaseRank(declaration.doc.effectiveReleaseTag) < context.threshold
    if (trimmed) {
      if (!context.omitTrimmingComments) {
        writer.ensureSkippedLine()
        writer.writeLine(`/* Excluded declaration from this release type: ${entity.rollupNameForEmit} */`)
      }
      return
    }
    renderDeclaration(writer, declaration, context, inlineExport, !keptBelowLevel, !keptBelowLevel)
  })
  return keptBelowLevel || inlineExport ? false : writeExportClauseLines(writer, entity)
}

export const formatRollup = (options: RollupFormatOptions): string => {
  const { model } = options
  const threshold = THRESHOLD[options.variant]
  const context: RollupContext = {
    names: new Map(model.entities.map((entity) => [entity.id, entity.rollupNameForEmit])),
    byId: new Map(model.entities.map((entity) => [entity.id, entity])),
    namespaceMemberAliases: namespaceMemberAliasesOf(model),
    threshold,
    omitTrimmingComments: options.omitTrimmingComments === true,
  }
  const reachable = reachableEntitiesOf(model, context.byId)
  const kept = keptEntityIdsOf(reachable, threshold)
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  const directives = [
    ...model.typeReferenceDirectives.map((directive) => `/// <reference types="${directive}" />`),
    ...model.libReferenceDirectives.map((directive) => `/// <reference lib="${directive}" />`),
  ]
  directives.forEach((directive) => writer.writeLine(directive))
  if (directives.length > 0) writer.ensureSkippedLine()
  const imports = reachable.filter(
    (entity) => entity.kind === 'import' && entity.importInfo !== undefined && kept.has(entity.id),
  )
  imports.forEach((entity) => {
    if (entity.importInfo !== undefined) writer.writeLine(importLineOfRollup(entity, entity.importInfo))
  })
  if (imports.length > 0) writer.ensureSkippedLine()
  let wroteClause = false
  for (const entity of reachable) {
    if (entity.kind === 'import') {
      if (!kept.has(entity.id)) continue
      if (writeExportClauseLines(writer, entity)) wroteClause = true
      continue
    }
    const included = entityLevel(entity) >= threshold
    if (!kept.has(entity.id)) {
      if (!context.omitTrimmingComments) {
        writer.ensureSkippedLine()
        writer.writeLine(`/* Excluded from this release type: ${entity.rollupNameForEmit} */`)
      }
      continue
    }
    if (renderEntity(writer, entity, context, !included)) wroteClause = true
  }
  if (model.starExportedExternalModulePaths.length > 0) {
    writer.ensureSkippedLine()
    model.starExportedExternalModulePaths.forEach((entry) =>
      writer.writeLine(`${entry.typeOnly ? 'export type' : 'export'} * from "${entry.path}";`),
    )
  }
  if (!wroteClause) {
    writer.ensureSkippedLine()
    writer.writeLine('export { }')
  }
  return writer.toString().replace(/ +$/gm, '')
}
