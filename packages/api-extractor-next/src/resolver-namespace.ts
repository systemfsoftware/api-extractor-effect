import { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { CompilerFailure } from './errors.schema.js'
import type { ExportResolver, NamespaceExportFact, ModuleResolution, ResolverState } from './resolver-types.js'

type NamespaceContext = Pick<
  ResolverState,
  'compiler' | 'descriptors' | 'namespaceExports' | 'namespaceNames' | 'namespaceModulePaths'
>

const namespaceIdOf = (resolution: ModuleResolution): string => `namespace:${resolution.moduleSymbol.id}`
const setIfAbsent = <V>(map: Map<string, V>, id: string, value: V): void => {
  if (!map.has(id)) map.set(id, value)
}
const rememberNamespaceIdentity = (context: NamespaceContext, id: string, hint: string): void => {
  setIfAbsent(context.namespaceNames, id, hint)
}
const rememberNamespacePath = (context: NamespaceContext, id: string, path: string | undefined): void => {
  if (path !== undefined) setIfAbsent(context.namespaceModulePaths, id, path)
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
  context: NamespaceContext, resolveExport: ExportResolver, member: Symbol,
): Effect.Effect<NamespaceExportFact, CompilerFailure> =>
  resolveExport(member).pipe(Effect.map((resolution) =>
    resolution.kind === 'entity'
      ? { exportName: member.name, entityId: resolution.entityId }
      : externalNamespaceMember(context, resolution.modulePath, member)))
const namespaceMember = (
  context: NamespaceContext, resolveExport: ExportResolver, modulePath: string | undefined, member: Symbol,
): Effect.Effect<NamespaceExportFact, CompilerFailure> =>
  modulePath === undefined
    ? localNamespaceMember(context, resolveExport, member)
    : Effect.succeed(externalNamespaceMember(context, modulePath, member))
const namespaceExportsOf = (
  context: NamespaceContext, resolveExport: ExportResolver, resolution: ModuleResolution,
): Effect.Effect<ReadonlyArray<NamespaceExportFact>, CompilerFailure> =>
  context.compiler.exportsOf(resolution.moduleSymbol).pipe(
    Effect.flatMap((members) =>
      Effect.forEach(members, (member) => namespaceMember(context, resolveExport, resolution.modulePath, member)),
    ),
  )
const namespaceExportsFor = (
  context: NamespaceContext, resolution: ModuleResolution, id: string, resolveExport: ExportResolver,
): Effect.Effect<ReadonlyArray<NamespaceExportFact>, CompilerFailure> => {
  const cached = context.namespaceExports.get(id)
  if (cached !== undefined) return Effect.succeed(cached)
  return namespaceExportsOf(context, resolveExport, resolution).pipe(
    Effect.tap((entries) => Effect.sync(() => { context.namespaceExports.set(id, entries) })),
  )
}
export const registerModuleEntity = (input: {
  readonly context: NamespaceContext
  readonly resolution: ModuleResolution
  readonly hint: string
  readonly resolveEntityId: ExportResolver
}): Effect.Effect<string, CompilerFailure> => {
  const id = namespaceIdOf(input.resolution)
  rememberNamespaceIdentity(input.context, id, input.hint)
  rememberNamespacePath(input.context, id, input.resolution.exportPath ?? input.resolution.modulePath)
  return namespaceExportsFor(input.context, input.resolution, id, input.resolveEntityId).pipe(Effect.as(id))
}
