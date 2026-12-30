import { SymbolFlags, type NodeHandle, type Symbol } from 'typescript/async'
import {
  SyntaxKind, isStringLiteralLikeNode, type Declaration, type Node, type SourceFile, type StringLiteralLikeNode,
} from 'typescript/ast'
import { makeDescriptorTable, type ImportDescriptorTable } from './descriptors.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact } from './model.js'
import type { LoadedSources, OpenedProgram } from './program.js'
import { importSyntaxOf, type SpecifierInfo, type StarExportInfo } from './syntax-imports.js'
import { importTypeUsesOf, type ImportTypeUse } from './syntax.js'

export type NamespaceExportFact = { readonly exportName: string; readonly entityId: string }
export type ExtractionIndex = {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly descriptors: ImportDescriptorTable
  readonly identifierTargets: ReadonlyMap<Node, string>
  readonly importTypeTargets: ReadonlyMap<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly entryExports: ReadonlyArray<EntryExportFact>
  readonly externalStarPaths: ReadonlyArray<string>
  readonly namespaceExports: ReadonlyMap<string, ReadonlyArray<NamespaceExportFact>>
  readonly namespaceNames: ReadonlyMap<string, string>
  readonly namespaceKinds: ReadonlyMap<string, 'local' | 'import'>
}
type ModuleResolution = {
  readonly kind: 'module'; readonly moduleSymbol: Symbol; readonly descriptorKey?: string
  readonly modulePath?: string; readonly namespaceExport: boolean
}
type Resolution =
  | { readonly kind: 'local'; readonly symbolId: number }
  | { readonly kind: 'import'; readonly descriptorKey: string }
  | ModuleResolution
  | { readonly kind: 'none' }
type AliasDecision = { readonly done: true; readonly resolution: Resolution } | { readonly done: false }
type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }
type SearchState = { readonly chain: Array<Symbol>; readonly seen: Set<number> }
type DescriptorTable = ImportDescriptorTable

const NO_RESOLUTION: Resolution = { kind: 'none' }
const noneDecision: AliasDecision = { done: true, resolution: NO_RESOLUTION }
const resolvedFileNameOf = (resolved: { readonly resolvedFileName: string } | undefined): string | undefined =>
  resolved === undefined ? undefined : resolved.resolvedFileName
const isAliasSymbol = (symbol: Symbol): boolean => (symbol.flags & SymbolFlags.Alias) !== 0
const isLocalPath = (path: string | undefined, localPaths: ReadonlySet<string>): boolean =>
  path !== undefined && localPaths.has(path)
const hasLocalDeclaration = (handle: NodeHandle<Declaration>, localPaths: ReadonlySet<string>): boolean =>
  localPaths.has(String(handle.path))
const isFileModuleHandle = (handle: NodeHandle<Declaration>): boolean => handle.kind === SyntaxKind.SourceFile
const isNamespaceBoundary = (boundary: SpecifierInfo): boolean => boundary.importKind === 'star'
const isExternalNamespaceExport = (boundary: SpecifierInfo): boolean =>
  isNamespaceBoundary(boundary) && boundary.namespaceExport
const isDefined = <T>(value: T | undefined): value is T => value !== undefined
const descriptorOptionsOf = (boundary: SpecifierInfo) => ({
  modulePath: boundary.modulePath, importKind: boundary.importKind, exportName: boundary.exportName,
  localName: boundary.localName, isTypeOnly: boundary.isTypeOnly,
})
const localDecision = (symbol: Symbol): AliasDecision => ({ done: true, resolution: { kind: 'local', symbolId: symbol.id } })
const importDecision = (descriptorKey: string): AliasDecision => ({ done: true, resolution: { kind: 'import', descriptorKey } })
const moduleResolutionOf = (target: Symbol | undefined, namespaceExport: boolean): Resolution =>
  target === undefined ? NO_RESOLUTION : { kind: 'module', moduleSymbol: target, namespaceExport }

