import { Effect } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { ApiModel } from '../model/api-model.schema.js'
import type { AnalysisMessage, CompilerMessage, CompilerMessageId } from './analysis-message.schema.js'
import { modelOfGraph } from './build-model.js'
import { CompilerEmitter, type CompilerEmitterId, IsolatedEmitter, type IsolatedEmitterId } from './declaration-emitter.service.js'
import type { DeclarationParserId } from './declaration-parser.service.js'
import { declarationGraph } from './declaration-graph.js'
import type { DeclarationTypeProbeId } from './declaration-type-probe.js'
import type { Declarations, PackageSource } from './declarations.schema.js'
import type { CompilerRejected, CompilerUnavailable, NotIsolated, UnsupportedDeclaration } from './front-end-error.schema.js'
import { messagesOfGraphWith } from './resolve-messages.js'
import type { Route } from './route.schema.js'
import type { TSDocConfiguration } from '@microsoft/tsdoc'

export type Analysis = {
  readonly route: Route
  readonly model: ApiModel
  readonly messages: ReadonlyArray<AnalysisMessage>
  readonly declarations: Declarations
}

type Routed = { readonly route: Route; readonly declarations: Declarations }

const compilerMessagesOf = (declarations: Declarations): ReadonlyArray<CompilerMessage> =>
  (declarations.diagnostics ?? []).flatMap((diagnostic) =>
    diagnostic._tag === 'Reported'
      ? [{
          category: 'Compiler' as const,
          messageId: `TS${diagnostic.code}` as CompilerMessageId,
          text: diagnostic.message,
          entryPoint: '.',
          item: diagnostic.file ?? '',
          symbol: '',
          ...(diagnostic.file === undefined ? {} : { sourceFile: diagnostic.file }),
        }]
      : [],
  )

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
  (source: PackageSource): Effect.Effect<Analysis, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, IsolatedEmitterId | CompilerEmitterId | DeclarationParserId | DeclarationTypeProbeId> =>
  Effect.gen(function* () {
    const { route, declarations } = yield* routed(source)
    const graph = yield* declarationGraph(declarations)
    const analysis: Analysis = {
      route,
      model: yield* modelOfGraph({ graph, producer: declarations.producer, package: declarations.package, tsdocConfiguration: options.tsdocConfiguration, enumMemberOrder: options.enumMemberOrder }),
      messages: [...compilerMessagesOf(declarations), ...(yield* messagesOfGraphWith({ ...options, probeSource: source })(graph))],
      declarations,
    }
    return analysis
  })

export const analyse = (source: PackageSource) => analyseWith(DEFAULT_ANALYSE_OPTIONS)(source)
