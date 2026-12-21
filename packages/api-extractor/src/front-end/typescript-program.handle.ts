import { Handle } from '@systemfsoftware/effect-cell-types'
import { Effect, type Schema, type Scope } from 'effect'
import * as typescript from 'typescript/async'
import type { Diagnostic, DocumentIdentifier, EmitOutput, ParsedCommandLine, Program, RawCompilerOptions } from 'typescript/async'
import * as syncTypescript from 'typescript/sync'
import type { FileSystemCallbacks } from 'typescript/fs'
import { CompilerUnavailable } from './front-end-error.schema.js'

export const TypeId: unique symbol = Symbol.for('~systemfsoftware/api-extractor/TypeScriptProgram')

export type DeclarationTypeProbeResult = {
  readonly constructable: boolean
  readonly keyShaped: boolean
}

export type OpenedProgram = {
  readonly declarationEmit: (files: ReadonlyArray<DocumentIdentifier>) => Effect.Effect<EmitOutput, CompilerUnavailable>
  readonly diagnostics: Effect.Effect<ReadonlyArray<Diagnostic>, CompilerUnavailable>
  readonly declarationTypeAt: (file: DocumentIdentifier, position: number) => Effect.Effect<DeclarationTypeProbeResult | undefined, CompilerUnavailable>
}

export type OpenProgramRequest = {
  readonly options: RawCompilerOptions
  readonly rootFiles: ReadonlyArray<DocumentIdentifier>
}

export type ProgramHandle = {
  readonly parseConfigFile: (file: string) => Effect.Effect<ParsedCommandLine, CompilerUnavailable>
  readonly parseJsonConfig: (json: Schema.JsonObject, configDirectory: string) => Effect.Effect<ParsedCommandLine, CompilerUnavailable>
  readonly effectiveTypeRoots: (options: RawCompilerOptions) => Effect.Effect<ReadonlyArray<string>, CompilerUnavailable>
  readonly defaultDeclarationOptions: RawCompilerOptions
  readonly open: (request: OpenProgramRequest) => Effect.Effect<OpenedProgram, CompilerUnavailable, Scope.Scope>
}

const Definition: Handle.Definition<typeof TypeId, ProgramHandle, never> = Handle.make<ProgramHandle, never>()(TypeId)

export const isTypeScriptProgram = Definition.is

const programDiagnostics = (program: Program): Promise<ReadonlyArray<Diagnostic>> =>
  Promise.all([
    program.getConfigFileParsingDiagnostics(),
    program.getSyntacticDiagnostics(),
    program.getProgramDiagnostics(),
    program.getGlobalDiagnostics(),
    program.getSemanticDiagnostics(),
    program.getDeclarationDiagnostics(),
  ]).then(([config, syntactic, program_, global, semantic, declaration]) => [...config, ...syntactic, ...program_, ...global, ...semantic, ...declaration])

const probeResultOf = (constructable: boolean, flags: number, literalFlags: number): DeclarationTypeProbeResult => ({
  constructable,
  keyShaped: (flags & literalFlags) !== 0,
})

const documentLabel = (file: DocumentIdentifier): string => (typeof file === 'string' ? file : file.uri)

const asyncTypeOf = async (
  program: Program,
  typescript: typeof import('typescript/async'),
  file: DocumentIdentifier,
  position: number,
): Promise<DeclarationTypeProbeResult | undefined> => {
  const checker = program.getProject().checker
  const type = await checker.getTypeAtPosition(file, position)
  if (type === undefined) return undefined
  const signatures = await checker.getSignaturesOfType(type, typescript.SignatureKind.Construct)
  return probeResultOf(
    signatures.length > 0,
    type.flags,
    typescript.TypeFlags.UniqueESSymbol | typescript.TypeFlags.Literal | typescript.TypeFlags.EnumLiteral,
  )
}

const openedProgramOf = (program: Program, typescript: typeof import('typescript/async')): OpenedProgram => ({
  declarationEmit: (files) =>
    Effect.tryPromise({ try: () => program.getDeclarationEmit(files), catch: (cause) => new CompilerUnavailable({ attempt: 'emitting declarations', cause }) }),
  diagnostics: Effect.tryPromise({ try: () => programDiagnostics(program), catch: (cause) => new CompilerUnavailable({ attempt: 'collecting diagnostics', cause }) }),
  declarationTypeAt: (file, position) =>
    Effect.tryPromise({
      try: () => asyncTypeOf(program, typescript, file, position),
      catch: (cause) => new CompilerUnavailable({ attempt: `probing the type at ${documentLabel(file)}:${position}`, cause }),
    }),
})

export const isErrorDiagnostic = (diagnostic: Diagnostic): boolean => diagnostic.category === 1

export type SyncDeclarationTypeProbe = {
  readonly declarationTypeAt: (file: string, position: number) => DeclarationTypeProbeResult | undefined
  readonly dispose: () => void
}

