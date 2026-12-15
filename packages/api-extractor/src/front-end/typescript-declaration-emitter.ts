import { Array as Arr, Effect, FileSystem, HashMap, HashSet, Layer, Option, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { Diagnostic as ApiDiagnostic, RawCompilerOptions } from 'typescript/async'
import typescriptManifest from 'typescript/package.json' with { type: 'json' }
import { closeDeclarations, entryPointDeclarations, missingEntryDeclarations, relativeWithin, sharedDeclarations, sourceCandidatesOf, uniqueSources, type EntryDeclaration, type SharedDeclaration, type UnresolvedImport } from './declaration-graph.js'
import { CompilerEmitter, type CompilerEmitterId, type DeclarationEmitter } from './declaration-emitter.service.js'
import { type DeclarationParser } from './declaration-parser.service.js'
import type { DeclarationFile, Declarations, Diagnostic, PackageSource, SourceEntryPoint, SourceFile } from './declarations.schema.js'
import { CompilerRejected, CompilerUnavailable, UnsupportedDeclaration } from './front-end-error.schema.js'
import { isDeclarationFile, readPackageFile } from './package-file.js'
import { type OpenedProgram, type ProgramHandle, isErrorDiagnostic, openProgram } from './typescript-program.handle.js'
import { ProgramFiles } from './typescript-program-files.service.js'

export const TYPESCRIPT_PRODUCER: string = `typescript@${typescriptManifest.version}`

const KEY_SEPARATOR = '\u0000'

const ENTRY_SEPARATOR = ' and '

const EMIT_OPTIONS = {
  noEmit: false,
  declaration: true,
  emitDeclarationOnly: true,
  declarationMap: false,
  sourceMap: false,
  stripInternal: false,
  isolatedDeclarations: false,
  removeComments: false,
  incremental: false,
  composite: false,
  outDir: undefined,
  declarationDir: undefined,
} satisfies RawCompilerOptions

type Platform = FileSystem.FileSystem | Path.Path

const fileFieldOf = (path: Path.Path, packageRoot: string, fileName: Option.Option<string>): { readonly file?: string } =>
  Option.match(
    Option.flatMap(fileName, (name) => relativeWithin(path, packageRoot, path.resolve(packageRoot, name))),
    { onNone: () => ({}), onSome: (file) => ({ file }) },
  )

const apiDiagnostic = (path: Path.Path, packageRoot: string, diagnostic: ApiDiagnostic): Diagnostic => ({
  _tag: 'Reported',
  ...fileFieldOf(path, packageRoot, Option.fromNullishOr(diagnostic.fileName)),
  code: diagnostic.code,
  message: chainText(diagnostic),
})

const indented = (text: string): string => text.replaceAll('\n', '\n  ')

const chainText = (diagnostic: ApiDiagnostic): string =>
  Arr.match(diagnostic.messageChain ?? [], {
    onEmpty: () => diagnostic.text,
    onNonEmpty: (chain) => `${diagnostic.text}\n  ${chain.map((next) => indented(chainText(next))).join('\n  ')}`,
  })

const diagnosticKey = (diagnostic: ApiDiagnostic): string =>
  [diagnostic.fileName ?? '', diagnostic.pos, diagnostic.code, diagnostic.text].join(KEY_SEPARATOR)

const errorDiagnostics = (diagnostics: ReadonlyArray<ApiDiagnostic>): ReadonlyArray<ApiDiagnostic> =>
  Arr.dedupeWith(Arr.filter(diagnostics, isErrorDiagnostic), (left, right) => diagnosticKey(left) === diagnosticKey(right))

const rejected = (path: Path.Path, source: PackageSource, diagnostics: ReadonlyArray<ApiDiagnostic>): CompilerRejected =>
  new CompilerRejected({ diagnostics: diagnostics.map((diagnostic) => apiDiagnostic(path, source.packageRoot, diagnostic)) })

const emittedTextsOf = (opened: OpenedProgram, source: PackageSource, files: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const emit = yield* opened.declarationEmit(files)
    return HashMap.fromIterable(
      [...emit.outputFiles].map(([name, file]) => [
        Option.getOrElse(relativeWithin(path, source.packageRoot, String(name)), () => String(name)),
        file.text,
      ] as const),
    )
  })

const unsupportedImport = (unresolved: UnresolvedImport): UnsupportedDeclaration =>
  new UnsupportedDeclaration({ file: unresolved.file, construct: `the import \`${unresolved.specifier}\` names no declaration file inside the package` })

const handWrittenOr = (source: PackageSource, realRoot: string, emitted: HashMap.HashMap<string, string>) => (declarationFile: string) =>
  Option.match(HashMap.get(emitted, declarationFile), {
    onNone: () => readPackageFile({ packageRoot: source.packageRoot, realRoot, file: declarationFile }),
    onSome: Effect.succeedSome,
  })

