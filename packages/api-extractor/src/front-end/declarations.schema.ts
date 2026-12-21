import { Schema } from 'effect'

export type SourceEntryPoint = {
  readonly exportPath: string
  readonly sourceFile: string
}

export type PackageSource = {
  readonly name: string
  readonly version: string
  readonly packageRoot: string
  readonly workspaceRoot: string
  readonly tsconfigPath: string
  readonly entryPoints: ReadonlyArray<SourceEntryPoint>
  readonly compilerOverride?: CompilerOverride
  readonly skipLibCheck?: boolean
}

export type CompilerOverride = {
  readonly tsconfig: Schema.JsonObject
  readonly configDirectory: string
  readonly rootFiles: ReadonlyArray<string>
}

export type DeclarationFile = {
  readonly path: string
  readonly text: string
}

const positiveInt: Schema.Codec<number> = Schema.Int.check(Schema.isGreaterThan(0))

export const Reported: Schema.TaggedStruct<'Reported', {
  readonly file: Schema.optionalKey<Schema.String>
  readonly code: typeof positiveInt
  readonly message: Schema.String
  readonly line: Schema.optionalKey<typeof positiveInt>
  readonly column: Schema.optionalKey<typeof positiveInt>
}> = Schema.TaggedStruct('Reported', {
  file: Schema.optionalKey(Schema.String),
  code: positiveInt,
  message: Schema.String,
  line: Schema.optionalKey(positiveInt),
  column: Schema.optionalKey(positiveInt),
})

export type Reported = typeof Reported.Type

export const Note: Schema.TaggedStruct<'Note', {
  readonly file: Schema.optionalKey<Schema.String>
  readonly message: Schema.String
}> = Schema.TaggedStruct('Note', {
  file: Schema.optionalKey(Schema.String),
  message: Schema.String,
})

export type Note = typeof Note.Type

export type Diagnostic = Reported | Note

export const Diagnostic: Schema.Codec<Diagnostic> = Schema.Union([Reported, Note])

export type Declarations = {
  readonly producer: string
  readonly package: { readonly name: string; readonly version: string }
  readonly entryPoints: ReadonlyArray<{ readonly exportPath: string; readonly declarationFile: string }>
  readonly files: ReadonlyArray<DeclarationFile>
  readonly diagnostics?: ReadonlyArray<Diagnostic>
}

export const Declarations: Schema.Codec<Declarations> = Schema.Struct({
  producer: Schema.String,
  package: Schema.Struct({ name: Schema.String, version: Schema.String }),
  entryPoints: Schema.Array(Schema.Struct({ exportPath: Schema.String, declarationFile: Schema.String })),
  files: Schema.Array(Schema.Struct({ path: Schema.String, text: Schema.String })),
  diagnostics: Schema.Array(Diagnostic).pipe(Schema.optionalKey),
})
