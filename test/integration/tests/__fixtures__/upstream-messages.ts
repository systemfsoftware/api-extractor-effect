import { Extractor, ExtractorConfig, type ExtractorMessage } from '@microsoft/api-extractor'
import { type FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect, FileSystem, Order, Path } from 'effect'
import { jsonText } from './json-text.js'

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

const writtenFiles = (
  fileSystem: FileSystem.FileSystem,
  path: Path.Path,
  root: string,
  declarations: FrontEnd.Declarations,
) =>
  Effect.forEach(declarations.files, (file) => {
    const target = path.join(root, file.path)
    return Effect.andThen(
      fileSystem.makeDirectory(path.dirname(target), { recursive: true }),
      fileSystem.writeFileString(target, file.text),
    )
  })

const runExtractor = (path: Path.Path, root: string, entry: string, apiReport: boolean, dtsRollup: boolean): ReadonlyArray<ReadonlyArray<string>> => {
  const messages: Array<ExtractorMessage> = []
  const config = ExtractorConfig.prepare({
    configObject: {
      projectFolder: root,
      mainEntryPointFilePath: path.join(root, entry),
      compiler: { tsconfigFilePath: path.join(root, 'tsconfig.json') },
      apiReport: apiReport
        ? { enabled: true, reportFileName: 'report.api.md', reportFolder: path.join(root, 'out'), reportTempFolder: path.join(root, 'temp') }
        : { enabled: false },
      docModel: { enabled: false },
      dtsRollup: dtsRollup ? { enabled: true, untrimmedFilePath: path.join(root, 'out', 'fixture.d.ts') } : { enabled: false },
    },
    configObjectFullPath: path.join(root, 'api-extractor.json'),
    packageJsonFullPath: path.join(root, 'package.json'),
  })
  Extractor.invoke(config, {
    messageCallback: (message: ExtractorMessage) => void messages.push(message),
    localBuild: true,
    showVerboseMessages: false,
    showDiagnostics: false,
  })
  return messages.flatMap(subjectOf)
}

export const upstreamPairs = (request: { readonly declarations: FrontEnd.Declarations; readonly apiReport: boolean; readonly dtsRollup: boolean }) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { declarations, apiReport, dtsRollup } = request
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const packageRoot = yield* path.fromFileUrl(new URL('../../', import.meta.url))
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'upstream-messages-' })
      yield* fileSystem.symlink(path.join(packageRoot, 'node_modules'), path.join(root, 'node_modules'))
      yield* fileSystem.makeDirectory(path.join(root, 'out'), { recursive: true })
      if (apiReport) yield* fileSystem.makeDirectory(path.join(root, 'temp'), { recursive: true })
      yield* fileSystem.writeFileString(path.join(root, 'package.json'), jsonText({ name: declarations.package.name, version: declarations.package.version }))
      yield* fileSystem.writeFileString(path.join(root, 'tsconfig.json'), jsonText(TSCONFIG))
      yield* writtenFiles(fileSystem, path, root, declarations)
      return yield* Effect.sync(() =>
        sortedPairs(runExtractor(path, root, declarations.entryPoints[0]?.declarationFile ?? 'index.d.ts', apiReport, dtsRollup)),
      )
    }),
  )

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