const syncTypeOf = (
  checker: syncTypescript.Checker,
  file: string,
  position: number,
): DeclarationTypeProbeResult | undefined => {
  const type = checker.getTypeAtPosition(file, position)
  if (type === undefined) return undefined
  const signatures = checker.getSignaturesOfType(type, syncTypescript.SignatureKind.Construct)
  return probeResultOf(
    signatures.length > 0,
    type.flags,
    syncTypescript.TypeFlags.UniqueESSymbol | syncTypescript.TypeFlags.Literal | syncTypescript.TypeFlags.EnumLiteral,
  )
}

const syncProbeOf = (program: syncTypescript.Program, file: string, position: number): DeclarationTypeProbeResult | undefined => {
  try {
    return syncTypeOf(program.getProject().checker, file, position)
  } catch {
    return undefined
  }
}

export type SyncDeclarationTypeProgram = {
  readonly defaultDeclarationOptions: RawCompilerOptions
  readonly parseConfigOptions: (file: string) => RawCompilerOptions | undefined
  readonly parseJsonConfigOptions: (json: Schema.JsonObject, configDirectory: string) => RawCompilerOptions | undefined
  readonly open: (options: RawCompilerOptions, rootFiles: ReadonlyArray<string>) => SyncDeclarationTypeProbe | undefined
  readonly close: () => void
}

export const openSyncDeclarationTypeProgram = (request: {
  readonly cwd: string
  readonly fs: FileSystemCallbacks
}): SyncDeclarationTypeProgram => {
  const api = new syncTypescript.API({ cwd: request.cwd, fs: request.fs })
  const defaultDeclarationOptions: RawCompilerOptions = {
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: syncTypescript.ScriptTarget.ESNext,
    module: syncTypescript.ModuleKind.ESNext,
    moduleResolution: syncTypescript.ModuleResolutionKind.Bundler,
    types: [],
  }
  return {
    defaultDeclarationOptions,
    parseConfigOptions: (file) => {
      try {
        return api.parseConfigFile(file).options
      } catch {
        return undefined
      }
    },
    parseJsonConfigOptions: (json, configDirectory) => {
      try {
        return api.parseJsonConfigFileContent(json, { configDirectory }).options
      } catch {
        return undefined
      }
    },
    open: (options, rootFiles) => {
      let program: ReturnType<typeof api.createProgram>
      try {
        program = api.createProgram(rootFiles, options)
      } catch {
        return undefined
      }
      return {
        declarationTypeAt: (file, position) => syncProbeOf(program, file, position),
        dispose: () => program.dispose(),
      }
    },
    close: () => api.close(),
  }
}

export const openProgram = (request: {
  readonly cwd: string
  readonly fs: FileSystemCallbacks
}): Effect.Effect<ProgramHandle, CompilerUnavailable, Scope.Scope> =>
  Effect.gen(function* () {
    const api = yield* Effect.acquireRelease(
      Effect.try({
        try: () => new typescript.API({ cwd: request.cwd, fs: request.fs }),
        catch: (cause) => new CompilerUnavailable({ attempt: 'opening the TypeScript program handle', cause }),
      }),
      (api) => Effect.ignoreCause(Effect.promise(() => api.close())),
    )
    const defaultDeclarationOptions: RawCompilerOptions = {
      noEmit: true,
      skipLibCheck: true,
      strict: true,
      target: typescript.ScriptTarget.ESNext,
      module: typescript.ModuleKind.ESNext,
      moduleResolution: typescript.ModuleResolutionKind.Bundler,
      types: [],
    }
    return Definition.make({
      parseConfigFile: (file) =>
        Effect.tryPromise({ try: () => api.parseConfigFile(file), catch: (cause) => new CompilerUnavailable({ attempt: `parsing ${file}`, cause }) }),
      parseJsonConfig: (json, configDirectory) =>
        Effect.tryPromise({
          try: () => api.parseJsonConfigFileContent(json, { configDirectory }),
          catch: (cause) => new CompilerUnavailable({ attempt: `parsing the tsconfig object beside ${configDirectory}`, cause }),
        }),
      effectiveTypeRoots: (options) =>
        Effect.map(
          Effect.tryPromise({
            try: () => api.getEffectiveTypeRoots(options),
            catch: (cause) => new CompilerUnavailable({ attempt: 'resolving type roots', cause }),
          }),
          (roots) => roots.map((root) => String(root)),
        ),
      defaultDeclarationOptions,
      open: (openRequest) =>
        Effect.map(
          Effect.acquireRelease(
            Effect.tryPromise({
              try: () => api.createProgram(openRequest.rootFiles, openRequest.options),
              catch: (cause) => new CompilerUnavailable({ attempt: 'building the program', cause }),
            }),
            (program) => Effect.ignoreCause(Effect.promise(() => program.dispose())),
          ),
          (program) => openedProgramOf(program, typescript),
        ),
    })
  })