const readSource = (
  source: PackageSource,
  realRoot: string,
  candidates: ReadonlyArray<string>,
): Effect.Effect<Option.Option<SourceFile>, PlatformError, Platform> =>
  Arr.match(candidates, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: ([candidate, ...rest]) =>
      Effect.flatMap(readPackageFile({ packageRoot: source.packageRoot, realRoot, file: candidate }), (text) =>
        Option.match(text, {
          onNone: () => readSource(source, realRoot, rest),
          onSome: (value) => Effect.succeedSome({ path: candidate, text: value }),
        })),
  })

const sourceFileOf = (
  source: PackageSource,
  realRoot: string,
  emitted: HashMap.HashMap<string, string>,
  file: DeclarationFile,
): Effect.Effect<Option.Option<SourceFile>, PlatformError, Platform> =>
  HashMap.has(emitted, file.path)
    ? readSource(source, realRoot, sourceCandidatesOf(file.path))
    : Effect.succeedSome({ path: file.path, text: file.text })

const sourcesOf = (
  source: PackageSource,
  realRoot: string,
  emitted: HashMap.HashMap<string, string>,
  files: ReadonlyArray<DeclarationFile>,
): Effect.Effect<ReadonlyArray<SourceFile>, PlatformError, Platform> =>
  Effect.map(
    Effect.forEach(files, (file) => sourceFileOf(source, realRoot, emitted, file)),
    (sources) => uniqueSources(Arr.getSomes(sources)),
  )

const declarationsOf = (
  source: PackageSource,
  entryPoints: ReadonlyArray<EntryDeclaration>,
  realRoot: string,
  emitted: HashMap.HashMap<string, string>,
  load: (declarationFile: string) => Effect.Effect<Option.Option<string>, PlatformError, Platform | DeclarationParser>,
): Effect.Effect<Declarations, PlatformError | UnsupportedDeclaration, Platform | DeclarationParser> =>
  Effect.flatMap(
    closeDeclarations({ entryDeclarations: entryPoints.map((entry) => entry.declarationFile), load }),
    (report) =>
      Arr.match(report.unresolvedImports, {
        onEmpty: (): Effect.Effect<Declarations, PlatformError | UnsupportedDeclaration, Platform | DeclarationParser> =>
          Effect.map(sourcesOf(source, realRoot, emitted, report.files), (sources) => ({
            producer: TYPESCRIPT_PRODUCER,
            package: { name: source.name, version: source.version },
            anchorBase: source.anchorBase,
            anchorPrefix: source.anchorPrefix,
            entryPoints,
            files: report.files,
            sources,
          })),
        onNonEmpty: ([unresolved]) => Effect.fail(unsupportedImport(unresolved)),
      }),
  )

const handWrittenEntries = (entryPoints: ReadonlyArray<SourceEntryPoint>): HashSet.HashSet<string> =>
  HashSet.fromIterable(entryPoints.filter((entry) => isDeclarationFile(entry.sourceFile)).map((entry) => entry.sourceFile))

const missingEntryDiagnostic = (declarationFile: string): Diagnostic => ({
  _tag: 'Note',
  file: declarationFile,
  message: 'the compiler emitted no declaration for this entry point',
})

const maxFileBytes = 255

const tooLongNameDiagnostic = (file: string): Diagnostic => ({
  _tag: 'Note',
  message: `error TS5033: File name '${file.slice(-12)}' is too long for this filesystem.`,
})

const declarationNameOf = (file: string): string => {
  const name = file.slice(file.lastIndexOf('/') + 1)
  return name.endsWith('.ts') ? `${name.slice(0, -3)}.d.ts` : name
}

const tooLongDeclarationName = (file: string): boolean => new TextEncoder().encode(declarationNameOf(file)).length > maxFileBytes

const tooLongSourceNameOf = (fileNames: ReadonlyArray<string>): Option.Option<string> =>
  Option.map(Arr.findFirst(fileNames, tooLongDeclarationName), declarationNameOf)

const configMissing = (source: PackageSource, hasConfig: boolean): boolean => source.compilerOverride === undefined && !hasConfig

const configurationOf = (handle: ProgramHandle) => (source: PackageSource) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const hasConfig = yield* fileSystem.exists(source.tsconfigPath)
    if (configMissing(source, hasConfig)) return yield* new CompilerRejected({ diagnostics: [missingConfigDiagnostic] })
    return yield* parsedConfigurationOf(handle)(source)
  })

const declarationsFrom = (source: PackageSource, emitted: HashMap.HashMap<string, string>) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const entryPoints = entryPointDeclarations(source.entryPoints)
    const handWritten = handWrittenEntries(source.entryPoints)
    const wanted = HashMap.filter(emitted, (_text, declarationFile) => !HashSet.has(handWritten, declarationFile))
    const realRoot = yield* fileSystem.realPath(source.packageRoot)
    const expected = entryPoints.map((entry) => entry.declarationFile).filter((declarationFile) => !HashSet.has(handWritten, declarationFile))
    return yield* Arr.match(missingEntryDeclarations(wanted.pipe(HashMap.keys, HashSet.fromIterable), expected), {
      onEmpty: () => declarationsOf(source, entryPoints, realRoot, wanted, handWrittenOr(source, realRoot, wanted)),
      onNonEmpty: (missing) => Effect.fail(new CompilerRejected({ diagnostics: missing.map(missingEntryDiagnostic) })),
    })
  })

