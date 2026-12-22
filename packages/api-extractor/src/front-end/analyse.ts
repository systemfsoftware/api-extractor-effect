import { Effect, Match, Option } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { ApiModel } from '../model/api-model.schema.js'
import type { AnalysisMessage, CompilerMessage, CompilerMessageId } from './analysis-message.schema.js'
import { modelOfGraph } from './build-model.js'
import { CompilerEmitter, type CompilerEmitterId, IsolatedEmitter, type IsolatedEmitterId } from './declaration-emitter.service.js'
import type { DeclarationParserId } from './declaration-parser.service.js'
import { declarationGraph, type DeclarationGraph } from './declaration-graph.js'
import type { DeclarationTypeProbeId } from './declaration-type-probe.js'
import type { Declarations, Diagnostic, PackageSource, Reported } from './declarations.schema.js'
import type { CompilerRejected, CompilerUnavailable, NotIsolated, UnsupportedDeclaration } from './front-end-error.schema.js'
import { isDeclarationFile } from './package-file.js'
import { messagesOfGraphWith } from './resolve-messages.js'
import type { Route } from './route.schema.js'
import type { TSDocConfiguration } from '@microsoft/tsdoc'

export type Analysis = {
  readonly route: Route
  readonly model: ApiModel
  readonly messages: ReadonlyArray<AnalysisMessage>
  readonly declarations: Declarations
  readonly graph: DeclarationGraph
}

type Routed = { readonly route: Route; readonly declarations: Declarations }

const compilerMessageIdOf = (code: number): CompilerMessageId => `TS${code}`

const sourceFileField = (file: string | undefined): { readonly sourceFile?: string } =>
  file === undefined ? {} : { sourceFile: file }

const positionFieldsOf = (diagnostic: Reported): { readonly line?: number; readonly column?: number } =>
  Option.match(Option.all([Option.fromNullishOr(diagnostic.line), Option.fromNullishOr(diagnostic.column)]), {
    onNone: () => ({}),
    onSome: ([line, column]) => ({ line, column }),
  })

const reportedCompilerMessage = (diagnostic: Reported): CompilerMessage => ({
  category: 'Compiler',
  messageId: compilerMessageIdOf(diagnostic.code),
  text: diagnostic.message,
  entryPoint: '.',
  item: '',
  symbol: '',
  ...sourceFileField(diagnostic.file),
  ...positionFieldsOf(diagnostic),
})

const compilerMessagesOf = (diagnostics: ReadonlyArray<Diagnostic> | undefined): ReadonlyArray<CompilerMessage> =>
  (diagnostics ?? []).flatMap((diagnostic) =>
    Match.value(diagnostic).pipe(
      Match.tag('Reported', (reported) => [reportedCompilerMessage(reported)]),
      Match.tag('Note', () => []),
      Match.exhaustive,
    ),
  )

const compiled = (source: PackageSource, refusal: NotIsolated): Effect.Effect<Routed, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, CompilerEmitterId> =>
  Effect.gen(function* () {
    const compiler = yield* CompilerEmitter
    const declarations = yield* compiler.emit(source)
    const routed: Routed = { route: { _tag: 'Fallback', diagnostics: refusal.diagnostics }, declarations }
    return routed
  })

const hasDeclarationEntry = (source: PackageSource): boolean => source.entryPoints.some((entry) => isDeclarationFile(entry.sourceFile))

const needsCompilerDiagnostics = (source: PackageSource, route: Route): boolean =>
  Match.value(route).pipe(
    Match.tag('FastPath', () => hasDeclarationEntry(source)),
    Match.tag('Fallback', () => false),
    Match.exhaustive,
  )

const diagnosticsOfDeclarations = (declarations: Declarations): ReadonlyArray<Diagnostic> => declarations.diagnostics ?? []

const compiledDiagnosticsOf = (
  source: PackageSource,
): Effect.Effect<ReadonlyArray<Diagnostic>, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, CompilerEmitterId> =>
  Effect.gen(function* () {
    const compiler = yield* CompilerEmitter
    return diagnosticsOfDeclarations(yield* compiler.emit(source))
  })

const diagnosticsOf = (
  source: PackageSource,
  route: Route,
  declarations: Declarations,
): Effect.Effect<ReadonlyArray<Diagnostic>, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, CompilerEmitterId> =>
  needsCompilerDiagnostics(source, route)
    ? compiledDiagnosticsOf(source)
    : Effect.succeed(diagnosticsOfDeclarations(declarations))

const routed = (source: PackageSource): Effect.Effect<Routed, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, IsolatedEmitterId | CompilerEmitterId> =>
  Effect.gen(function* () {
    const isolated = yield* IsolatedEmitter
    return yield* isolated.emit(source).pipe(
      Effect.map((declarations): Routed => ({ route: { _tag: 'FastPath' }, declarations })),
      Effect.catchTag('NotIsolated', (refusal) => compiled(source, refusal)),
    )
  })

export type AnalyseOptions = {
  readonly apiReport: boolean
  readonly apiReportVariantCount?: number
  readonly dtsRollup?: boolean
  readonly dtsRollupOutputCount?: number
  readonly mainEntryPointFilePath: string
  readonly tsdocConfiguration?: TSDocConfiguration
  readonly enumMemberOrder?: 'by-name' | 'preserve'
  readonly includeForgottenExports?: boolean
}

const DEFAULT_ANALYSE_OPTIONS: AnalyseOptions = { apiReport: false, dtsRollup: false, mainEntryPointFilePath: '' }

export const analyseWith =
  (options: AnalyseOptions) =>
  (source: PackageSource): Effect.Effect<Analysis, CompilerRejected | CompilerUnavailable | PlatformError | UnsupportedDeclaration, IsolatedEmitterId | CompilerEmitterId | DeclarationParserId | DeclarationTypeProbeId> =>
  Effect.gen(function* () {
    const { route, declarations } = yield* routed(source)
    const graph = yield* declarationGraph(declarations)
    const diagnostics = yield* diagnosticsOf(source, route, declarations)
    const analysis: Analysis = {
      route,
      model: yield* modelOfGraph({ graph, producer: declarations.producer, package: declarations.package, tsdocConfiguration: options.tsdocConfiguration, enumMemberOrder: options.enumMemberOrder }),
      messages: [
        ...compilerMessagesOf(diagnostics),
        ...(yield* messagesOfGraphWith({ ...options, probeSource: source })(graph)).filter(
          (message) => !(options.includeForgottenExports === true && message.messageId === 'ae-forgotten-export'),
        ),
      ],
      declarations,
      graph,
    }
    return analysis
  })

export const analyse = (source: PackageSource) => analyseWith(DEFAULT_ANALYSE_OPTIONS)(source)
