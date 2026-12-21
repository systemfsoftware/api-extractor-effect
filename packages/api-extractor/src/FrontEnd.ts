export { type Analysis, analyse } from './front-end/analyse.js'
export { AnalysisMessage, type CompilerMessage, type ExtractorMessage, type TSDocMessage } from './front-end/analysis-message.schema.js'
export {
  consoleLines,
  consoleMessages,
  messageCounts,
  messageRoutingOf,
  messageTextOf,
  reportedMessages,
  reportWarnings,
} from './front-end/message-reporting.js'
export { buildModel } from './front-end/build-model.js'
export {
  CompilerEmitter,
  type CompilerEmitterId,
  type DeclarationEmitter,
  IsolatedEmitter,
  type IsolatedEmitterId,
} from './front-end/declaration-emitter.service.js'
export { DeclarationParser, type DeclarationParserId, type ParsedDeclarations, type VisitorHandlers } from './front-end/declaration-parser.service.js'
export { type DeclarationTypeProbeId } from './front-end/declaration-type-probe.js'
export { type DeclarationFile, Declarations, Diagnostic, Note, type PackageSource, Reported, type SourceEntryPoint } from './front-end/declarations.schema.js'
export { CompilerRejected, CompilerUnavailable, ManifestRejected, NoSourceEntry, NotIsolated, UnsupportedDeclaration } from './front-end/front-end-error.schema.js'
export { layer as isolatedEmitterLayer, OXC_TRANSFORM_PRODUCER } from './front-end/oxc-isolated-emitter.js'
export { layer as declarationParserLayer } from './front-end/oxc-declaration-parser.js'
export { FAMILY_SOURCE_CONDITION, readPackage, type ReadPackageRequest } from './front-end/read-package.js'
export { resolveMessages, resolveMessagesWith } from './front-end/resolve-messages.js'
export { type ApiReportRequest, formatApiReport, type ReportVariant, type ReportWarning } from './output/api-report.js'
export { type DocModelRequest, formatDocModel } from './output/doc-model.js'
export { formatTsdocMetadata, tsdocMetadataJson } from './output/tsdoc-metadata.js'
export { type BundledEntry, type RollupBundlerId, RollupBundler, type RollupBundlerShape, type RollupEntryRequest, type RollupRejected, type RollupRequest } from './output/rollup-bundler.service.js'
export { layer as rollupBundlerLayer } from './output/rolldown-rollup-bundler.js'
export {
  type IncompatibleReleaseTag,
  type RollupVariantName,
  type TagNode,
  type TagTree,
  type TrimTag,
  type TrimmingRequest,
  type TrimmingResult,
  tagMapOf,
  tagTreeOf,
  trimBundle,
} from './output/release-trimming.js'
export { Fallback, FastPath, Route } from './front-end/route.schema.js'
export { ProgramFiles, type ProgramFilesId } from './front-end/typescript-program-files.service.js'
export { operatingSystemFiles } from './front-end/typescript-program-files.layer.js'
export { isTypeScriptProgram, openProgram, type OpenedProgram, type OpenProgramRequest, type ProgramHandle, TypeId } from './front-end/typescript-program.handle.js'
export {
  layer as compilerEmitterLayer,
  TYPESCRIPT_PRODUCER,
} from './front-end/typescript-declaration-emitter.js'

export {
  type ExtractPackageError,
  extractPackage,
  type ExtractPackageServices,
} from './pipeline/extract-package.blueprint.js'
export type {
  ExtractPackageOutcome,
  ExtractPackageRequest,
  ExtractedSurface,
  ReportVariantText,
  RollupText,
} from './pipeline/extraction-pipeline.schema.js'
export {
  Changed,
  New,
  ReportOutcome,
  ReportOutcomeCommand,
  ReportRejected,
  reportOutcomeFor,
  Unchanged,
} from './pipeline/report-outcome.schema.js'
export { reportOutcome } from './pipeline/report-outcome.workflow.js'