const parsedConfigurationOf = (handle: ProgramHandle) =>
  (source: PackageSource): Effect.Effect<{ readonly options: RawCompilerOptions; readonly fileNames: ReadonlyArray<string> }, CompilerUnavailable> =>
    Option.match(Option.fromNullishOr(source.compilerOverride), {
      onNone: () => Effect.map(handle.parseConfigFile(source.tsconfigPath), (config) => ({ options: config.options, fileNames: config.fileNames })),
      onSome: (override) =>
        Effect.map(handle.parseJsonConfig(override.tsconfig, override.configDirectory), (config) => ({
          options: config.options,
          fileNames: override.rootFiles.length === 0 ? config.fileNames : override.rootFiles,
        })),
    })

const missingConfigDiagnostic: Diagnostic = {
  _tag: 'Reported',
  code: 5083,
  message: 'Cannot read file: the tsconfig file was not found.',
}

const acceptedWith = (handle: ProgramHandle, config: { readonly options: RawCompilerOptions; readonly fileNames: ReadonlyArray<string> }) =>
(source: PackageSource) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const program = yield* handle.open({
      options: { ...config.options, ...EMIT_OPTIONS, customConditions: [] },
      rootFiles: config.fileNames,
    })
    const diagnostics = errorDiagnostics(yield* program.diagnostics)
    if (Arr.isReadonlyArrayNonEmpty(diagnostics)) return yield* rejected(path, source, diagnostics)
    const emitted = yield* emittedTextsOf(program, source, config.fileNames)
    return yield* declarationsFrom(source, emitted)
  })
const missingSourceDiagnostic = (entry: SourceEntryPoint, reason: string): Diagnostic => ({
  _tag: 'Note',
  file: entry.sourceFile,
  message: `the entry point ${entry.exportPath} names the source file ${entry.sourceFile}, which ${reason}`,
})

const entryProblem = (source: PackageSource) =>
  (entry: SourceEntryPoint): Effect.Effect<Option.Option<Diagnostic>, PlatformError, Platform> =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      const fileSystem = yield* FileSystem.FileSystem
      const root = yield* fileSystem.realPath(source.packageRoot)
      const resolved = yield* Effect.option(fileSystem.realPath(path.resolve(source.packageRoot, entry.sourceFile)))
      return Option.match(resolved, {
        onNone: () => Option.some(missingSourceDiagnostic(entry, 'does not exist')),
        onSome: (real) =>
          Option.match(relativeWithin(path, root, real), {
            onSome: () => Option.none(),
            onNone: () => Option.some(missingSourceDiagnostic(entry, 'resolves outside the package')),
          }),
      })
    })

const sharedDeclarationDiagnostic = (shared: SharedDeclaration): Diagnostic => ({
  _tag: 'Note',
  file: shared.declarationFile,
  message: `the entry points ${shared.exportPaths.join(ENTRY_SEPARATOR)} share the declaration file ${shared.declarationFile}`,
})

const checked = (source: PackageSource): Effect.Effect<void, CompilerRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const problems = Arr.getSomes(yield* Effect.forEach(source.entryPoints, entryProblem(source)))
    return yield* Arr.match(problems, {
      onEmpty: () =>
        Option.match(Option.map(Arr.head(sharedDeclarations(entryPointDeclarations(source.entryPoints))), sharedDeclarationDiagnostic), {
          onNone: () => Effect.void,
          onSome: (diagnostic) => Effect.fail(new CompilerRejected({ diagnostics: [diagnostic] })),
        }),
      onNonEmpty: (diagnostics) => Effect.fail(new CompilerRejected({ diagnostics })),
    })
  })

type EmitServices = Platform | DeclarationParser | ProgramFiles

export const layer: Layer.Layer<CompilerEmitterId, CompilerUnavailable, EmitServices> = Layer.effect(
  CompilerEmitter,
  Effect.gen(function* () {
    const services = yield* Effect.context<EmitServices>()
    const files = yield* ProgramFiles
    const configurationHandle = yield* openProgram({ cwd: process.cwd(), fs: files })
    const emitter: DeclarationEmitter<CompilerRejected | CompilerUnavailable> = {
      emit: (source) =>
        Effect.provideContext(
          Effect.gen(function* () {
            yield* checked(source)
            const config = yield* configurationOf(configurationHandle)(source)
            return yield* Option.match(tooLongSourceNameOf(config.fileNames), {
              onSome: (name) => new CompilerRejected({ diagnostics: [tooLongNameDiagnostic(name)] }),
              onNone: () =>
                Effect.scoped(
                  Effect.gen(function* () {
                    const handle = yield* openProgram({ cwd: source.packageRoot, fs: files })
                    return yield* acceptedWith(handle, config)(source)
                  }),
                ),
            })
          }),
          services,
        ),
    }
    return emitter
  }),
)
