export {
  DeclarationsFolderConflict,
  EntryPointNotFound,
  EntryPointNotModule,
  ExtractFailure,
  LocalModuleAugmentation,
  MissingExport,
  PackageExportsMismatch,
  PackageNameMissing,
  ScriptGlobalDeclaration,
  UnresolvedExport,
  UnwritableDeclaration,
} from './errors.schema.js'
export type { CompilerFailure } from './errors.schema.js'
export { extractOutputs, extractReport, extractRollup } from './extract.js'
export type {
  ExtractOutputsRequest,
  ExtractOutputsResult,
  ExtractReportRequest,
  ExtractReportResult,
  ExtractRollupRequest,
  ExtractRollupResult,
  RollupVariant,
} from './request.schema.js'
