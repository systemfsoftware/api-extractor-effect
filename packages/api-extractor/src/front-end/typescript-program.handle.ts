import { Handle } from '@systemfsoftware/effect-cell-types'
import { Effect, type Schema, type Scope } from 'effect'
import type { Diagnostic, DocumentIdentifier, EmitOutput, ParsedCommandLine, Program, RawCompilerOptions } from 'typescript/async'
import type { FileSystemCallbacks } from 'typescript/fs'
import { CompilerUnavailable } from './front-end-error.schema.js'

export const TypeId: unique symbol = Symbol.for('~systemfsoftware/api-extractor/TypeScriptProgram')

export type OpenedProgram = {
  readonly declarationEmit: (files: ReadonlyArray<DocumentIdentifier>) => Effect.Effect<EmitOutput, CompilerUnavailable>
  readonly diagnostics: Effect.Effect<ReadonlyArray<Diagnostic>, CompilerUnavailable>
}

export type OpenProgramRequest = {
  readonly options: RawCompilerOptions
  readonly rootFiles: ReadonlyArray<DocumentIdentifier>
}

export type ProgramHandle = {
  readonly parseConfigFile: (file: string) => Effect.Effect<ParsedCommandLine, CompilerUnavailable>
  readonly parseJsonConfig: (json: Schema.JsonObject, configDirectory: string) => Effect.Effect<ParsedCommandLine, CompilerUnavailable>
  readonly effectiveTypeRoots: (options: RawCompilerOptions) => Effect.Effect<ReadonlyArray<string>, CompilerUnavailable>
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

const openedProgramOf = (program: Program): OpenedProgram => ({
  declarationEmit: (files) =>
    Effect.tryPromise({ try: () => program.getDeclarationEmit(files), catch: (cause) => new CompilerUnavailable({ attempt: 'emitting declarations', cause }) }),
  diagnostics: Effect.tryPromise({ try: () => programDiagnostics(program), catch: (cause) => new CompilerUnavailable({ attempt: 'collecting diagnostics', cause }) }),
})

export const isErrorDiagnostic = (diagnostic: Diagnostic): boolean => diagnostic.category === 1

export const openProgram = (request: {
  readonly cwd: string
  readonly fs: FileSystemCallbacks
}): Effect.Effect<ProgramHandle, CompilerUnavailable, Scope.Scope> =>
  Effect.gen(function* () {
    const typescript = yield* Effect.promise(() => import('typescript/async'))
    const api = yield* Effect.acquireRelease(
      Effect.try({
        try: () => new typescript.API({ cwd: request.cwd, fs: request.fs }),
        catch: (cause) => new CompilerUnavailable({ attempt: 'opening the TypeScript program handle', cause }),
      }),
      (api) => Effect.ignoreCause(Effect.promise(() => api.close())),
    )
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
      open: (openRequest) =>
        Effect.map(
          Effect.acquireRelease(
            Effect.tryPromise({
              try: () => api.createProgram(openRequest.rootFiles, openRequest.options),
              catch: (cause) => new CompilerUnavailable({ attempt: 'building the program', cause }),
            }),
            (program) => Effect.ignoreCause(Effect.promise(() => program.dispose())),
          ),
          openedProgramOf,
        ),
    })
  })
