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
  readonly typeOnlyStyle?: 'phase' | 'inline'
}

export type TextPiece = { readonly kind: 'text'; readonly text: string }
export type RefPiece = {
  readonly kind: 'ref'
  readonly entityId: string
  readonly originalName: string
  readonly heritage?: true
  readonly qualifier?: true
}
export type NamespaceExportPiece = {
  readonly kind: 'namespaceExport'
  readonly entityId: string
  readonly originalName: string
  readonly exportedName: string
}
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
export type Piece = TextPiece | RefPiece | NamespaceExportPiece | ImportTypePiece | BracePiece | ChildPiece

export type Declaration = {
  readonly id: string
  readonly kind: DeclarationKind
  readonly localName: string
  readonly private: boolean
  readonly isConst?: true
  readonly comment?: string
  readonly doc: DocInfo
  readonly warnings: ReadonlyArray<string>
  readonly content: ReadonlyArray<Piece>
}

type EntityBase = {
  readonly id: string
  readonly localName: string
  readonly importInfo?: ImportInfo
  readonly modulePath?: string
  readonly exportNames: ReadonlyArray<string>
  readonly typeOnlyExportNames: ReadonlyArray<string>
  readonly references: ReadonlyArray<string>
  readonly hasConstructSignatures?: true
  readonly nameForEmit: string
  readonly rollupNameForEmit: string
  readonly sortKey: string
  readonly canonicalReference: string
  readonly consumable: boolean
  readonly shouldInlineExport: boolean
  readonly maxEffectiveReleaseTag: ReleaseTag
  readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly entityId: string }>
}
export type LocalEntity = EntityBase & {
  readonly kind: 'local'
  readonly declarations: readonly [Declaration, ...Declaration[]]
}
export type ImportEntity = EntityBase & {
  readonly kind: 'import'
  readonly declarations: ReadonlyArray<Declaration>
}
export type NamespaceEntity = EntityBase & {
  readonly kind: 'namespace'
  readonly declarations: readonly []
  readonly namespaceExports: ReadonlyArray<{ readonly exportName: string; readonly entityId: string }>
}
export type Entity = LocalEntity | ImportEntity | NamespaceEntity

export type StarExportPath = { readonly path: string; readonly typeOnly: boolean }

export type AugmentationKind = 'global' | 'module'

export type Augmentation = {
  readonly id: string
  readonly kind: AugmentationKind
  readonly moduleName?: string
  readonly owners: ReadonlyArray<string>
  readonly sortKey: string
  readonly declaration: Declaration
}

export type RawAugmentation = {
  readonly id: string
  readonly kind: AugmentationKind
  readonly moduleName?: string
  readonly owners: ReadonlyArray<string>
  readonly sortKey: string
  readonly declaration: RawDeclaration
}

export type ApiModel = {
  readonly packageName: string
  readonly entryPoint: string
  readonly entries: ReadonlyArray<EntryPointFacts>
  readonly entities: ReadonlyArray<Entity>
  readonly augmentations: ReadonlyArray<Augmentation>
  readonly starExportedExternalModulePaths: ReadonlyArray<StarExportPath>
  readonly typeReferenceDirectives: ReadonlyArray<string>
  readonly libReferenceDirectives: ReadonlyArray<string>
  readonly hasPackageDocumentation: boolean
  readonly packageDocumentation?: string
}

export type RawTextPiece = { readonly kind: 'text'; readonly text: string; readonly accessDot?: true }
export type RawRefPiece = {
  readonly kind: 'ref'
  readonly entityId: string
  readonly originalName: string
  readonly heritage?: true
  readonly qualifier?: true
  readonly shadowedNames?: ReadonlyArray<string>
}
export type RawNamespaceExportPiece = {
  readonly kind: 'namespaceExport'
  readonly entityId: string
  readonly originalName: string
  readonly exportedName: string
}
export type RawImportTypePiece = {
  readonly kind: 'importType'
  readonly entityId: string
  readonly nestedQualifier: string
  readonly typeArguments: ReadonlyArray<ReadonlyArray<RawPiece>>
  readonly shadowedNames?: ReadonlyArray<string>
}
export type RawBracePiece = { readonly kind: 'brace'; readonly text: '{' | '}' }
export type RawChildPiece = {
  kind: 'child'
  declaration: RawDeclaration
  separator: string
  readonly sortable: boolean
  readonly synopsis: boolean
}
export type RawPiece = RawTextPiece | RawRefPiece | RawNamespaceExportPiece | RawImportTypePiece | RawBracePiece | RawChildPiece

export type RawDeclaration = {
  readonly id: string
  readonly kind: DeclarationKind
  readonly localName: string
  readonly private: boolean
  readonly isConst?: true
  readonly comment?: string
  readonly content: ReadonlyArray<RawPiece>
}

type RawEntityBase = {
  readonly id: string
  readonly localName: string
  readonly importInfo?: ImportInfo
  readonly modulePath?: string
  readonly exportNames: ReadonlyArray<string>
  readonly typeOnlyExportNames?: ReadonlyArray<string>
  readonly references: ReadonlyArray<string>
  readonly hasConstructSignatures?: true
  readonly namespaceExports?: ReadonlyArray<{ readonly exportName: string; readonly targetId: string }>
  readonly consumed?: true
}
export type RawLocalEntityFact = RawEntityBase & {
  readonly kind: 'local'
  readonly declarations: readonly [RawDeclaration, ...RawDeclaration[]]
}
export type RawImportEntityFact = RawEntityBase & {
  readonly kind: 'import'
  readonly declarations: ReadonlyArray<RawDeclaration>
}
export type RawNamespaceEntityFact = RawEntityBase & {
  readonly kind: 'namespace'
  readonly declarations: readonly []
  readonly namespaceExports: ReadonlyArray<{ readonly exportName: string; readonly targetId: string }>
}
export type RawEntityFact = RawLocalEntityFact | RawImportEntityFact | RawNamespaceEntityFact

type AssertTrue<T extends true> = T
export type LocalEntityDeclarationsAreNonEmpty = AssertTrue<
  [] extends RawLocalEntityFact['declarations'] ? false : true
>
export type BuiltLocalEntityDeclarationsAreNonEmpty = AssertTrue<
  [] extends LocalEntity['declarations'] ? false : true
>

export type EntryExportFact = { readonly exportName: string; readonly entityId: string; readonly typeOnly?: true }
export type EntryPointFacts = {
  readonly exportPath: string
  readonly entryPoint: string
  readonly entryExports: ReadonlyArray<EntryExportFact>
  readonly starExportedExternalModulePaths: ReadonlyArray<StarExportPath>
}

export type ExtractionFacts = {
  readonly packageName: string
  readonly entryPoint: string
  readonly entries?: ReadonlyArray<EntryPointFacts>
  readonly entities: ReadonlyArray<RawEntityFact>
  readonly entryExports: ReadonlyArray<EntryExportFact>
  readonly starExportedExternalModulePaths: ReadonlyArray<StarExportPath>
  readonly typeReferenceDirectives: ReadonlyArray<string>
  readonly libReferenceDirectives: ReadonlyArray<string>
  readonly hasPackageDocumentation: boolean
  readonly packageDocumentation?: string
  readonly globalNames: ReadonlyArray<string>
  readonly augmentations?: ReadonlyArray<RawAugmentation>
}
