import { Effect } from 'effect'
import { SymbolFlags, type NodeHandle, type Symbol } from 'typescript/async'
import { SyntaxKind, type Declaration } from 'typescript/ast'
import type { ExtractFailure } from './errors.schema.js'
import type { Resolution, ResolverState } from './resolver-types.js'
import { registerModuleEntity, type EntityIdResolver } from './resolver-namespace.js'
import type { SpecifierInfo } from './syntax-imports.js'

export type SymbolResolver = {
  readonly resolutionOf: (symbol: Symbol) => Effect.Effect<Resolution, ExtractFailure>
  readonly entityIdOf: (symbol: Symbol) => Effect.Effect<string | undefined, ExtractFailure>
}
type Search = { readonly chain: Array<Symbol>; readonly seen: Set<number> }

const NO_RESOLUTION: Resolution = { kind: 'none' }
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
})
const localResolutionOf = (symbol: Symbol): Resolution => ({ kind: 'local', symbolId: symbol.id })
const importResolutionOf = (descriptorKey: string): Resolution => ({ kind: 'import', descriptorKey })
const moduleResolutionOf = (target: Symbol | undefined, namespaceExport: boolean): Resolution =>
  target === undefined ? NO_RESOLUTION : { kind: 'module', moduleSymbol: target, namespaceExport }
const externalModuleResolutionOf = (target: Symbol | undefined, boundary: SpecifierInfo): Resolution =>
  target === undefined
    ? NO_RESOLUTION
    : { kind: 'module', moduleSymbol: target, modulePath: boundary.modulePath, namespaceExport: true }

const localHandlesOf = (state: ResolverState, symbol: Symbol): ReadonlyArray<NodeHandle<Declaration>> =>
  symbol.declarations.filter((handle) => hasLocalDeclaration(handle, state.localPaths))
const nonAliasResolutionOfHandles = (symbol: Symbol, handles: ReadonlyArray<NodeHandle<Declaration>>): Resolution =>
  handles.some(isFileModuleHandle) ? moduleResolutionOf(symbol, false) : localResolutionOf(symbol)
const nonAliasResolution = (symbol: Symbol, handles: ReadonlyArray<NodeHandle<Declaration>>): Resolution =>
  handles.length === 0 ? NO_RESOLUTION : nonAliasResolutionOfHandles(symbol, handles)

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
    Effect.map((target) => moduleResolutionOf(target, boundary.namespaceExport)),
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
    ? Effect.succeed(rememberResolution(state, search, NO_RESOLUTION))
    : followUnseenAlias(state, search, next)
const takeAlias = (state: ResolverState, search: Search, current: Symbol): Effect.Effect<Resolution, ExtractFailure> =>
  state.compiler.immediateAlias(current).pipe(
    Effect.flatMap((next) =>
      next === undefined ? Effect.succeed(rememberResolution(state, search, NO_RESOLUTION)) : followAlias(state, search, next)),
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

const isLocalResolution = (resolution: Resolution): resolution is Extract<Resolution, { readonly kind: 'local' }> =>
  resolution.kind === 'local'
const importKeyOf = (resolution: Resolution): string | undefined =>
  resolution.kind === 'import' ? resolution.descriptorKey : undefined
const nonModuleEntityId = (resolution: Resolution): string | undefined =>
  isLocalResolution(resolution) ? `local:${resolution.symbolId}` : importKeyOf(resolution)
const entityIdOfResolution = (
  state: ResolverState, resolution: Resolution, hint: string, resolveEntityId: EntityIdResolver,
): Effect.Effect<string | undefined, ExtractFailure> => {
  if (resolution.kind === 'module') {
    return registerModuleEntity({ context: state, resolution, hint, resolveEntityId })
  }
  return Effect.succeed(nonModuleEntityId(resolution))
}

export const makeSymbolResolver = (state: ResolverState): SymbolResolver => {
  const resolutionOf = (symbol: Symbol): Effect.Effect<Resolution, ExtractFailure> => resolutionOfSymbol(state, symbol)
  const entityIdOf = (symbol: Symbol): Effect.Effect<string | undefined, ExtractFailure> =>
    resolutionOf(symbol).pipe(
      Effect.flatMap((resolution) => entityIdOfResolution(state, resolution, symbol.name, entityIdOf)),
    )
  return { resolutionOf, entityIdOf }
}

