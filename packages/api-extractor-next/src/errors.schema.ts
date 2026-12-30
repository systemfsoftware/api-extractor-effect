import { type Cause, Schema } from 'effect'

const ExtractFailureBase: Schema.Class<
  ExtractFailure,
  Schema.TaggedStruct<'ExtractFailure', { readonly step: Schema.String; readonly cause: Schema.Unknown }>,
  Cause.YieldableError
> = Schema.TaggedError<ExtractFailure>()('ExtractFailure', { step: Schema.String, cause: Schema.Unknown })

export class ExtractFailure extends ExtractFailureBase {
  override get message(): string {
    return `API extraction failed while ${this.step}; the carried cause names the failure`
  }
}

const EntryPointNotFoundBase: Schema.Class<
  EntryPointNotFound,
  Schema.TaggedStruct<'EntryPointNotFound', { readonly entryPoint: Schema.String }>,
  Cause.YieldableError
> = Schema.TaggedError<EntryPointNotFound>()('EntryPointNotFound', { entryPoint: Schema.String })

export class EntryPointNotFound extends EntryPointNotFoundBase {
  override get message(): string {
    return `Entry point "${this.entryPoint}" was not found in the TypeScript program`
  }
}

const PackageExportsMismatchBase: Schema.Class<
  PackageExportsMismatch,
  Schema.TaggedStruct<
    'PackageExportsMismatch',
    { readonly detail: Schema.String; readonly change: Schema.String }
  >,
  Cause.YieldableError
> = Schema.TaggedError<PackageExportsMismatch>()('PackageExportsMismatch', {
  detail: Schema.String,
  change: Schema.String,
})

export class PackageExportsMismatch extends PackageExportsMismatchBase {
  override get message(): string {
    return `package.json "exports" does not match the extracted entries: ${this.detail}. ${this.change}`
  }
}

const EntryPointNotModuleBase: Schema.Class<
  EntryPointNotModule,
  Schema.TaggedStruct<'EntryPointNotModule', { readonly entryPoint: Schema.String }>,
  Cause.YieldableError
> = Schema.TaggedError<EntryPointNotModule>()('EntryPointNotModule', { entryPoint: Schema.String })

export class EntryPointNotModule extends EntryPointNotModuleBase {
  override get message(): string {
    return `Entry point "${this.entryPoint}" is not a module. Add an export to the entry point or point entryPoint at a module file.`
  }
}

const UnresolvedExportBase: Schema.Class<
  UnresolvedExport,
  Schema.TaggedStruct<
    'UnresolvedExport',
    { readonly entryPoint: Schema.String; readonly exportName: Schema.String; readonly modulePath: Schema.String }
  >,
  Cause.YieldableError
> = Schema.TaggedError<UnresolvedExport>()('UnresolvedExport', {
  entryPoint: Schema.String,
  exportName: Schema.String,
  modulePath: Schema.String,
})

export class UnresolvedExport extends UnresolvedExportBase {
  override get message(): string {
    return `Entry point "${this.entryPoint}" exports "${this.exportName}" from "${this.modulePath}", but the target could not be resolved. Fix the module path or export a declared symbol.`
  }
}

const MissingExportItemSchema = Schema.Struct({
  entryPoint: Schema.String,
  typeName: Schema.String,
  declaration: Schema.String,
  emittedName: Schema.String,
  localName: Schema.String,
  sourceFile: Schema.String,
  declarationFile: Schema.String,
  modulePath: Schema.optionalKey(Schema.String),
})
export type MissingExportItem = typeof MissingExportItemSchema.Type
export type MissingExportFixInput = {
  readonly typeName: string
  readonly modulePath?: string | undefined
}
export const missingExportFixOf = (item: MissingExportFixInput): string =>
  item.modulePath === undefined
    ? `Export "${item.typeName}" from the entry point.`
    : `Add \`export * as ${item.typeName} from '${item.modulePath}'\` to the entry point.`

const MissingExportBase: Schema.Class<
  MissingExport,
  Schema.TaggedStruct<
    'MissingExport',
    {
      readonly entryPoint: Schema.String
      readonly typeName: Schema.String
      readonly declaration: Schema.String
      readonly modulePath: Schema.optionalKey<Schema.String>
      readonly missing: Schema.$Array<typeof MissingExportItemSchema>
    }
  >,
  Cause.YieldableError