const createResolver = (opened: OpenedProgram, loaded: LoadedSources, indexes: ReadonlyMap<string, FileIndex>): Promise<Omit<ExtractionIndex, 'indexes'>> => {
  const boundaryByNode = new Map<Node, SpecifierInfo>()
  const starExports: Array<StarExportInfo> = []
  loaded.files.forEach((sourceFile) => {
    const syntax = importSyntaxOf(sourceFile)
    syntax.specifiersByNode.forEach((info, node) => boundaryByNode.set(node, info))
    syntax.starExports.forEach((star) => starExports.push(star))
  })
  const moduleCache = new Map<Node, Promise<string | undefined>>()
  const aliasCache = new Map<number, Promise<Symbol | undefined>>()
  const resolutionCache = new Map<number, Promise<Resolution>>()
  const namespacePromptCache = new Map<string, Promise<ReadonlyArray<NamespaceExportFact>>>()
  const namespaceExports = new Map<string, ReadonlyArray<NamespaceExportFact>>()
  const namespaceNames = new Map<string, string>()
  const namespaceKinds = new Map<string, 'local' | 'import'>()
  const descriptors: DescriptorTable = makeDescriptorTable()
  const localPaths = new Set(loaded.files.map((sourceFile) => sourceFile.fileName))
  const checker = opened.checker
  const program = opened.program

  const resolveModulePathPromise = (specifier: StringLiteralLikeNode, sourceFile: SourceFile): Promise<string | undefined> => {
    const cached = moduleCache.get(specifier)
    if (cached !== undefined) return cached
    const promise = program.getResolvedModuleFromModuleSpecifier(specifier, sourceFile.fileName).then(resolvedFileNameOf)
    moduleCache.set(specifier, promise)
    return promise
  }
  const resolveModulePath = (specifier: Node, sourceFile: SourceFile): Promise<string | undefined> =>
    isStringLiteralLikeNode(specifier) ? resolveModulePathPromise(specifier, sourceFile) : Promise.resolve(undefined)
  const isExternalSpecifier = (specifier: Node, sourceFile: SourceFile): Promise<boolean> =>
    resolveModulePath(specifier, sourceFile).then((path) => !isLocalPath(path, localPaths))
  const immediateAlias = (symbol: Symbol): Promise<Symbol | undefined> => {
    const cached = aliasCache.get(symbol.id)
    if (cached !== undefined) return cached
    const promise = checker.getImmediateAliasedSymbol(symbol)
    aliasCache.set(symbol.id, promise)
    return promise
  }

  const boundaryInfoOf = (handle: NodeHandle<Declaration>): Promise<SpecifierInfo | undefined> =>
    handle.resolve(opened.project).then((node) => (node === undefined ? undefined : boundaryByNode.get(node)))
  const nextBoundary = (handles: ReadonlyArray<NodeHandle<Declaration>>, index: number, info: SpecifierInfo | undefined): Promise<SpecifierInfo | undefined> =>
    info === undefined ? boundaryForHandlesFrom(handles, index + 1) : Promise.resolve(info)
  const boundaryForHandlesFrom = (handles: ReadonlyArray<NodeHandle<Declaration>>, index: number): Promise<SpecifierInfo | undefined> => {
    const handle = handles[index]
    if (handle === undefined) return Promise.resolve(undefined)
    return boundaryInfoOf(handle).then((info) => nextBoundary(handles, index, info))
  }
  const boundaryForHandles = (handles: ReadonlyArray<NodeHandle<Declaration>>): Promise<SpecifierInfo | undefined> =>
    boundaryForHandlesFrom(handles, 0)

  const localBoundaryDecision = (symbol: Symbol, boundary: SpecifierInfo): Promise<AliasDecision> =>
    isNamespaceBoundary(boundary)
      ? immediateAlias(symbol).then((target) => ({ done: true, resolution: moduleResolutionOf(target, boundary.namespaceExport) }))
      : Promise.resolve({ done: false })
  const externalNamespaceDecision = (symbol: Symbol, boundary: SpecifierInfo): Promise<AliasDecision> =>
    immediateAlias(symbol).then((target) => (target === undefined
      ? { done: false }
      : { done: true, resolution: { kind: 'module', moduleSymbol: target, modulePath: boundary.modulePath, namespaceExport: true } }))
  const externalBoundaryDecision = (symbol: Symbol, boundary: SpecifierInfo): Promise<AliasDecision> =>
    isExternalNamespaceExport(boundary)
      ? externalNamespaceDecision(symbol, boundary)
      : Promise.resolve(importDecision(descriptors.ensure(descriptorOptionsOf(boundary)).key))
  const boundaryDecision = (symbol: Symbol, boundary: SpecifierInfo): Promise<AliasDecision> =>
    isExternalSpecifier(boundary.moduleSpecifier, boundary.sourceFile).then((external) =>
      external ? externalBoundaryDecision(symbol, boundary) : localBoundaryDecision(symbol, boundary))

  const localHandlesOf = (symbol: Symbol): ReadonlyArray<NodeHandle<Declaration>> =>
    symbol.declarations.filter((handle) => hasLocalDeclaration(handle, localPaths))
  const nonAliasDecision = (symbol: Symbol, localHandles: ReadonlyArray<NodeHandle<Declaration>>): Promise<AliasDecision> =>
    localHandles.find(isFileModuleHandle) === undefined
      ? Promise.resolve(localDecision(symbol))
      : Promise.resolve({ done: true, resolution: { kind: 'module', moduleSymbol: symbol, namespaceExport: false } })
  const addedBoundaryDecision = (symbol: Symbol, localHandles: ReadonlyArray<NodeHandle<Declaration>>): Promise<AliasDecision> =>
    boundaryForHandles(localHandles).then((boundary) =>
      boundary === undefined ? { done: false } : boundaryDecision(symbol, boundary))
  const aliasedOrLocalDecision = (
    symbol: Symbol, alias: boolean, localHandles: ReadonlyArray<NodeHandle<Declaration>>,
  ): Promise<AliasDecision> => (alias ? addedBoundaryDecision(symbol, localHandles) : nonAliasDecision(symbol, localHandles))
  const hasNoLocalHandlesOrAlias = (alias: boolean, handles: ReadonlyArray<NodeHandle<Declaration>>): boolean =>
    !alias && handles.length === 0
  const directDecision = (symbol: Symbol): Promise<AliasDecision> => {
    const localHandles = localHandlesOf(symbol)
    const alias = isAliasSymbol(symbol)
    if (hasNoLocalHandlesOrAlias(alias, localHandles)) return Promise.resolve(noneDecision)
    return aliasedOrLocalDecision(symbol, alias, localHandles)
  }

  const cachedNext = (state: SearchState, next: Symbol): Promise<Resolution> => {
    const cached = resolutionCache.get(next.id)
    if (cached !== undefined) return cached
    return nextResolution(state, next)
  }
  const followNext = (state: SearchState, next: Symbol): Promise<Resolution> =>
    state.seen.has(next.id) ? Promise.resolve(NO_RESOLUTION) : cachedNext(state, next)
  const decisionResolution = (state: SearchState, decision: AliasDecision, current: Symbol): Promise<Resolution> =>
    decision.done
      ? Promise.resolve(decision.resolution)
      : immediateAlias(current).then((next) => (next === undefined ? Promise.resolve(NO_RESOLUTION) : followNext(state, next)))
  const nextResolution = (state: SearchState, current: Symbol): Promise<Resolution> => {
    state.seen.add(current.id)
    state.chain.push(current)
    return directDecision(current).then((decision) => decisionResolution(state, decision, current))
  }
  const resolveSymbolSlow = (start: Symbol): Promise<Resolution> => {
    const state: SearchState = { chain: [], seen: new Set<number>() }
    return nextResolution(state, start).then((result) => {
      state.chain.forEach((symbol) => resolutionCache.set(symbol.id, Promise.resolve(result)))
      return result
    })
  }
  const resolveSymbol = (symbol: Symbol): Promise<Resolution> => {
    const cached = resolutionCache.get(symbol.id)
    if (cached !== undefined) return cached
    const promise = resolveSymbolSlow(symbol)
    resolutionCache.set(symbol.id, promise)
    return promise
  }

  const externalNamespaceMember = (member: Symbol, modulePath: string): NamespaceExportFact => {
    const descriptor = descriptors.ensure({
      modulePath, importKind: 'named', exportName: member.name, localName: member.name, isTypeOnly: false,
    })
    return { exportName: member.name, entityId: descriptor.key }
  }
  const localNamespaceMember = (member: Symbol): Promise<NamespaceExportFact | undefined> =>
    resolveSymbol(member)
      .then((resolution) => toEntityId(resolution, member.name))
      .then((entityId) => (entityId === undefined ? undefined : { exportName: member.name, entityId }))
  const namespaceMember = (member: Symbol, modulePath: string | undefined): Promise<NamespaceExportFact | undefined> =>
    modulePath === undefined ? localNamespaceMember(member) : Promise.resolve(externalNamespaceMember(member, modulePath))
  const namespaceExportsOfResolution = (resolution: ModuleResolution): Promise<ReadonlyArray<NamespaceExportFact>> =>
    checker.getExportsOfModule(resolution.moduleSymbol)
      .then((members) => Promise.all(members.map((member) => namespaceMember(member, resolution.modulePath))))
      .then((entries) => entries.filter(isDefined))

  const setNamespaceNameIfAbsent = (id: string, hint: string): void => {
    if (!namespaceNames.has(id)) namespaceNames.set(id, hint)
  }
  const registerNamespaceName = (resolution: ModuleResolution, id: string, hint: string): void => {
    if (resolution.descriptorKey !== undefined) return
    setNamespaceNameIfAbsent(id, hint)
  }
  const namespaceKindOf = (resolution: ModuleResolution): 'local' | 'import' => (resolution.namespaceExport ? 'local' : 'import')
  const registerNamespaceKind = (resolution: ModuleResolution, id: string): void => {
    if (namespaceKinds.has(id)) return
    namespaceKinds.set(id, namespaceKindOf(resolution))
  }
  const startNamespaceExports = (resolution: ModuleResolution, id: string): Promise<ReadonlyArray<NamespaceExportFact>> => {
    const promise = namespaceExportsOfResolution(resolution).then((entries) => {
      namespaceExports.set(id, entries)
      return entries
    })
    namespacePromptCache.set(id, promise)
    return promise
  }
  const shouldRegisterNamespace = (resolution: ModuleResolution): boolean =>
    resolution.descriptorKey === undefined || resolution.namespaceExport
  const startOrCachedNamespaceExports = (resolution: ModuleResolution, id: string): Promise<void> => {
    const cached = namespacePromptCache.get(id)
    if (cached !== undefined) return cached.then(() => undefined)
    return startNamespaceExports(resolution, id).then(() => undefined)
  }
  const registerNamespaceExports = (resolution: ModuleResolution, id: string): Promise<void> =>
    shouldRegisterNamespace(resolution) ? startOrCachedNamespaceExports(resolution, id) : Promise.resolve()
  const moduleEntityId = (resolution: ModuleResolution, hint: string): Promise<string> => {
    const id = resolution.descriptorKey ?? `namespace:${resolution.moduleSymbol.id}`
    registerNamespaceName(resolution, id, hint)
    registerNamespaceKind(resolution, id)
    return registerNamespaceExports(resolution, id).then(() => id)
  }
  const importOrModuleEntityId = (
    resolution: Extract<Resolution, { readonly kind: 'import' | 'module' }>, hint: string,
  ): Promise<string | undefined> => (resolution.kind === 'import' ? Promise.resolve(resolution.descriptorKey) : moduleEntityId(resolution, hint))
  const presentEntityId = (resolution: Exclude<Resolution, { readonly kind: 'none' }>, hint: string): Promise<string | undefined> =>
    resolution.kind === 'local' ? Promise.resolve(`local:${resolution.symbolId}`) : importOrModuleEntityId(resolution, hint)
  const toEntityId = (resolution: Resolution, hint: string): Promise<string | undefined> =>
    resolution.kind === 'none' ? Promise.resolve(undefined) : presentEntityId(resolution, hint)
  const exportEntryOfSymbol = (symbol: Symbol): Promise<EntryExportFact | undefined> =>
    resolveSymbol(symbol)
      .then((resolution) => toEntityId(resolution, symbol.name))
      .then((entityId) => (entityId === undefined ? undefined : { exportName: symbol.name, entityId }))
  const entryExportsOf = (): Promise<ReadonlyArray<EntryExportFact>> =>
    checker.getSymbolAtLocation(opened.entrySourceFile).then((moduleSymbol) =>
      moduleSymbol === undefined
        ? Promise.resolve([])
        : checker.getExportsOfModule(moduleSymbol)
            .then((symbols) => Promise.all(symbols.map(exportEntryOfSymbol)))
            .then((entries) => entries.filter(isDefined)))

  const starExportPathsFrom = (external: ReadonlyArray<boolean>): ReadonlyArray<string> => {
    const paths = new Set<string>()
    starExports.forEach((star, index) => {
      if (external[index] === true) paths.add(star.modulePath)
    })
    return [...paths].sort()
  }
  const starExportPathsOf = (): Promise<ReadonlyArray<string>> =>
    Promise.all(starExports.map((star) => isExternalSpecifier(star.moduleSpecifier, star.sourceFile))).then(starExportPathsFrom)
  const importTypeSources = (): ReadonlyArray<ImportTypeSource> => {
    const uses: Array<ImportTypeSource> = []
    loaded.files.forEach((sourceFile) => importTypeUsesOf(sourceFile).forEach((use) => uses.push({ use, sourceFile })))
    return uses
  }
  const importTypeTargetsFrom = (
    sources: ReadonlyArray<ImportTypeSource>, external: ReadonlyArray<boolean>,
  ): Map<Node, { readonly targetId: string; readonly nestedQualifier: string }> => {
    const targets = new Map<Node, { readonly targetId: string; readonly nestedQualifier: string }>()
    sources.forEach((source, index) => {
      if (external[index] !== true) return
      const descriptor = descriptors.ensure({
        modulePath: source.use.modulePath, importKind: 'importType', exportName: source.use.exportName,
        localName: source.use.exportName, isTypeOnly: false,
      })
      targets.set(source.use.node, { targetId: descriptor.key, nestedQualifier: source.use.nestedQualifier })
    })
    return targets
  }
  const importTypeTargetsOf = (): Promise<Map<Node, { readonly targetId: string; readonly nestedQualifier: string }>> => {
    const sources = importTypeSources()
    return Promise.all(sources.map((source) => isExternalSpecifier(source.use.moduleSpecifier, source.sourceFile)))
      .then((external) => importTypeTargetsFrom(sources, external))
  }

  const allSymbolsById = (): ReadonlyMap<number, Symbol> => {
    const symbols = new Map<number, Symbol>()
    indexes.forEach((index) => index.symbolById.forEach((symbol, id) => {
      if (!symbols.has(id)) symbols.set(id, symbol)
    }))
    return symbols
  }
  const entityIdForSymbol = (symbol: Symbol, entityIds: Map<number, string>): Promise<void> =>
    resolveSymbol(symbol).then((resolution) => toEntityId(resolution, symbol.name)).then((entityId) => {
      if (entityId !== undefined) entityIds.set(symbol.id, entityId)
    })
  const entityIdsOfSymbols = (allSymbols: ReadonlyMap<number, Symbol>, symbolIds: ReadonlySet<number>): Promise<ReadonlyMap<number, string>> => {
    const entityIds = new Map<number, string>()
    return Promise.all([...symbolIds].map((symbolId) => {
      const symbol = allSymbols.get(symbolId)
      return symbol === undefined ? Promise.resolve() : entityIdForSymbol(symbol, entityIds)
    })).then(() => entityIds)
  }
  const identifierTargetsFrom = (entityIds: ReadonlyMap<number, string>): Map<Node, string> => {
    const targets = new Map<Node, string>()
    indexes.forEach((index) => {
      index.symbolIdByNode.forEach((symbolId, node) => {
        const entityId = entityIds.get(symbolId)
        if (entityId !== undefined) targets.set(node, entityId)
      })
      index.declarations.forEach((record) => targets.set(record.nameNode, `local:${record.symbolId}`))
    })
    return targets
  }
  const identifierTargetsOf = (): Promise<Map<Node, string>> => {
    const symbolIds = new Set<number>()
    indexes.forEach((index) => index.symbolIdByNode.forEach((symbolId) => symbolIds.add(symbolId)))
    return entityIdsOfSymbols(allSymbolsById(), symbolIds).then(identifierTargetsFrom)
  }

  return entryExportsOf().then((entryExports) =>
    starExportPathsOf().then((externalStarPaths) =>
      importTypeTargetsOf().then((importTypeTargets) =>
        identifierTargetsOf().then((identifierTargets) => ({
          descriptors, identifierTargets, importTypeTargets, entryExports, externalStarPaths,
          namespaceExports, namespaceNames, namespaceKinds,
        })))))
}

export const buildExtractionIndex = (input: {
  readonly opened: OpenedProgram; readonly loaded: LoadedSources; readonly indexes: ReadonlyMap<string, FileIndex>
}): Promise<ExtractionIndex> =>
  createResolver(input.opened, input.loaded, input.indexes).then((resolver) => ({ indexes: input.indexes, ...resolver }))
