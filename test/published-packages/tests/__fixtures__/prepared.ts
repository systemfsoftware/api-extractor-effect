import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PREPARED_ROOT = fileURLToPath(new URL('../../node_modules/.cache/published-packages', import.meta.url))

export const TOOL_NAMES = ['ours', 'microsoft'] as const
export type ToolName = (typeof TOOL_NAMES)[number]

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

export const outputDirectory = (packageName: string, tool: ToolName): string => join(preparedPackageDirectory(packageName), tool)

export const outputPath = (packageName: string, tool: ToolName, file: string): string => join(outputDirectory(packageName, tool), file)
