export { type Analysis, analyse } from './front-end/analyse.js'
export { AnalysisMessage } from './front-end/analysis-message.schema.js'
export { buildModel } from './front-end/build-model.js'
export {
  CompilerEmitter,
  type CompilerEmitterId,
  type DeclarationEmitter,
  IsolatedEmitter,
  type IsolatedEmitterId,
} from './front-end/declaration-emitter.service.ts'
export { DeclarationParser, type DeclarationParserId, type ParsedDeclarations, type VisitorHandlers } from './front-end/declaration-parser.service.ts'
export { type DeclarationFile, Declarations, Diagnostic, Note, type PackageSource, Reported, type SourceEntryPoint } from './front-end/declarations.schema.ts'
export { CompilerRejected, CompilerUnavailable, ManifestRejected, NoSourceEntry, NotIsolated, UnsupportedDeclaration } from './front-end/front-end-error.schema.ts'
export { layer as isolatedEmitterLayer, OXC_TRANSFORM_PRODUCER } from './front-end/oxc-isolated-emitter.ts'
export { layer as declarationParserLayer } from './front-end/oxc-declaration-parser.ts'
export { FAMILY_SOURCE_CONDITION, readPackage, type ReadPackageRequest } from './front-end/read-package.ts'
export { resolveMessages, resolveMessagesWith } from './front-end/resolve-messages.ts'
export { type ApiReportRequest, formatApiReport, type ReportVariant, type ReportWarning } from './output/api-report.ts'
export { type DocModelRequest, formatDocModel } from './output/doc-model.ts'
export { formatTsdocMetadata, tsdocMetadataJson } from './output/tsdoc-metadata.ts'
export { type BundledEntry, type RollupBundlerId, RollupBundler, type RollupBundlerShape, type RollupEntryRequest, type RollupRejected, type RollupRequest } from './output/rollup-bundler.service.ts'
export { layer as rollupBundlerLayer } from './output/rolldown-rollup-bundler.ts'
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
} from './output/release-trimming.ts'
export { Fallback, FastPath, Route } from './front-end/route.schema.ts'
export { ProgramFiles, type ProgramFilesId, operatingSystemFiles } from './front-end/typescript-program-files.service.ts'
export { isTypeScriptProgram, openProgram, type OpenedProgram, type OpenProgramRequest, type ProgramHandle, TypeId } from './front-end/typescript-program.handle.ts'
export {
  layer as compilerEmitterLayer,
  TYPESCRIPT_PRODUCER,
} from './front-end/typescript-declaration-emitter.ts'

export {
  type ExtractPackageError,
  extractPackage,
  type ExtractPackageServices,
} from './pipeline/extract-package.blueprint.ts'
export type {
  ExtractPackageOutcome,
  ExtractPackageRequest,
  ExtractedSurface,
  ReportVariantText,
  RollupText,
} from './pipeline/extraction-pipeline.schema.ts'
export {
  Changed,
  New,
  ReportOutcome,
  ReportOutcomeCommand,
  ReportRejected,
  reportOutcomeFor,
  Unchanged,
} from './pipeline/report-outcome.schema.ts'
export { reportOutcome } from './pipeline/report-outcome.workflow.ts'
