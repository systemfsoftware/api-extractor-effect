import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PREPARED_ROOT = fileURLToPath(new URL('../../.cache/published-packages', import.meta.url))

export const REPOSITORY_ROOT = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '')

export const TOOL_NAMES = ['ours', 'microsoft'] as const
export type ToolName = (typeof TOOL_NAMES)[number]

export const ROLLUP_OUTPUTS = ['untrimmed', 'alpha', 'beta', 'public'] as const
export type RollupOutput = (typeof ROLLUP_OUTPUTS)[number]

export const NEXT_DIRECTORY = 'next'
export const NEXT_ERROR_FILE = 'error.json'
export const MISSING_OUTPUT_DIRECTORY = 'missing-output'

export const OUTPUT_FILES = {
  report: 'report.api.md',
  untrimmed: 'untrimmed.d.ts',
  alpha: 'alpha.d.ts',
  beta: 'beta.d.ts',
  public: 'public.d.ts',
  'doc-model': 'api.json',
  metadata: 'tsdoc-metadata.json',
  messages: 'messages.json',
} as const
export type OutputName = keyof typeof OUTPUT_FILES

export const NAMESPACE_OUTPUT_DIRECTORY = 'microsoft-namespaces'
export const NAMESPACE_CONFIG_FILE = 'api-extractor.microsoft.namespaces.json'
export const NAMESPACE_METADATA_FILE = 'namespace-entry.json'

export const TOOL_OUTPUT_FILES = [
  OUTPUT_FILES.report,
  OUTPUT_FILES.untrimmed,
  OUTPUT_FILES.alpha,
  OUTPUT_FILES.beta,
  OUTPUT_FILES.public,
  OUTPUT_FILES['doc-model'],
  OUTPUT_FILES.metadata,
] as const

export const preparedPackageDirectory = (packageName: string): string => join(PREPARED_ROOT, encodeURIComponent(packageName))
export const nextDirectoryOf = (packageName: string): string => join(preparedPackageDirectory(packageName), NEXT_DIRECTORY)
export const nextFilePathOf = (request: { readonly packageName: string; readonly file: string }): string =>
  join(nextDirectoryOf(request.packageName), request.file)
export const nextErrorPathOf = (packageName: string): string =>
  nextFilePathOf({ packageName, file: NEXT_ERROR_FILE })
export const missingFilePathOf = (request: {
  readonly packageName: string
  readonly tool: 'next' | 'microsoft'
  readonly file: string
}): string =>
  join(preparedPackageDirectory(request.packageName), MISSING_OUTPUT_DIRECTORY, request.tool, request.file)
export const namespaceOutputDirectoryOf = (packageName: string): string =>
  join(preparedPackageDirectory(packageName), NAMESPACE_OUTPUT_DIRECTORY)
export const namespaceReportPathOf = (packageName: string): string =>
  join(namespaceOutputDirectoryOf(packageName), OUTPUT_FILES.report)
export const namespaceMetadataPathOf = (packageName: string): string =>
  join(preparedPackageDirectory(packageName), NAMESPACE_METADATA_FILE)
