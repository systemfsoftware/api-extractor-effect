import type { Symbol } from 'typescript/async'
import type { Node, SourceFile } from 'typescript/ast'
import type { CompilerMethods } from './compiler.service.js'
import type { ImportDescriptorTable } from './descriptors.js'
import type { FileIndex } from './file-index.js'
import type { EntryExportFact, StarExportPath } from './model.js'
import type { SpecifierInfo } from './syntax-imports.js'

export type NamespaceExportFact = {
  readonly exportName: string
  readonly entityId: string
}
export type ModuleResolution = {
  readonly kind: 'module'
  readonly moduleSymbol: Symbol
  readonly modulePath?: string
  readonly namespaceExport: boolean
}
export type Resolution =
  | { readonly kind: 'local'; readonly symbolId: number }
  | { readonly kind: 'import'; readonly descriptorKey: string }
  | ModuleResolution
  | { readonly kind: 'none' }
export type ResolverState = {
  readonly compiler: CompilerMethods
  readonly descriptors: ImportDescriptorTable
  readonly localPaths: ReadonlySet<string>
  readonly boundaryByNode: ReadonlyMap<Node, SpecifierInfo>
  readonly entrySourceFile: SourceFile
  readonly resolutionMemo: Map<number, Resolution>
  readonly namespaceExports: Map<string, ReadonlyArray<NamespaceExportFact>>
  readonly namespaceNames: Map<string, string>
  readonly namespaceKinds: Map<string, 'local' | 'import'>
}
export type ExtractionIndex = {
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly descriptors: ImportDescriptorTable
  readonly identifierTargets: ReadonlyMap<Node, string>
  readonly importTypeTargets: ReadonlyMap<Node, { readonly targetId: string; readonly nestedQualifier: string }>
  readonly entryExports: ReadonlyArray<EntryExportFact>
  readonly externalStarPaths: ReadonlyArray<StarExportPath>
  readonly namespaceExports: ReadonlyMap<string, ReadonlyArray<NamespaceExportFact>>
  readonly namespaceNames: ReadonlyMap<string, string>
  readonly namespaceKinds: ReadonlyMap<string, 'local' | 'import'>
}
