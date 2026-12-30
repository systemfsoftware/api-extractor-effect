import { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { CompilerFailure } from './errors.schema.js'
import type { ExportEntityIdResolver, NamespaceExportFact, ModuleResolution, ResolverState } from './resolver-types.js'

type NamespaceContext = Pick<
  ResolverState,
  'compiler' | 'descriptors' | 'namespaceExports' | 'namespaceNames'
>

const namespaceIdOf = (resolution: ModuleResolution): string => `namespace:${resolution.moduleSymbol.id}`
const setIfAbsent = <V>(map: Map<string, V>, id: string, value: V): void => {
  if (!map.has(id)) map.set(id, value)
}
const rememberNamespaceIdentity = (context: NamespaceContext, id: string, hint: string): void => {
  setIfAbsent(context.namespaceNames, id, hint)
}

const externalNamespaceMember = (
  context: NamespaceContext, modulePath: string, member: Symbol,
): NamespaceExportFact => {
  const descriptor = context.descriptors.ensure({
    modulePath, importKind: 'named', exportName: member.name, localName: member.name, isTypeOnly: false,
  })
  return { exportName: member.name, entityId: descriptor.key }
}
const localNamespaceMember = (
  resolveEntityId: ExportEntityIdResolver, member: Symbol,
): Effect.Effect<NamespaceExportFact, CompilerFailure> =>
  resolveEntityId(member).pipe(Effect.map((entityId) => ({ exportName: member.name, entityId })))
const namespaceMember = (
  context: NamespaceContext, resolveEntityId: ExportEntityIdResolver, modulePath: string | undefined, member: Symbol,
): Effect.Effect<NamespaceExportFact, CompilerFailure> =>
  modulePath === undefined
    ? localNamespaceMember(resolveEntityId, member)
    : Effect.succeed(externalNamespaceMember(context, modulePath, member))
const namespaceExportsOf = (
  context: NamespaceContext, resolveEntityId: ExportEntityIdResolver, resolution: ModuleResolution,
): Effect.Effect<ReadonlyArray<NamespaceExportFact>, CompilerFailure> =>
  context.compiler.exportsOf(resolution.moduleSymbol).pipe(
    Effect.flatMap((members) =>
      Effect.forEach(members, (member) => namespaceMember(context, resolveEntityId, resolution.modulePath, member)),
    ),
  )
const namespaceExportsFor = (
  context: NamespaceContext, resolution: ModuleResolution, id: string, resolveEntityId: ExportEntityIdResolver,
): Effect.Effect<ReadonlyArray<NamespaceExportFact>, CompilerFailure> => {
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
  readonly resolveEntityId: ExportEntityIdResolver
}): Effect.Effect<string, CompilerFailure> => {
  const id = namespaceIdOf(input.resolution)
  rememberNamespaceIdentity(input.context, id, input.hint)
  return namespaceExportsFor(input.context, input.resolution, id, input.resolveEntityId).pipe(Effect.as(id))
}
