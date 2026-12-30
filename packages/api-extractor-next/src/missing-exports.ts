import type { ApiModel, Declaration, Entity, Piece } from './model.js'

export type MissingExportFinding = {
  readonly typeName: string
  readonly declaration: string
  readonly entityId: string
  readonly emittedName: string
  readonly localName: string
  readonly sourceFile: string
}

type ReferenceUse = {
  readonly entityId: string
  readonly name: string
  readonly path: ReadonlyArray<string>
}

type ContentUse = {
  readonly references: ReadonlyArray<ReferenceUse>
  readonly namespaceTargets: ReadonlyArray<string>
}

const contentUseOf = (
  declarations: ReadonlyArray<Declaration>,
  rootPath: ReadonlyArray<string>,
  includePrivate: boolean,
): ContentUse => {
  const references: Array<ReferenceUse> = []
  const namespaceTargets: Array<string> = []
  const visitPieces = (pieces: ReadonlyArray<Piece>, path: ReadonlyArray<string>): void => {
    pieces.forEach((piece) => visitPiece(piece, path))
  }
  const visitPiece = (piece: Piece, path: ReadonlyArray<string>): void => {
    if (piece.kind === 'text' || piece.kind === 'brace') return
    if (piece.kind === 'ref') {
      references.push({ entityId: piece.entityId, name: piece.originalName, path })
      return
    }
    if (piece.kind === 'namespaceExport') {
      namespaceTargets.push(piece.entityId)
      references.push({ entityId: piece.entityId, name: piece.originalName, path })
      return
    }
    if (piece.kind === 'importType') {
      references.push({ entityId: piece.entityId, name: '', path })
      piece.typeArguments.forEach((argument) => visitPieces(argument, path))
      return
    }
    if (!includePrivate && piece.declaration.private) return
    visitPieces(piece.declaration.content, [...path, piece.declaration.localName])
  }
  declarations.forEach((declaration) => {
    if (!includePrivate && declaration.private) return
    visitPieces(declaration.content, rootPath)
  })
  return { references, namespaceTargets }
}

const entityByIdOf = (model: ApiModel): ReadonlyMap<string, Entity> =>
  new Map(model.entities.map((entity) => [entity.id, entity]))

const exportedIdsOf = (model: ApiModel, byId: ReadonlyMap<string, Entity>): ReadonlySet<string> => {
  const exported = new Set<string>()
  const queue: Array<string> = model.entities
    .filter((entity) => entity.exportNames.length > 0)
    .map((entity) => entity.id)
  while (queue.length > 0) {
    const id = queue.pop()
    if (id === undefined || exported.has(id)) continue
    exported.add(id)
    const entity = byId.get(id)
    if (entity === undefined) continue
    entity.namespaceExports?.forEach((item) => {
      if (!exported.has(item.entityId)) queue.push(item.entityId)
    })
    const use = contentUseOf(entity.declarations, [], false)
    use.namespaceTargets.forEach((target) => {
      if (!exported.has(target)) queue.push(target)
    })
  }
  return exported
}

const baseExemptIdsOf = (model: ApiModel, byId: ReadonlyMap<string, Entity>): ReadonlySet<string> => {
  const exempt = new Set<string>()
  model.entities.forEach((entity) => {
    entity.declarations.forEach((declaration) => {
      if (declaration.kind !== 'class') return
      contentUseOf([declaration], [], true).references.forEach((reference) => {
        const target = byId.get(reference.entityId)
        if (target === undefined) return
        if (target.localName === `${entity.localName}_base` || target.localName === `${entity.nameForEmit}_base`) {
          exempt.add(reference.entityId)
        }
      })
    })
  })
  return exempt
}

export const missingExportsOf = (model: ApiModel): ReadonlyArray<MissingExportFinding> => {
  const byId = entityByIdOf(model)
  const exported = exportedIdsOf(model, byId)
  const exempt = baseExemptIdsOf(model, byId)
  const isMissing = (id: string): boolean => {
    const entity = byId.get(id)
    return entity !== undefined && entity.kind !== 'import' && entity.kind !== 'namespace' &&
      !exported.has(id) && !exempt.has(id)
  }
  const findings: Array<MissingExportFinding> = []
  const seenFindings = new Set<string>()
  const visited = new Set<string>()
  const queue: Array<string> = model.entities
    .filter((entity) => exported.has(entity.id))
    .map((entity) => entity.id)
  while (queue.length > 0) {
    const id = queue.shift()
    if (id === undefined || visited.has(id)) continue
    visited.add(id)
    const entity = byId.get(id)
    if (entity === undefined) continue
    entity.namespaceExports?.forEach((item) => {
      if (!visited.has(item.entityId)) queue.push(item.entityId)
    })
    const use = contentUseOf(entity.declarations, [entity.nameForEmit], false)
    use.references.forEach((reference) => {
      if (reference.entityId !== entity.id && isMissing(reference.entityId)) {
        const target = byId.get(reference.entityId)
        const declaration = reference.path.join('.')
        const key = `${reference.entityId}|${declaration}`
        if (!seenFindings.has(key)) {
          seenFindings.add(key)
          const emittedName = target?.nameForEmit ?? reference.name
          const firstDeclarationId = target?.declarations[0]?.id ?? ''
          const sourceFile = firstDeclarationId.replace(/:\d+$/, '')
          findings.push({
            typeName: reference.name === '' ? emittedName : reference.name,
            declaration,
            entityId: reference.entityId,
            emittedName,
            localName: target?.localName ?? emittedName,
            sourceFile,
          })
        }
      }
      if (reference.entityId !== entity.id && !visited.has(reference.entityId)) queue.push(reference.entityId)
    })
  }
  return findings
}
