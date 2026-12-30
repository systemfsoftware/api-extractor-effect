import type { ApiModel, Declaration, Entity, EntryPointFacts, Piece } from './model.js'

export type MissingExportFinding = {
  readonly entryPoint: string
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
  readonly heritageOwner?: string
}

type ContentUse = {
  readonly references: ReadonlyArray<ReferenceUse>
  readonly namespaceTargets: ReadonlyArray<string>
}

const heritageOwnerField = (heritageOwner: string | undefined): { readonly heritageOwner?: string } =>
  heritageOwner === undefined ? {} : { heritageOwner }
const contentUseOf = (
  declarations: ReadonlyArray<Declaration>,
  rootPath: ReadonlyArray<string>,
  includePrivate: boolean,
): ContentUse => {
  const references: Array<ReferenceUse> = []
  const namespaceTargets: Array<string> = []
  const visitPieces = (pieces: ReadonlyArray<Piece>, path: ReadonlyArray<string>, owner: string | undefined): void => {
    pieces.forEach((piece) => visitPiece(piece, path, owner))
  }
  const visitPiece = (piece: Piece, path: ReadonlyArray<string>, owner: string | undefined): void => {
    if (piece.kind === 'text' || piece.kind === 'brace') return
    if (piece.kind === 'ref') {
      references.push({
        entityId: piece.entityId, name: piece.originalName, path,
        ...heritageOwnerField(piece.heritage === true ? owner : undefined),
      })
      return
    }
    if (piece.kind === 'namespaceExport') {
      namespaceTargets.push(piece.entityId)
      references.push({ entityId: piece.entityId, name: piece.originalName, path })
      return
    }
    if (piece.kind === 'importType') {
      references.push({ entityId: piece.entityId, name: '', path })
      piece.typeArguments.forEach((argument) => visitPieces(argument, path, owner))
      return
    }
    if (!includePrivate && piece.declaration.private) return
    const childOwner = piece.declaration.kind === 'class' ? piece.declaration.localName : owner
    visitPieces(piece.declaration.content, [...path, piece.declaration.localName], childOwner)
  }
  declarations.forEach((declaration) => {
    if (!includePrivate && declaration.private) return
    const owner = declaration.kind === 'class' ? declaration.localName : undefined
    visitPieces(declaration.content, rootPath, owner)
  })
  return { references, namespaceTargets }
}

const entityByIdOf = (model: ApiModel): ReadonlyMap<string, Entity> =>
  new Map(model.entities.map((entity) => [entity.id, entity]))

const exportedIdsOf = (
  model: ApiModel, byId: ReadonlyMap<string, Entity>, entry: EntryPointFacts,
): ReadonlySet<string> => {
  const seedIds = new Set(entry.entryExports.map((item) => item.entityId))
  const exported = new Set<string>()
  const queue: Array<string> = model.entities
    .filter((entity) => seedIds.has(entity.id))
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

const isHeritageBaseReference = (reference: ReferenceUse, target: Entity | undefined): boolean => {
  if (reference.heritageOwner === undefined || target === undefined) return false
  return target.kind === 'local' &&
    target.localName === `${reference.heritageOwner}_base` &&
    target.declarations.some((declaration) => declaration.kind === 'variable' && declaration.isConst === true)
}

const entryLabelOf = (model: ApiModel, entry: EntryPointFacts): string =>
  model.entries.length === 1 ? model.entryPoint : entry.exportPath
const findingsForEntry = (
  model: ApiModel, byId: ReadonlyMap<string, Entity>, entry: EntryPointFacts,
): ReadonlyArray<MissingExportFinding> => {
  const exported = exportedIdsOf(model, byId, entry)
  const entryPoint = entryLabelOf(model, entry)
  const isMissing = (id: string): boolean => {
    const entity = byId.get(id)
    return entity !== undefined && entity.kind !== 'import' && entity.kind !== 'namespace' && !exported.has(id)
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
      const target = byId.get(reference.entityId)
      if (
        reference.entityId !== entity.id &&
        isMissing(reference.entityId) &&
        !isHeritageBaseReference(reference, target)
      ) {
        const declaration = reference.path.join('.')
        const key = `${reference.entityId}|${declaration}`
        if (!seenFindings.has(key)) {
          seenFindings.add(key)
          const emittedName = target?.nameForEmit ?? reference.name
          const firstDeclarationId = target?.declarations[0]?.id ?? ''
          const sourceFile = firstDeclarationId.replace(/:\d+$/, '')
          findings.push({
            entryPoint,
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

export const missingExportsOf = (model: ApiModel): ReadonlyArray<MissingExportFinding> => {
  const byId = entityByIdOf(model)
  const findings: Array<MissingExportFinding> = []
  const seenFindings = new Set<string>()
  model.entries.forEach((entry) => {
    findingsForEntry(model, byId, entry).forEach((finding) => {
      const key = `${finding.entryPoint}|${finding.entityId}|${finding.declaration}`
      if (!seenFindings.has(key)) {
        seenFindings.add(key)
        findings.push(finding)
      }
    })
  })
  return findings
}
