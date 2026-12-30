import { Effect } from 'effect'
import { SymbolFlags, type NodeHandle, type Symbol } from 'typescript/async'
import { SyntaxKind, type Declaration } from 'typescript/ast'
import { UnresolvedExport, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type {
  ExportResolution, ExportResolver, IdentifierEntityIdResolver, Resolution, ResolverState, UnresolvedResolution,
} from './resolver-types.js'
import { registerModuleEntity } from './resolver-namespace.js'
import type { SpecifierInfo } from './syntax-imports.js'

export type SymbolResolver = {
  readonly identifierEntityIdOf: IdentifierEntityIdResolver
  readonly exportResolutionOf: ExportResolver
}
type Search = { readonly chain: Array<Symbol>; readonly seen: Set<number> }

const unresolved = (reason: UnresolvedResolution['reason'], modulePath?: string): UnresolvedResolution => ({
  kind: 'unresolved', reason, ...(modulePath === undefined ? {} : { modulePath }),
})
const isDefined = <T>(value: T | undefined): value is T => value !== undefined
const isAliasSymbol = (symbol: Symbol): boolean => (symbol.flags & SymbolFlags.Alias) !== 0
export const isLocalPathOf = (input: {
  readonly path: string | undefined
  readonly localPaths: ReadonlySet<string>
}): boolean => input.path !== undefined && input.localPaths.has(input.path)
const hasLocalDeclaration = (handle: NodeHandle<Declaration>, localPaths: ReadonlySet<string>): boolean =>
  localPaths.has(String(handle.path))
const isFileModuleHandle = (handle: NodeHandle<Declaration>): boolean => handle.kind === SyntaxKind.SourceFile
const isNamespaceBoundary = (boundary: SpecifierInfo): boolean => boundary.importKind === 'star'
const isExternalNamespaceExport = (boundary: SpecifierInfo): boolean =>
  isNamespaceBoundary(boundary) && boundary.namespaceExport
const descriptorOptionsOf = (boundary: SpecifierInfo) => ({
  modulePath: boundary.modulePath, importKind: boundary.importKind, exportName: boundary.exportName,
  localName: boundary.localName, isTypeOnly: boundary.isTypeOnly,
  ...(boundary.typeOnlyStyle === undefined ? {} : { typeOnlyStyle: boundary.typeOnlyStyle }),
})
const localResolutionOf = (symbol: Symbol): Resolution => ({ kind: 'local', symbolId: symbol.id })
const importResolutionOf = (descriptorKey: string): Resolution => ({ kind: 'import', descriptorKey })
const moduleResolutionOf = (symbol: Symbol, namespaceExport: boolean, exportPath?: string): Resolution =>
  ({ kind: 'module', moduleSymbol: symbol, namespaceExport, ...(exportPath === undefined ? {} : { exportPath }) })
const externalModuleResolutionOf = (target: Symbol | undefined, boundary: SpecifierInfo): Resolution =>
  target === undefined
    ? unresolved('missing-module', boundary.modulePath)
    : {
        kind: 'module', moduleSymbol: target, modulePath: boundary.modulePath,
        exportPath: boundary.modulePath, namespaceExport: true,
      }

const localHandlesOf = (state: ResolverState, symbol: Symbol): ReadonlyArray<NodeHandle<Declaration>> =>
  symbol.declarations.filter((handle) => hasLocalDeclaration(handle, state.localPaths))
const nonAliasResolutionOfHandles = (symbol: Symbol, handles: ReadonlyArray<NodeHandle<Declaration>>): Resolution =>
  handles.some(isFileModuleHandle) ? moduleResolutionOf(symbol, false) : localResolutionOf(symbol)
const nonAliasResolution = (symbol: Symbol, handles: ReadonlyArray<NodeHandle<Declaration>>): Resolution =>
  handles.length === 0 ? unresolved('no-declaration') : nonAliasResolutionOfHandles(symbol, handles)

const boundaryAtHandle = (
  state: ResolverState, handle: NodeHandle<Declaration>,
): Effect.Effect<SpecifierInfo | undefined, ExtractFailure> =>
  state.compiler.resolveDeclaration(handle).pipe(
    Effect.map((node) => (node === undefined ? undefined : state.boundaryByNode.get(node))),
  )
const boundaryFromHandles = (
  state: ResolverState, handles: ReadonlyArray<NodeHandle<Declaration>>, index: number,
): Effect.Effect<SpecifierInfo | undefined, ExtractFailure> => {
  const handle = handles[index]
  if (handle === undefined) return Effect.undefined
  return boundaryAtHandle(state, handle).pipe(
    Effect.filterOrElse(isDefined, () => boundaryFromHandles(state, handles, index + 1)),
  )
}
const boundaryForHandles = (
  state: ResolverState, handles: ReadonlyArray<NodeHandle<Declaration>>,
): Effect.Effect<SpecifierInfo | undefined, ExtractFailure> => boundaryFromHandles(state, handles, 0)

const isExternalBoundary = (
  state: ResolverState, boundary: SpecifierInfo,
): Effect.Effect<boolean, ExtractFailure> =>
  state.compiler.resolvedModulePath(boundary.moduleSpecifier, boundary.sourceFile).pipe(
    Effect.map((path) => !isLocalPathOf({ path, localPaths: state.localPaths })),
  )
const externalNamespaceResolution = (
  state: ResolverState, symbol: Symbol, boundary: SpecifierInfo,
): Effect.Effect<Resolution, ExtractFailure> =>
  state.compiler.immediateAlias(symbol).pipe(
    Effect.map((target) => externalModuleResolutionOf(target, boundary)),
  )
const externalBoundaryResolution = (
  state: ResolverState, symbol: Symbol, boundary: SpecifierInfo,
): Effect.Effect<Resolution | undefined, ExtractFailure> =>
  isExternalNamespaceExport(boundary)
    ? externalNamespaceResolution(state, symbol, boundary)
    : Effect.succeed(importResolutionOf(state.descriptors.ensure(descriptorOptionsOf(boundary)).key))
const localNamespaceResolution = (
  state: ResolverState, symbol: Symbol, boundary: SpecifierInfo,
): Effect.Effect<Resolution, ExtractFailure> =>
  state.compiler.immediateAlias(symbol).pipe(
    Effect.map((target) =>
      target === undefined
        ? unresolved('missing-module', boundary.modulePath)
        : moduleResolutionOf(target, boundary.namespaceExport, boundary.modulePath)),
  )
const localBoundaryResolution = (
  state: ResolverState, symbol: Symbol, boundary: SpecifierInfo,
): Effect.Effect<Resolution | undefined, ExtractFailure> =>
  isNamespaceBoundary(boundary)
    ? localNamespaceResolution(state, symbol, boundary)
    : Effect.undefined
const boundaryResolution = (
  state: ResolverState, symbol: Symbol, boundary: SpecifierInfo,
): Effect.Effect<Resolution | undefined, ExtractFailure> =>
  isExternalBoundary(state, boundary).pipe(
    Effect.flatMap((external) =>
      external ? externalBoundaryResolution(state, symbol, boundary) : localBoundaryResolution(state, symbol, boundary)),
  )

const boundaryResolutionFor = (
  state: ResolverState, symbol: Symbol, boundary: SpecifierInfo | undefined,
): Effect.Effect<Resolution | undefined, ExtractFailure> =>
  boundary === undefined
    ? Effect.undefined
    : boundaryResolution(state, symbol, boundary)
const aliasResolution = (
  state: ResolverState, symbol: Symbol, handles: ReadonlyArray<NodeHandle<Declaration>>,
): Effect.Effect<Resolution | undefined, ExtractFailure> =>
  boundaryForHandles(state, handles).pipe(
    Effect.flatMap((boundary) => boundaryResolutionFor(state, symbol, boundary)),
  )
const directResolution = (state: ResolverState, symbol: Symbol): Effect.Effect<Resolution | undefined, ExtractFailure> => {
  const handles = localHandlesOf(state, symbol)
  return isAliasSymbol(symbol)
    ? aliasResolution(state, symbol, handles)
    : Effect.succeed(nonAliasResolution(symbol, handles))
}

const rememberResolution = (state: ResolverState, search: Search, resolution: Resolution): Resolution => {
  search.chain.forEach((symbol) => state.resolutionMemo.set(symbol.id, resolution))
  return resolution
}
const followUnseenAlias = (state: ResolverState, search: Search, next: Symbol): Effect.Effect<Resolution, ExtractFailure> => {
  const cached = state.resolutionMemo.get(next.id)
  if (cached !== undefined) return Effect.succeed(rememberResolution(state, search, cached))
  search.seen.add(next.id)
  search.chain.push(next)
  return stepResolution(state, search, next)
}
const followAlias = (state: ResolverState, search: Search, next: Symbol): Effect.Effect<Resolution, ExtractFailure> =>
  search.seen.has(next.id)
    ? Effect.succeed(rememberResolution(state, search, unresolved('alias-cycle')))
    : followUnseenAlias(state, search, next)
const takeAlias = (state: ResolverState, search: Search, current: Symbol): Effect.Effect<Resolution, ExtractFailure> =>
  state.compiler.immediateAlias(current).pipe(
    Effect.flatMap((next) =>
      next === undefined
        ? Effect.succeed(rememberResolution(state, search, unresolved('missing-module')))
        : followAlias(state, search, next)),
  )
const stepResolution = (state: ResolverState, search: Search, current: Symbol): Effect.Effect<Resolution, ExtractFailure> =>
  directResolution(state, current).pipe(
    Effect.flatMap((direct) =>
      direct === undefined ? takeAlias(state, search, current) : Effect.succeed(rememberResolution(state, search, direct))),
  )
const resolutionOfSymbol = (state: ResolverState, symbol: Symbol): Effect.Effect<Resolution, ExtractFailure> => {
  const cached = state.resolutionMemo.get(symbol.id)
  if (cached !== undefined) return Effect.succeed(cached)
  const search: Search = { chain: [symbol], seen: new Set([symbol.id]) }
  return stepResolution(state, search, symbol)
}

const nonModuleEntityId = (resolution: Extract<Resolution, { readonly kind: 'local' | 'import' }>): string =>
  resolution.kind === 'local' ? `local:${resolution.symbolId}` : resolution.descriptorKey
const entityIdOfResolved = (
  state: ResolverState,
  resolution: Exclude<Resolution, UnresolvedResolution>,
  hint: string,
  resolveEntityId: ExportResolver,
): Effect.Effect<string, CompilerFailure> => {
  if (resolution.kind === 'module') {
    return registerModuleEntity({ context: state, resolution, hint, resolveEntityId })
  }
  return Effect.succeed(nonModuleEntityId(resolution))
}
const externalStarModuleOf = (state: ResolverState, symbol: Symbol): string | undefined =>
  state.externalStars.find((star) => star.exportSymbolIds.has(symbol.id))?.modulePath
const unresolvedExportError = (
  state: ResolverState, symbol: Symbol, resolution: UnresolvedResolution,
): Effect.Effect<never, CompilerFailure> => {
  const make = (modulePath: string): Effect.Effect<never, CompilerFailure> =>
    Effect.fail(UnresolvedExport.make({ entryPoint: state.entryPoint, exportName: symbol.name, modulePath }))
  if (resolution.modulePath !== undefined) return make(resolution.modulePath)
  return boundaryForHandles(state, localHandlesOf(state, symbol)).pipe(
    Effect.flatMap((boundary) => make(boundary?.modulePath ?? state.entryPoint)),
  )
}

export const makeSymbolResolver = (state: ResolverState): SymbolResolver => {
  const resolutionOf = (symbol: Symbol): Effect.Effect<Resolution, ExtractFailure> => resolutionOfSymbol(state, symbol)
  const exportResolutionOf: ExportResolver = (symbol) =>
    resolutionOf(symbol).pipe(
      Effect.flatMap((resolution): Effect.Effect<ExportResolution, CompilerFailure> => {
        if (resolution.kind !== 'unresolved') {
          return entityIdOfResolved(state, resolution, symbol.name, exportResolutionOf).pipe(
            Effect.map((entityId) => ({ kind: 'entity', entityId })),
          )
        }
        const modulePath = externalStarModuleOf(state, symbol)
        return modulePath === undefined
          ? unresolvedExportError(state, symbol, resolution)
          : Effect.succeed({ kind: 'externalStar', modulePath })
      }),
    )
  const identifierEntityIdOf: IdentifierEntityIdResolver = (symbol) =>
    resolutionOf(symbol).pipe(
      Effect.flatMap((resolution) =>
        resolution.kind === 'unresolved'
          ? Effect.undefined
          : entityIdOfResolved(state, resolution, symbol.name, exportResolutionOf)),
    )
  return { identifierEntityIdOf, exportResolutionOf }
}

