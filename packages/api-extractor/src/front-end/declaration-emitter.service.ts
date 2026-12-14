import { Context, type Effect } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { Declarations, PackageSource } from './declarations.schema.js'
import type { CompilerRejected, CompilerUnavailable, NotIsolated, UnsupportedDeclaration } from './front-end-error.schema.js'

export type DeclarationEmitter<E> = {
  readonly emit: (source: PackageSource) => Effect.Effect<Declarations, E | PlatformError | UnsupportedDeclaration>
}

export class IsolatedEmitter extends Context.Service<IsolatedEmitter, DeclarationEmitter<NotIsolated>>()(
  '@systemfsoftware/api-extractor/IsolatedEmitter',
) {}

export type IsolatedEmitterId = IsolatedEmitter

export class CompilerEmitter extends Context.Service<CompilerEmitter, DeclarationEmitter<CompilerRejected | CompilerUnavailable>>()(
  '@systemfsoftware/api-extractor/CompilerEmitter',
) {}

export type CompilerEmitterId = CompilerEmitter
