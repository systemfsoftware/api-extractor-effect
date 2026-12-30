import { Effect } from 'effect'
import type { SourceFile } from 'typescript/ast'
import { compilerService, type Compiler } from './compiler.service.js'
import type { ExtractFailure } from './errors.schema.js'

export type LoadedSources = {
  readonly entrySourceFile: SourceFile
  readonly files: ReadonlyArray<SourceFile>
}

export const loadLocalSources: Effect.Effect<LoadedSources, ExtractFailure, Compiler> =
  Effect.gen(function* () {
    const compiler = yield* compilerService
    return yield* compiler.sourceFiles
  })

export const globalNamesOf: Effect.Effect<ReadonlyArray<string>, ExtractFailure, Compiler> =
  Effect.gen(function* () {
    const compiler = yield* compilerService
    return yield* compiler.namesInScope
  })
