import { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { ExtractFailure } from './errors.schema.js'
import type { NamespaceExportFact, ModuleResolution, ResolverState } from './resolver-types.js'

export type EntityIdResolver = (symbol: Symbol) => Effect.Effect<string | undefined, ExtractFailure>
type NamespaceContext = Pick<
  ResolverState,
  'compiler' | 'descriptors' | 'namespaceExports' | 'namespaceNames' | 'namespaceKinds'
>

const namespaceIdOf = (resolution: ModuleResolution): string => `namespace:${resolution.moduleSymbol.id}`
const namespaceKindOf = (resolution: ModuleResolution): 'local' | 'import' =>
  resolution.namespaceExport ? 'local' : 'import'
const setIfAbsent = <V>(map: Map<string, V>, id: string, value: V): void => {
  if (!map.has(id)) map.set(id, value)
}
const rememberNamespaceIdentity = (
  context: NamespaceContext, resolution: ModuleResolution, id: string, hint: string,
): void => {
  setIfAbsent(context.namespaceNames, id, hint)
  setIfAbsent(context.namespaceKinds, id, namespaceKindOf(resolution))
}

const isDefined = <T>(value: T | undefined): value is T => value !== undefined
const externalNamespaceMember = (
  context: NamespaceContext, modulePath: string, member: Symbol,
): NamespaceExportFact => {
  const descriptor = context.descriptors.ensure({
    modulePath, importKind: 'named', exportName: member.name, localName: member.name, isTypeOnly: false,
  })
  return { exportName: member.name, entityId: descriptor.key }
}
const namespaceFactOf = (member: Symbol, entityId: string | undefined): NamespaceExportFact | undefined =>
  entityId === undefined ? undefined : { exportName: member.name, entityId }
const localNamespaceMember = (
  resolveEntityId: EntityIdResolver, member: Symbol,
): Effect.Effect<NamespaceExportFact | undefined, ExtractFailure> =>
  resolveEntityId(member).pipe(Effect.map((entityId) => namespaceFactOf(member, entityId)))
const namespaceMember = (
  context: NamespaceContext, resolveEntityId: EntityIdResolver, modulePath: string | undefined, member: Symbol,
): Effect.Effect<NamespaceExportFact | undefined, ExtractFailure> =>
  modulePath === undefined
    ? localNamespaceMember(resolveEntityId, member)
    : Effect.succeed(externalNamespaceMember(context, modulePath, member))
const namespaceExportsOf = (
  context: NamespaceContext, resolveEntityId: EntityIdResolver, resolution: ModuleResolution,
): Effect.Effect<ReadonlyArray<NamespaceExportFact>, ExtractFailure> =>
  context.compiler.exportsOf(resolution.moduleSymbol).pipe(
    Effect.flatMap((members) =>
      Effect.forEach(members, (member) => namespaceMember(context, resolveEntityId, resolution.modulePath, member)),
    ),
    Effect.map((entries) => entries.filter(isDefined)),
  )
const namespaceExportsFor = (
  context: NamespaceContext, resolution: ModuleResolution, id: string, resolveEntityId: EntityIdResolver,
): Effect.Effect<ReadonlyArray<NamespaceExportFact>, ExtractFailure> => {
  const cached = context.namespaceExports.get(id)
  if (cached !== undefined) return Effect.succeed(cached)
  return namespaceExportsOf(context, resolveEntityId, resolution).pipe(
    Effect.tap((entries) => Effect.sync(() => { context.namespaceExports.set(id, entries) })),
  )
}
export const registerModuleEntity = (input: {
  readonly context: NamespaceContext
  readonly resolution: ModuleResolution
  readonly hint: string
  readonly resolveEntityId: EntityIdResolver
}): Effect.Effect<string, ExtractFailure> => {
  const id = namespaceIdOf(input.resolution)
  rememberNamespaceIdentity(input.context, input.resolution, id, input.hint)
  return namespaceExportsFor(input.context, input.resolution, id, input.resolveEntityId).pipe(Effect.as(id))
}
