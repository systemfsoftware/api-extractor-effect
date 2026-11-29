import { Effect } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { ApiModel } from '../model/api-model.schema.ts'
import type { AnalysisMessage } from './analysis-message.schema.ts'
import { modelOfGraph } from './build-model.ts'
import { CompilerEmitter, type CompilerEmitterId, IsolatedEmitter, type IsolatedEmitterId } from './declaration-emitter.service.ts'
import type { DeclarationParserId } from './declaration-parser.service.ts'
import { declarationGraph } from './declaration-graph.ts'
import type { Declarations, PackageSource } from './declarations.schema.ts'
import type { CompilerRejected, CompilerUnavailable, NotIsolated, UnsupportedDeclaration } from './front-end-error.schema.ts'
import { messagesOfGraphWith } from './resolve-messages.ts'
import type { Route } from './route.schema.ts'
import type { TSDocConfiguration } from '@microsoft/tsdoc'

export type Analysis = {
  readonly route: Route
  readonly model: ApiModel
  readonly messages: ReadonlyArray<AnalysisMessage>
  readonly declarations: Declarations
}

type Routed = { readonly route: Route; readonly declarations: Declarations }

const compiled = (source: PackageSource, refusal: NotIsolated): Effect.Effect<Routed, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, CompilerEmitterId> =>
  Effect.gen(function* () {
    const compiler = yield* CompilerEmitter
    const declarations = yield* compiler.emit(source)
    const routed: Routed = { route: { _tag: 'Fallback', diagnostics: refusal.diagnostics }, declarations }
    return routed
  })

const routed = (source: PackageSource): Effect.Effect<Routed, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, IsolatedEmitterId | CompilerEmitterId> =>
  Effect.gen(function* () {
    const isolated = yield* IsolatedEmitter
    return yield* isolated.emit(source).pipe(
      Effect.map((declarations): Routed => ({ route: { _tag: 'FastPath' }, declarations })),
      Effect.catchTag('NotIsolated', (refusal) => compiled(source, refusal)),
    )
  })

export type AnalyseOptions = { readonly apiReport: boolean; readonly mainEntryPointFilePath: string; readonly tsdocConfiguration?: TSDocConfiguration; readonly enumMemberOrder?: 'by-name' | 'preserve' }

const DEFAULT_ANALYSE_OPTIONS: AnalyseOptions = { apiReport: false, mainEntryPointFilePath: '' }

export const analyseWith =
  (options: AnalyseOptions) =>
  (source: PackageSource): Effect.Effect<Analysis, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, IsolatedEmitterId | CompilerEmitterId | DeclarationParserId> =>
  Effect.gen(function* () {
    const { route, declarations } = yield* routed(source)
    const graph = yield* declarationGraph(declarations)
    const analysis: Analysis = {
      route,
      model: yield* modelOfGraph({ graph, producer: declarations.producer, package: declarations.package, tsdocConfiguration: options.tsdocConfiguration, enumMemberOrder: options.enumMemberOrder }),
      messages: yield* messagesOfGraphWith(options)(graph),
      declarations,
    }
    return analysis
  })

export const analyse = (source: PackageSource) => analyseWith(DEFAULT_ANALYSE_OPTIONS)(source)
