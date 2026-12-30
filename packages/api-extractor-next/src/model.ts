export type ReleaseTag = 'none' | 'internal' | 'alpha' | 'beta' | 'public'
export type ReportVariant = 'complete' | 'alpha' | 'beta' | 'public'
export type DeclarationKind =
  | 'callSignature' | 'class' | 'constructSignature' | 'constructor' | 'enum' | 'enumMember' | 'entryPoint'
  | 'function' | 'getter' | 'indexSignature' | 'interface' | 'method' | 'namespace' | 'property' | 'setter'
  | 'typeAlias' | 'variable'

export type DocInfo = {
  readonly releaseTag: ReleaseTag
  readonly effectiveReleaseTag: ReleaseTag
  readonly releaseTagSameAsParent: boolean
  readonly documented: boolean
  readonly deprecated: boolean
  readonly sealed: boolean
  readonly virtual: boolean
  readonly override: boolean
  readonly eventProperty: boolean
  readonly customTags: ReadonlyArray<string>
}

export type ImportInfo = {
  readonly modulePath: string
  readonly importKind: 'default' | 'named' | 'star' | 'equals' | 'importType'
  readonly exportName: string
  readonly isTypeOnlyEverywhere: boolean
}

export type TextPiece = { readonly kind: 'text'; readonly text: string }
export type RefPiece = { readonly kind: 'ref'; readonly entityId: string; readonly originalName: string }
export type ImportTypePiece = {
  readonly kind: 'importType'
  readonly entityId: string
  readonly nestedQualifier: string
  readonly typeArguments: ReadonlyArray<ReadonlyArray<Piece>>
}
export type BracePiece = { readonly kind: 'brace'; readonly text: '{' | '}' }
export type ChildPiece = {
  readonly kind: 'child'
  readonly declaration: Declaration
  readonly separator: string
  readonly sortable: boolean
  readonly synopsis: boolean
}
export type Piece = TextPiece | RefPiece | ImportTypePiece | BracePiece | ChildPiece

export type Declaration = {
  readonly id: string
  readonly kind: DeclarationKind
  readonly localName: string
  readonly private: boolean
  readonly doc: DocInfo
  readonly warnings: ReadonlyArray<string>
  readonly content: ReadonlyArray<Piece>
}

export type Entity = {
  readonly id: string
  readonly kind: 'local' | 'import'
  readonly localName: string
  readonly importInfo?: ImportInfo
  readonly declarations: ReadonlyArray<Declaration>
  readonly exportNames: ReadonlyArray<string>
  readonly typeOnlyExportNames: ReadonlyArray<string>
  readonly references: ReadonlyArray<string>
  readonly nameForEmit: string
  readonly sortKey: string
  readonly canonicalReference: string
  readonly consumable: boolean
  readonly shouldInlineExport: boolean
  readonly maxEffectiveReleaseTag: ReleaseTag
  readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly entityId: string }>
}

export type StarExportPath = { readonly path: string; readonly typeOnly: boolean }

export type ApiModel = {
  readonly packageName: string
  readonly entryPoint: string
  readonly entities: ReadonlyArray<Entity>
  readonly starExportedExternalModulePaths: ReadonlyArray<StarExportPath>
  readonly typeReferenceDirectives: ReadonlyArray<string>
  readonly libReferenceDirectives: ReadonlyArray<string>
  readonly hasPackageDocumentation: boolean
}

export type RawTextPiece = { readonly kind: 'text'; readonly text: string }
export type RawRefPiece = { readonly kind: 'ref'; readonly targetId: string; readonly originalName: string }
export type RawImportTypePiece = {
  readonly kind: 'importType'
  readonly targetId: string
  readonly nestedQualifier: string
  readonly typeArguments: ReadonlyArray<ReadonlyArray<RawPiece>>
}
export type RawBracePiece = { readonly kind: 'brace'; readonly text: '{' | '}' }
export type RawChildPiece = {
  kind: 'child'
  declaration: RawDeclaration
  separator: string
  readonly sortable: boolean
  readonly synopsis: boolean
}
export type RawPiece = RawTextPiece | RawRefPiece | RawImportTypePiece | RawBracePiece | RawChildPiece

export type RawDeclaration = {
  readonly id: string
  readonly kind: DeclarationKind
  readonly localName: string
  readonly private: boolean
  readonly comment?: string
  readonly content: ReadonlyArray<RawPiece>
}

export type RawEntityFact = {
  readonly id: string
  readonly kind: 'local' | 'import'
  readonly localName: string
  readonly importInfo?: ImportInfo
  readonly declarations: ReadonlyArray<RawDeclaration>
  readonly exportNames: ReadonlyArray<string>
  readonly typeOnlyExportNames?: ReadonlyArray<string>
  readonly references: ReadonlyArray<string>
  readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly targetId: string }>
  readonly consumed?: true
}

export type EntryExportFact = { readonly exportName: string; readonly entityId: string; readonly typeOnly?: true }

export type ExtractionFacts = {
  readonly packageName: string
  readonly entryPoint: string
  readonly entities: ReadonlyArray<RawEntityFact>
  readonly entryExports: ReadonlyArray<EntryExportFact>
  readonly starExportedExternalModulePaths: ReadonlyArray<StarExportPath>
  readonly typeReferenceDirectives: ReadonlyArray<string>
  readonly libReferenceDirectives: ReadonlyArray<string>
  readonly hasPackageDocumentation: boolean
  readonly globalNames: ReadonlyArray<string>
}
