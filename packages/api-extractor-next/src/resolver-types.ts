import type { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { Node } from 'typescript/ast'
import type { CompilerMethods } from './compiler.service.js'
import type { ImportDescriptorTable } from './descriptors.js'
import type { CompilerFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact, EntryPointFacts, StarExportPath } from './model.js'
import type { SpecifierInfo } from './syntax-imports.js'

export type NamespaceExportFact = {
  readonly exportName: string
  readonly entityId: string
}
export type ModuleResolution = {
  readonly kind: 'module'
  readonly moduleSymbol: Symbol
  readonly modulePath?: string
  readonly exportPath?: string
  readonly namespaceExport: boolean
}
export type UnresolvedResolution = {
  readonly kind: 'unresolved'
  readonly reason: 'missing-module' | 'alias-cycle' | 'no-declaration'
  readonly modulePath?: string
}
export type Resolution =
  | { readonly kind: 'local'; readonly symbolId: number }
  | { readonly kind: 'import'; readonly descriptorKey: string }
  | ModuleResolution
  | UnresolvedResolution
export type ExternalStarTarget = {
  readonly modulePath: string
  readonly typeOnly: boolean
  readonly exportSymbolIds: ReadonlySet<number>
  readonly sourceFile: string
}
export type EntryPointIndex = EntryPointFacts & { readonly label: string }
export type ExportResolution =
  | { readonly kind: 'entity'; readonly entityId: string }
  | { readonly kind: 'externalStar'; readonly modulePath: string }
export type ExportResolver = (symbol: Symbol) => Effect.Effect<ExportResolution, CompilerFailure>
export type IdentifierEntityIdResolver = (symbol: Symbol) => Effect.Effect<string | undefined, CompilerFailure>
export type IdentifierTarget = {
  readonly entityId: string
  readonly originalName: string
  readonly suffix?: string
}
export type ResolverState = {
  readonly compiler: CompilerMethods
  readonly descriptors: ImportDescriptorTable
  readonly localPaths: ReadonlySet<string>
  readonly boundaryByNode: ReadonlyMap<Node, SpecifierInfo>
  readonly entryPoint: string
  readonly externalStars: ReadonlyArray<ExternalStarTarget>
  readonly resolutionMemo: Map<number, Resolution>
  readonly namespaceExports: Map<string, ReadonlyArray<NamespaceExportFact>>
  readonly namespaceNames: Map<string, string>
  readonly namespaceModulePaths: Map<string, string>
}
export type ExtractionIndex = {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly descriptors: ImportDescriptorTable
  readonly identifierTargets: ReadonlyMap<Node, IdentifierTarget>
  readonly importTypeTargets: ReadonlyMap<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly entryExports: ReadonlyArray<EntryExportFact>
  readonly entries: ReadonlyArray<EntryPointIndex>
  readonly externalStarPaths: ReadonlyArray<StarExportPath>
  readonly namespaceExports: ReadonlyMap<string, ReadonlyArray<NamespaceExportFact>>
  readonly namespaceNames: ReadonlyMap<string, string>
  readonly namespaceModulePaths: ReadonlyMap<string, string>
}
