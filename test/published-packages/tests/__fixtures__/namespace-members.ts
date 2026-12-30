import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'
import { type CompilerFailure, extractReport } from '@systemfsoftware/api-extractor-next'
import { Effect, FileSystem } from 'effect'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURE_ROOT = fileURLToPath(
  new URL('../../../../packages/api-extractor-next/fixtures/namespace-members/', import.meta.url),
)
const PACKAGE_NAME = '@example/namespace-members'

const configTextOf = (projectFolder: string): string => [
  '{',
  `  "projectFolder": "${projectFolder}",`,
  '  "mainEntryPointFilePath": "<projectFolder>/dist/index.d.ts",',
  '  "compiler": { "tsconfigFilePath": "<projectFolder>/tsconfig.json" },',
  '  "apiReport": {',
  '    "enabled": true,',
  '    "reportFileName": "report.api.md",',
  '    "reportFolder": "<projectFolder>/microsoft/",',
  '    "reportTempFolder": "<projectFolder>/microsoft/temp/"',
  '  },',
  '  "docModel": { "enabled": false },',
  '  "dtsRollup": { "enabled": false },',
  '  "tsdocMetadata": { "enabled": false },',
  '  "newlineKind": "lf",',
  '  "messages": {',
  '    "compilerMessageReporting": { "default": { "logLevel": "warning" } },',
  '    "extractorMessageReporting": { "default": { "logLevel": "warning", "addToApiReportFile": false } },',
  '    "tsdocMessageReporting": { "default": { "logLevel": "warning" } }',
  '  }',
  '}',
].join('\n')

const PACKAGE_JSON = '{"name":"@example/namespace-members","version":"1.0.0","types":"dist/index.d.ts"}\n'
const TSCONFIG_BASE = `{
  "compilerOptions": {
    "target": "esnext",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "declaration": true,
    "skipLibCheck": false
  }
}
`
const TSCONFIG = '{"extends":"../tsconfig.base.json","include":["dist"]}\n'

const writeProjectFiles = (fixturesRoot: string): void => {
  writeFileSync(join(fixturesRoot, 'tsconfig.base.json'), TSCONFIG_BASE)
  readdirSync(fixturesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .forEach((entry) => {
      const folder = join(fixturesRoot, entry.name)
      writeFileSync(join(folder, 'package.json'), PACKAGE_JSON)
      writeFileSync(join(folder, 'tsconfig.json'), TSCONFIG)
    })
}

const copyFixtures = (): { readonly root: string; readonly fixturesRoot: string } => {
  const root = mkdtempSync(join(tmpdir(), 'api-extractor-next-namespace-'))
  const fixturesRoot = join(root, 'namespace-members')
  cpSync(FIXTURE_ROOT, fixturesRoot, { recursive: true })
  writeProjectFiles(fixturesRoot)
  return { root, fixturesRoot }
}

const microsoftReportOf = (projectFolder: string): string => {
  mkdirSync(join(projectFolder, 'microsoft'), { recursive: true })
  const configPath = join(projectFolder, 'api-extractor.json')
  writeFileSync(configPath, configTextOf(projectFolder))
  const config = ExtractorConfig.loadFileAndPrepare(configPath)
  const result = Extractor.invoke(config, {
    localBuild: true,
    showVerboseMessages: false,
    messageCallback: () => undefined,
  })
  if (!result.succeeded) throw new Error('Microsoft API Extractor failed on the namespace fixture')
  return readFileSync(join(projectFolder, 'microsoft', 'report.api.md'), 'utf8')
}

const ourReportOf = (projectFolder: string) =>
  extractReport({
    projectFolder,
    entryPoint: 'dist/index.d.ts',
    tsconfigFilePath: 'tsconfig.json',
    packageName: PACKAGE_NAME,
  })

const missingCheck = (label: string, condition: boolean): ReadonlyArray<string> =>
  condition ? [] : [label]

const basicChecks = (input: {
  readonly ours: string
  readonly microsoft: string
}): ReadonlyArray<string> => [
  ...missingCheck('ours has the namespace list', input.ours.includes('export namespace X {')),
  ...missingCheck('ours has the namespace export list', input.ours.includes('export { A, B };')),
  ...missingCheck('ours has member A declaration', input.ours.includes('interface A {')),
  ...missingCheck('ours has member B declaration', input.ours.includes('interface B {')),
  ...missingCheck('microsoft has the namespace export list', input.microsoft.includes('export { A, B };')),
  ...missingCheck('microsoft omits member A declaration', !input.microsoft.includes('interface A {')),
  ...missingCheck('microsoft omits member B declaration', !input.microsoft.includes('interface B {')),
]

const changedChecks = (input: {
  readonly oursBefore: string
  readonly oursAfter: string
  readonly microsoftBefore: string
  readonly microsoftAfter: string
}): ReadonlyArray<string> => [
  ...missingCheck('our report changes when the field type changes', input.oursBefore !== input.oursAfter),
  ...missingCheck('our changed report has the new field type', input.oursAfter.includes('value: string;')),
  ...missingCheck('microsoft report stays equal when the field type changes', input.microsoftBefore === input.microsoftAfter),
]

export const namespaceMemberMismatchesOf = (
  name: 'basic' | 'changed',
): Effect.Effect<ReadonlyArray<string>, CompilerFailure, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const { root, fixturesRoot } = copyFixtures()
    try {
      const basicFolder = join(fixturesRoot, 'basic')
      const changedFolder = join(fixturesRoot, 'changed')
      const basic = yield* ourReportOf(basicFolder)
      const changed = yield* ourReportOf(changedFolder)
      const microsoftBasic = microsoftReportOf(basicFolder)
      const microsoftChanged = microsoftReportOf(changedFolder)
      const checks = name === 'basic'
        ? basicChecks({ ours: basic.reportText, microsoft: microsoftBasic })
        : changedChecks({
          oursBefore: basic.reportText,
          oursAfter: changed.reportText,
          microsoftBefore: microsoftBasic,
          microsoftAfter: microsoftChanged,
        })
      return checks
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
