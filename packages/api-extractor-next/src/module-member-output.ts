import type {
  ExtractionFacts, RawDeclaration, RawEntityFact, RawImportTypePiece, RawPiece, RawRefPiece,
} from './model.js'

type RewriteContext = {
  readonly byId: ReadonlyMap<string, RawEntityFact>
  readonly exported: ReadonlySet<string>
}

const collectNamespaceExports = (pieces: ReadonlyArray<RawPiece>, add: (id: string) => void): void => {
  pieces.forEach((piece) => {
    if (piece.kind === 'namespaceExport') {
      add(piece.entityId)
      return
    }
    if (piece.kind === 'child') {
      collectNamespaceExports(piece.declaration.content, add)
      return
    }
    if (piece.kind === 'importType') {
      piece.typeArguments.forEach((argument) => collectNamespaceExports(argument, add))
    }
  })
}

const exportedIdsOf = (facts: ExtractionFacts, byId: ReadonlyMap<string, RawEntityFact>): ReadonlySet<string> => {
  const exported = new Set<string>()
  const queue = facts.entryExports.map((entry) => entry.entityId)
  while (queue.length > 0) {
    const id = queue.pop()
    if (id === undefined || exported.has(id)) continue
    exported.add(id)
    const entity = byId.get(id)
    if (entity === undefined) continue
    entity.namespaceExports?.forEach((item) => {
      if (!exported.has(item.targetId)) queue.push(item.targetId)
    })
    entity.declarations.forEach((declaration) =>
      collectNamespaceExports(declaration.content, (targetId) => {
        if (!exported.has(targetId)) queue.push(targetId)
      }))
  }
  return exported
}

const memberIdOf = (startId: string, qualifier: string, byId: ReadonlyMap<string, RawEntityFact>): string | undefined => {
  let currentId = startId
  const segments = qualifier.split('.').filter((segment) => segment !== '')
  for (const segment of segments) {
    const entity = byId.get(currentId)
    const member = entity?.namespaceExports?.find((item) => item.exportName === segment)
    if (member === undefined) return undefined
    currentId = member.targetId
  }
  return currentId
}

const isDroppedQualifier = (piece: RawRefPiece, context: RewriteContext): boolean => {
  if (piece.qualifier !== true) return false
  const target = context.byId.get(piece.entityId)
  return target?.kind === 'namespace' && !context.exported.has(piece.entityId)
}

const withoutFirstDot = (text: string): string | undefined => {
  const index = text.indexOf('.')
  return index < 0 ? undefined : `${text.slice(0, index)}${text.slice(index + 1)}`
}

const rewriteImportType = (piece: RawImportTypePiece, context: RewriteContext): RawImportTypePiece => {
  const typeArguments = piece.typeArguments.map((argument) => rewritePieces(argument, context))
  const target = context.byId.get(piece.entityId)
  if (piece.nestedQualifier === '' || target?.kind !== 'namespace' || context.exported.has(piece.entityId)) {
    return { ...piece, typeArguments }
  }
  const memberId = memberIdOf(piece.entityId, piece.nestedQualifier, context.byId)
  return memberId === undefined
    ? { ...piece, typeArguments }
    : { ...piece, entityId: memberId, nestedQualifier: '', typeArguments }
}

const rewritePiece = (piece: RawPiece, context: RewriteContext): RawPiece => {
  if (piece.kind === 'child') {
    return { ...piece, declaration: rewriteDeclaration(piece.declaration, context) }
  }
  if (piece.kind === 'importType') return rewriteImportType(piece, context)
  return piece
}

const rewritePieces = (pieces: ReadonlyArray<RawPiece>, context: RewriteContext): ReadonlyArray<RawPiece> => {
  const result: Array<RawPiece> = []
  let index = 0
  while (index < pieces.length) {
    const piece = pieces[index]
    if (piece === undefined) {
      index += 1
      continue
    }
    if (piece.kind === 'ref' && isDroppedQualifier(piece, context)) {
      const next = pieces[index + 1]
      if (next !== undefined && next.kind === 'text') {
        const text = withoutFirstDot(next.text)
        if (text !== undefined) {
          if (text !== '') result.push({ kind: 'text', text })
          index += 2
          continue
        }
      }
      index += 1
      continue
    }
    result.push(rewritePiece(piece, context))
    index += 1
  }
  return result
}

const rewriteDeclaration = (declaration: RawDeclaration, context: RewriteContext): RawDeclaration =>
  ({ ...declaration, content: rewritePieces(declaration.content, context) })

const rewriteEntity = (entity: RawEntityFact, context: RewriteContext): RawEntityFact => {
  if (entity.kind === 'namespace') return entity
  if (entity.kind === 'local') {
    const [first, ...rest] = entity.declarations
    return { ...entity, declarations: [rewriteDeclaration(first, context), ...rest.map((declaration) => rewriteDeclaration(declaration, context))] }
  }
  return { ...entity, declarations: entity.declarations.map((declaration) => rewriteDeclaration(declaration, context)) }
}

const unexportedNamespaceMemberIdsOf = (
  facts: ExtractionFacts, exported: ReadonlySet<string>,
): ReadonlySet<string> => {
  const ids = new Set<string>()
  facts.entities.forEach((entity) => {
    if (entity.kind !== 'namespace' || exported.has(entity.id)) return
    entity.namespaceExports.forEach((item) => ids.add(item.targetId))
  })
  return ids
}

const withoutConsumed = (entity: RawEntityFact, memberIds: ReadonlySet<string>): RawEntityFact => {
  if (!memberIds.has(entity.id)) return entity
  const { consumed, ...rest } = entity
  return consumed === true ? rest : entity
}

export const inlineUnexportedModuleMembers = (facts: ExtractionFacts): ExtractionFacts => {
  const byId = new Map(facts.entities.map((entity) => [entity.id, entity]))
  const exported = exportedIdsOf(facts, byId)
  const context: RewriteContext = { byId, exported }
  const memberIds = unexportedNamespaceMemberIdsOf(facts, exported)
  return {
    ...facts,
    entities: facts.entities.map((entity) =>
      withoutConsumed(rewriteEntity(entity, context), memberIds)),
  }
}