> = Schema.TaggedError<MissingExport>()('MissingExport', {
  entryPoint: Schema.String,
  typeName: Schema.String,
  declaration: Schema.String,
  modulePath: Schema.optionalKey(Schema.String),
  missing: Schema.Array(MissingExportItemSchema),
})

export class MissingExport extends MissingExportBase {
  override get message(): string {
    return `The public API reaches type "${this.typeName}" through declaration "${this.declaration}" in entry point "${this.entryPoint}", but the entry point does not export it. ${missingExportFixOf(this)}`
  }
}

const UnwritableDeclarationBase: Schema.Class<
  UnwritableDeclaration,
  Schema.TaggedStruct<
    'UnwritableDeclaration',
    {
      readonly entryPoint: Schema.String
      readonly declaration: Schema.String
      readonly reason: Schema.String
    }
  >,
  Cause.YieldableError
> = Schema.TaggedError<UnwritableDeclaration>()('UnwritableDeclaration', {
  entryPoint: Schema.String,
  declaration: Schema.String,
  reason: Schema.String,
})

export class UnwritableDeclaration extends UnwritableDeclarationBase {
  override get message(): string {
    return `The declaration "${this.declaration}" in entry point "${this.entryPoint}" cannot be written without changing its meaning: ${this.reason}.`
  }
}

const LocalModuleAugmentationBase: Schema.Class<
  LocalModuleAugmentation,
  Schema.TaggedStruct<
    'LocalModuleAugmentation',
    {
      readonly file: Schema.String
      readonly block: Schema.String
      readonly change: Schema.String
    }
  >,
  Cause.YieldableError
> = Schema.TaggedError<LocalModuleAugmentation>()('LocalModuleAugmentation', {
  file: Schema.String,
  block: Schema.String,
  change: Schema.String,
})

export class LocalModuleAugmentation extends LocalModuleAugmentationBase {
  override get message(): string {
    return `The block "${this.block}" in "${this.file}" uses a relative module specifier, and no relative module file ships beside the rollup. ${this.change}`
  }
}

const ScriptGlobalDeclarationBase: Schema.Class<
  ScriptGlobalDeclaration,
  Schema.TaggedStruct<
    'ScriptGlobalDeclaration',
    {
      readonly file: Schema.String
      readonly block: Schema.String
      readonly change: Schema.String
    }
  >,
  Cause.YieldableError
> = Schema.TaggedError<ScriptGlobalDeclaration>()('ScriptGlobalDeclaration', {
  file: Schema.String,
  block: Schema.String,
  change: Schema.String,
})

export class ScriptGlobalDeclaration extends ScriptGlobalDeclarationBase {
  override get message(): string {
    return `The declaration "${this.block}" in "${this.file}" is a global declaration in a script file, and a declaration rollup is a module where it would not be global. ${this.change}`
  }
}

const PackageNameMissingBase: Schema.Class<
  PackageNameMissing,
  Schema.TaggedStruct<'PackageNameMissing', { readonly folder: Schema.String }>,
  Cause.YieldableError
> = Schema.TaggedError<PackageNameMissing>()('PackageNameMissing', { folder: Schema.String })

export class PackageNameMissing extends PackageNameMissingBase {
  override get message(): string {
    return `package.json in "${this.folder}" has no "name". Add a "name" field so the API report can be written to etc/<name>.api.md.`
  }
}

const DeclarationsFolderConflictBase: Schema.Class<
  DeclarationsFolderConflict,
  Schema.TaggedStruct<
    'DeclarationsFolderConflict',
    { readonly declarationsFolder: Schema.String; readonly outputFolder: Schema.String }
  >,
  Cause.YieldableError
> = Schema.TaggedError<DeclarationsFolderConflict>()('DeclarationsFolderConflict', {
  declarationsFolder: Schema.String,
  outputFolder: Schema.String,
})

export class DeclarationsFolderConflict extends DeclarationsFolderConflictBase {
  override get message(): string {
    return `The declarations folder "${this.declarationsFolder}" must be separate from the output folder "${this.outputFolder}": it cannot be the output folder, hold it, or lie inside it. Move the raw declarations outside "${this.outputFolder}".`
  }
}

export type CompilerFailure =
  | ExtractFailure
  | EntryPointNotFound
  | PackageExportsMismatch
  | EntryPointNotModule
  | UnresolvedExport
  | MissingExport
  | UnwritableDeclaration
  | LocalModuleAugmentation
  | ScriptGlobalDeclaration
  | PackageNameMissing
  | DeclarationsFolderConflict
