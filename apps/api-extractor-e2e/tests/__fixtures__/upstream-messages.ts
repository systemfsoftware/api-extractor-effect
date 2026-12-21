import { Extractor, ExtractorConfig, type ExtractorMessage } from '@microsoft/api-extractor'
import { type FrontEnd } from '@systemfsoftware/api-extractor'
import { Order } from 'effect'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { jsonText } from './json-text.js'

const packageRoot = fileURLToPath(new URL('../../', import.meta.url))

export const COUNT_ONLY_MESSAGE_IDS: ReadonlyArray<string> = [
  'ae-different-release-tags',
  'ae-extra-release-tag',
  'ae-misplaced-package-tag',
  'ae-unresolved-inheritdoc-base',
  'ae-wrong-input-file-type',
]

const TSCONFIG = {
  compilerOptions: {
    target: 'esnext',
    module: 'esnext',
    moduleResolution: 'bundler',
    strict: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    noEmit: true,
  },
}

const ENTRY_POINT_IN_TEXT = /\bentry point (\S+)/

const firstQuoted = (text: string): string => {
  const match = /"([^"]*)"/.exec(text)
  return match === null ? '' : match[1] ?? ''
}

const lastQuoted = (text: string): string => {
  const matches = [...text.matchAll(/"([^"]*)"/g)]
  const last = matches.at(-1)
  return last === undefined ? '' : last[1] ?? ''
}

const firstMatched = (pattern: RegExp, text: string): string => {
  const match = pattern.exec(text)
  return match === null ? '' : match[1] ?? ''
}

const entryPointOf = (message: ExtractorMessage): string =>
  message.messageId === 'ae-forgotten-export' ? firstMatched(ENTRY_POINT_IN_TEXT, message.text) : ''

export type UpstreamRow = readonly [string, string, string, string]

const isAnalysisMessage = (message: ExtractorMessage): boolean => message.messageId.startsWith('ae-')

const subjectOf = (message: ExtractorMessage): ReadonlyArray<ReadonlyArray<string>> => {
  const quoted =
    message.messageId === 'ae-unresolved-link' || message.messageId === 'ae-unresolved-inheritdoc-reference'
      ? lastQuoted(message.text)
      : firstQuoted(message.text)
  return isAnalysisMessage(message)
    ? [[message.messageId, COUNT_ONLY_MESSAGE_IDS.includes(message.messageId) ? '' : quoted, entryPointOf(message), message.text]]
    : []
}

const sortedPairs = (pairs: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<UpstreamRow> =>
  pairs
    .map(([messageId, symbol, entryPoint, text]) => [messageId ?? '', symbol ?? '', entryPoint ?? '', text ?? ''] as const)
    .sort((left, right) => Order.String(left.join('\u0000'), right.join('\u0000')))

const writtenFiles = (root: string, declarations: FrontEnd.Declarations): void => {
  for (const file of declarations.files) {
    const target = join(root, file.path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, file.text)
  }
}

const runExtractor = (root: string, entry: string, apiReport: boolean, dtsRollup: boolean): ReadonlyArray<ReadonlyArray<string>> => {
  const messages: Array<ExtractorMessage> = []
  const config = ExtractorConfig.prepare({
    configObject: {
      projectFolder: root,
      mainEntryPointFilePath: join(root, entry),
      compiler: { tsconfigFilePath: join(root, 'tsconfig.json') },
      apiReport: apiReport
        ? { enabled: true, reportFileName: 'report.api.md', reportFolder: join(root, 'out'), reportTempFolder: join(root, 'temp') }
        : { enabled: false },
      docModel: { enabled: false },
      dtsRollup: dtsRollup ? { enabled: true, untrimmedFilePath: join(root, 'out', 'fixture.d.ts') } : { enabled: false },
    },
    configObjectFullPath: join(root, 'api-extractor.json'),
    packageJsonFullPath: join(root, 'package.json'),
  })
  Extractor.invoke(config, {
    messageCallback: (message: ExtractorMessage) => void messages.push(message),
    localBuild: true,
    showVerboseMessages: false,
    showDiagnostics: false,
  })
  return messages.flatMap(subjectOf)
}

export const upstreamPairs = (request: { readonly declarations: FrontEnd.Declarations; readonly apiReport: boolean; readonly dtsRollup: boolean }): ReadonlyArray<UpstreamRow> => {
  const { declarations, apiReport, dtsRollup } = request
  const root = mkdtempSync(join(tmpdir(), 'upstream-messages-'))
  try {
    symlinkSync(join(packageRoot, 'node_modules'), join(root, 'node_modules'), 'dir')
    mkdirSync(join(root, 'out'), { recursive: true })
    if (apiReport) mkdirSync(join(root, 'temp'), { recursive: true })
    writeFileSync(join(root, 'package.json'), jsonText({ name: declarations.package.name, version: declarations.package.version }))
    writeFileSync(join(root, 'tsconfig.json'), jsonText(TSCONFIG))
    writtenFiles(root, declarations)
    return sortedPairs(runExtractor(root, declarations.entryPoints[0]?.declarationFile ?? 'index.d.ts', apiReport, dtsRollup))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

export type DeclarationRequest = {
  readonly entry: string
  readonly files: ReadonlyArray<ReadonlyArray<string>>
}

export const declarationsOf = (request: DeclarationRequest): FrontEnd.Declarations => ({
  producer: 'fixture',
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [{ exportPath: '.', declarationFile: request.entry }],
  files: request.files.map(([path, text]) => ({ path: path ?? '', text: text ?? '' })),
})
