import type { ApiModel, Piece } from './model.js'

export type NamespaceMemberAliases = ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>

const addAlias = (
  aliases: Map<string, Map<string, Set<string>>>,
  namespaceId: string,
  entityId: string,
  exportName: string,
): void => {
  const members = aliases.get(namespaceId) ?? new Map<string, Set<string>>()
  const names = members.get(entityId) ?? new Set<string>()
  names.add(exportName)
  members.set(entityId, names)
  aliases.set(namespaceId, members)
}

const collectNamespaceExports = (
  aliases: Map<string, Map<string, Set<string>>>,
  namespaceId: string,
  pieces: ReadonlyArray<Piece>,
): void => {
  pieces.forEach((piece) => {
    if (piece.kind === 'namespaceExport') addAlias(aliases, namespaceId, piece.entityId, piece.exportedName)
    if (piece.kind === 'child' && piece.declaration.kind === 'namespace') {
      collectNamespaceExports(aliases, namespaceId, piece.declaration.content)
    }
  })
}

export const namespaceMemberAliasesOf = (model: ApiModel): NamespaceMemberAliases => {
  const aliases = new Map<string, Map<string, Set<string>>>()
  model.entities.forEach((entity) => {
    entity.namespaceExports?.forEach((item) => addAlias(aliases, entity.id, item.entityId, item.exportName))
    entity.declarations.forEach((declaration) => {
      if (declaration.kind === 'namespace') collectNamespaceExports(aliases, entity.id, declaration.content)
    })
  })
  return aliases
}

