import { Array as Arr, Effect, FileSystem, Layer, Match, Option, Path, Predicate, Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { CompilerOverride, PackageSource, SourceEntryPoint } from '../front-end/declarations.schema.ts'
import { type ManifestRejected, NoSourceEntry } from '../front-end/front-end-error.schema.ts'
import { readPackage } from '../front-end/read-package.ts'
import { ApiExtractorFile, type ReleaseTagName, type ReportVariantKind } from './api-extractor-file.schema.ts'
import { extendsPathOf, nearestWith, type Platform, readJson, rejected } from './config-file.ts'
import { DEFAULTS, NO_CONFIG, mergeJson, resolveConfigPaths, type Json, type JsonObject, isJsonObject, stringAt, valueAt } from './config-merge.ts'
import { ConfigRejected } from './extraction-input-error.schema.ts'
import { ExtractionInput, type ExtractionSpec, type MessageSettings, type ReportVariant, type RollupSettings } from './extraction-input.service.ts'
import { TSDOC_FILE_NAME, tsdocConfigurationOf } from './tsdoc-configuration.ts'

const CONFIG_FILE_NAME = 'api-extractor.json'
const REPORT_SUFFIX = '.api.md'
const TSDOC_METADATA_FILE_NAME = 'tsdoc-metadata.json'
const DEFAULTS_LABEL = 'the extractor defaults'
const DEFAULT_REPORT_VARIANTS: ReadonlyArray<ReportVariantKind> = ['complete']
const DEFAULT_RELEASE_TAGS_TO_TRIM: ReadonlyArray<ReleaseTagName> = ['@internal']
const PROJECT_FOLDER_TOKEN = '<projectFolder>'
const LOOKUP_TOKEN = '<lookup>'
const UNKNOWN_PACKAGE = 'unknown-package'

const DEFAULT_TAGS_TO_REPORT: JsonObject = {
  '@sealed': true,
  '@virtual': true,
  '@override': true,
  '@eventProperty': true,
  '@deprecated': true,
}

const warning = { logLevel: 'warning' } as const

type LoadError = ConfigRejected | ManifestRejected | NoSourceEntry | PlatformError

type ChainEntry = { readonly file: string; readonly json: JsonObject }
type ChainStep = { readonly _tag: 'End' } | { readonly _tag: 'Next'; readonly file: string }

type TokenContext = { readonly projectFolder: string; readonly packageName: string; readonly unscopedPackageName: string }

const unscopedNameOf = (packageName: string): string => packageName.replace(/^@[^/]+\//, '')

const tokensOf = (projectFolder: string, packageName: string): TokenContext => ({
  projectFolder,
  packageName,
  unscopedPackageName: unscopedNameOf(packageName),
})

const nextStepOf = (path: Path.Path) => (current: string, json: JsonObject): Effect.Effect<ChainStep, ConfigRejected | PlatformError, Platform> =>
  Option.match(Option.filter(stringAt(json, 'extends'), (specifier) => specifier !== ''), {
    onNone: () => Effect.succeed<ChainStep>({ _tag: 'End' }),
    onSome: (specifier) => Effect.map(extendsPathOf(path, current, specifier), (file): ChainStep => ({ _tag: 'Next', file })),
  })

const chainVisit = (path: Path.Path) => (visited: ReadonlyArray<string>) => (current: string): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const json = yield* readJson(current)
    const step = yield* nextStepOf(path)(current, json)
    return yield* Match.value(step).pipe(
      Match.tag('End', (): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> => Effect.succeed([{ file: current, json }])),
      Match.tag('Next', ({ file }): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> =>
        Option.match(Option.liftPredicate(file, (next) => !visited.includes(next)), {
          onNone: () => Effect.fail(rejected(file, `the "extends" chain is a cycle: "${current}" extends "${file}", which is already in the chain`)),
          onSome: (next) => Effect.map(chainVisit(path)([...visited, current])(next), (rest) => [{ file: current, json }, ...rest]),
        })),
      Match.exhaustive,
    )
  })

const chainOf = (configFile: string): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> =>
  Effect.flatMap(Path.Path, (path) => chainVisit(path)([])(path.resolve(configFile)))

type PackageFields = { readonly name: string; readonly version: string; readonly manifest: JsonObject }

const parseManifest = (manifestFile: string, text: string): Effect.Effect<JsonObject, ConfigRejected> =>
  Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown))(text).pipe(
    Effect.catchTag('SchemaError', () => Effect.fail(rejected(manifestFile, 'the manifest is not JSON'))),
    Effect.filterOrFail(isJsonObject, () => rejected(manifestFile, 'the manifest does not hold a JSON object')),
  )

const manifestOf = (packageFolder: string): Effect.Effect<PackageFields, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const fileSystem = yield* FileSystem.FileSystem
    const manifestFile = path.join(packageFolder, 'package.json')
    const text = yield* Effect.option(fileSystem.readFileString(manifestFile))
    const json = yield* Option.match(text, {
      onNone: () => Effect.succeed<JsonObject>({}),
      onSome: (content) => parseManifest(manifestFile, content),
    })
    return {
      name: Option.getOrElse(stringAt(json, 'name'), () => UNKNOWN_PACKAGE),
      version: Option.getOrElse(stringAt(json, 'version'), () => '0.0.0'),
      manifest: json,
    }
  })

const packageExpanded = (tokens: TokenContext) => (value: string): string =>
  value.trim().replaceAll('<unscopedPackageName>', tokens.unscopedPackageName).replaceAll('<packageName>', tokens.packageName)

const folderExpanded = (tokens: TokenContext) => (value: string): string =>
  value.startsWith(PROJECT_FOLDER_TOKEN) ? `${tokens.projectFolder}${value.slice(PROJECT_FOLDER_TOKEN.length)}` : value

const misplacedProjectFolder = (value: string): boolean => value.includes(PROJECT_FOLDER_TOKEN)

const misplacedLookup = (value: string): boolean => value.includes(LOOKUP_TOKEN)

const unrecognizedToken = (value: string): Option.Option<string> => Option.fromNullishOr(/<[^<>]*>/.exec(value)?.[0])

const unrecognizedFailure = (fieldName: string) => (token: string): Effect.Effect<string, ConfigRejected> =>
  Effect.fail(rejected(fieldName, `the value contains the unrecognized token "${token}"`))

const checkedExpansion = (tokens: TokenContext, fieldName: string) => (value: string): Effect.Effect<string, ConfigRejected> =>
  Effect.succeed(folderExpanded(tokens)(packageExpanded(tokens)(value))).pipe(
    Effect.filterOrFail((expanded) => !misplacedProjectFolder(expanded), () => rejected(fieldName, 'the "<projectFolder>" token must appear at the start of the value')),
    Effect.filterOrFail((expanded) => !misplacedLookup(expanded), () => rejected(fieldName, 'the "<lookup>" token is not valid here')),
    Effect.flatMap((expanded) => Option.match(unrecognizedToken(expanded), { onNone: () => Effect.succeed(expanded), onSome: unrecognizedFailure(fieldName) })),
  )

const resolvePathWithTokens = (path: Path.Path, tokens: TokenContext) => (fieldName: string) => (value: string): Effect.Effect<string, ConfigRejected> =>
  Effect.map(checkedExpansion(tokens, fieldName)(value), (expanded) => (expanded === '' ? '' : path.resolve(tokens.projectFolder, expanded)))

const projectFolderOf = (path: Path.Path) => (setting: string, configFile: string, configFolder: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const tokenless = setting.trim() !== LOOKUP_TOKEN
    if (tokenless) {
      const folder = path.resolve(setting)
      return (yield* fileSystem.exists(folder)) ? folder : yield* rejected(configFile, `the "projectFolder" path does not exist: ${folder}`)
    }
    const found = yield* nearestWith(path, configFolder, 'tsconfig.json')
    return yield* Effect.fromOption(Option.fromNullishOr(found), () =>
      rejected(configFile, 'the "projectFolder" setting uses the "<lookup>" token, but no tsconfig.json was found in that folder or a parent'),
    )
  })

const reportFileNameBaseOf = (reportFileName: string): string =>
  Option.getOrElse(
    Option.filter(Option.some(reportFileName), (name) => !name.includes('/') && !name.includes('\\')),
    () => reportFileName,
  ).replace(new RegExp(`${REPORT_SUFFIX}$`), '')

const variantFileName = (tokens: TokenContext, base: string) => (kind: ReportVariantKind): Effect.Effect<ReportVariant, ConfigRejected> =>
  Effect.map(checkedExpansion(tokens, 'reportFileName')(`${base}${kind === 'complete' ? '' : `.${kind}`}${REPORT_SUFFIX}`), (fileName) => ({ kind, fileName }))

const orProjectFolder = (tokens: TokenContext) => (value: string): string => (value === '' ? tokens.projectFolder : value)

const tagsToReport = (section: Option.Option<{ readonly [tag: string]: boolean }>): ReadonlyArray<string> =>
  Option.match(section, {
    onNone: () => [],
    onSome: (tags) =>
      Object.entries(Object.assign({}, DEFAULT_TAGS_TO_REPORT, tags))
        .filter(([, enabled]) => enabled)
        .map(([tag]) => tag),
  })

const apiReportOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext) =>
  Effect.gen(function* () {
    const section = file.apiReport
    const fileNameBase = reportFileNameBaseOf(section?.reportFileName ?? '<unscopedPackageName>.api.md')
    const reportFolder = yield* resolvePathWithTokens(path, tokens)('reportFolder')(section?.reportFolder ?? PROJECT_FOLDER_TOKEN)
    const reportTempFolder = yield* resolvePathWithTokens(path, tokens)('reportTempFolder')(section?.reportTempFolder ?? PROJECT_FOLDER_TOKEN)
    return {
      enabled: section?.enabled === true,
      variants: yield* Effect.forEach(section?.reportVariants ?? DEFAULT_REPORT_VARIANTS, variantFileName(tokens, fileNameBase), { concurrency: 1 }),
      reportFolder: orProjectFolder(tokens)(reportFolder),
      reportTempFolder: orProjectFolder(tokens)(reportTempFolder),
      includeForgottenExports: section?.includeForgottenExports === true,
      tagsToReport: tagsToReport(Option.map(Option.fromNullishOr(section), (present) => present.tagsToReport ?? {})),
    }
  })

const dirnameOf = (value: string): string => {
  const slash = value.lastIndexOf('/')
  return slash < 0 ? '.' : value.slice(0, slash)
}

const firstStringOf = (value: Json | undefined): Option.Option<string> => Option.filter(Option.fromNullishOr(value), Predicate.isString)

const typesPathOf = (value: Option.Option<Json>): Option.Option<string> =>
  Option.match(value, {
    onNone: () => Option.none(),
    onSome: (present) =>
      Match.value(present).pipe(
        Match.when(Predicate.isString, (text: string) => Option.some(text)),
        Match.when(isJsonObject, (object) => Option.flatMap(valueAt(object, 'types'), (nested) => typesPathOf(Option.some(nested)))),
        Match.when(Array.isArray, (items) => firstStringOf(items[0])),
        Match.orElse(() => Option.none()),
      ),
  })

const rootExportOf = (exports: JsonObject): Option.Option<Json> => Option.orElse(valueAt(exports, '.'), () => valueAt(exports, '*'))

const exportsTypesPath = (exports: Json): Option.Option<string> =>
  Match.value(exports).pipe(
    Match.when(Predicate.isString, (text: string) => Option.some(text)),
    Match.when(isJsonObject, (object) => Option.flatMap(rootExportOf(object), (root) => typesPathOf(Option.some(root)))),
    Match.when(Array.isArray, (items) => firstStringOf(items[0])),
    Match.orElse(() => Option.none()),
  )

const minimumVersionOfRange = (range: string): Option.Option<ReadonlyArray<number>> =>
  Option.match(Option.fromNullishOr(/^(?:\^|~|>=)?\s*v?(\d+)\.(\d+)\.(\d+)/.exec(range.trim())), {
    onNone: () => (['*', '', 'latest'].includes(range.trim()) ? Option.some([0, 0, 0] as ReadonlyArray<number>) : Option.none()),
    onSome: (match) => Option.some([Number(match[1]), Number(match[2]), Number(match[3])] as ReadonlyArray<number>),
  })

const compareVersions = (left: ReadonlyArray<number>, right: ReadonlyArray<number>): number => {
  const differences = Array.from({ length: Math.max(left.length, right.length) }, (_, index) => (left[index] ?? 0) - (right[index] ?? 0))
  return differences.find((difference) => difference !== 0) ?? 0
}

type VersionedEntry = { readonly version: ReadonlyArray<number>; readonly path: string }

const higherOf = (best: VersionedEntry) => (entry: VersionedEntry): VersionedEntry => (compareVersions(entry.version, best.version) > 0 ? entry : best)

const highestVersionOf = (entries: ReadonlyArray<VersionedEntry>): Option.Option<VersionedEntry> =>
  entries.reduce<Option.Option<VersionedEntry>>(
    (best, entry) => Option.match(best, { onNone: () => Option.some(entry), onSome: (current) => Option.some(higherOf(current)(entry)) }),
    Option.none(),
  )

const versionedEntries = (versions: JsonObject): ReadonlyArray<VersionedEntry> =>
  Object.entries(versions).flatMap(([range, paths]) =>
    Option.toArray(Option.flatMap(minimumVersionOfRange(range), (version) => Option.map(entryPathOf(paths), (path) => ({ version, path })))),
  )

const entryPathOf = (paths: Json): Option.Option<string> =>
  Option.flatMap(Option.filter(Option.fromNullishOr(paths), isJsonObject), (object) =>
    Option.orElse(Option.flatMap(valueAt(object, '.'), firstStringOf), () => Option.flatMap(valueAt(object, '*'), firstStringOf)),
  )

const typesVersionsPathOf = (typesVersions: Json | undefined): Option.Option<string> =>
  Option.flatMap(Option.filter(Option.fromNullishOr(typesVersions), isJsonObject), (versions) =>
    Option.map(highestVersionOf(versionedEntries(versions)), (best) => best.path),
  )

const TSDOC_METADATA_HINTS: ReadonlyArray<(manifest: JsonObject) => Option.Option<string>> = [
  (manifest) => stringAt(manifest, 'tsdocMetadata'),
  (manifest) => Option.flatMap(valueAt(manifest, 'exports'), exportsTypesPath),
  (manifest) => typesVersionsPathOf(Option.getOrUndefined(valueAt(manifest, 'typesVersions'))),
  (manifest) => Option.orElse(stringAt(manifest, 'types'), () => stringAt(manifest, 'typings')),
  (manifest) => stringAt(manifest, 'main'),
]

const tsdocMetadataHintOf = (manifest: JsonObject): string =>
  Option.getOrElse(Option.flatMap(Arr.findFirst(TSDOC_METADATA_HINTS, (hint) => Option.isSome(hint(manifest))), (hint) => hint(manifest)), () => TSDOC_METADATA_FILE_NAME)

const metadataPathFor = (path: Path.Path) => (packageFolder: string, manifest: JsonObject): string =>
  path.resolve(packageFolder, `${dirnameOf(tsdocMetadataHintOf(manifest))}/${TSDOC_METADATA_FILE_NAME}`)

const tsdocMetadataPathOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext, packageFolder: string, manifest: JsonObject) =>
  Effect.gen(function* () {
    const section = file.tsdocMetadata
    const setting = section?.tsdocMetadataFilePath ?? ''
    if (section?.enabled !== true) return ''
    if (setting.trim() === LOOKUP_TOKEN) return metadataPathFor(path)(packageFolder, manifest)
    return yield* resolvePathWithTokens(path, tokens)('tsdocMetadataFilePath')(setting)
  })

const compilerOverrideOf = (file: ApiExtractorFile, packageFolder: string, rootFiles: ReadonlyArray<string>): Option.Option<CompilerOverride> =>
  Option.map(Option.fromNullishOr(file.compiler?.overrideTsconfig), (tsconfig) => ({ tsconfig, configDirectory: packageFolder, rootFiles }))

const overrideFields = (file: ApiExtractorFile, packageFolder: string, rootFiles: ReadonlyArray<string>): { readonly compilerOverride?: CompilerOverride } =>
  Option.match(compilerOverrideOf(file, packageFolder, rootFiles), {
    onNone: () => ({}),
    onSome: (override) => ({ compilerOverride: override }),
  })

type Sourced = { readonly source: PackageSource; readonly entryPointsFromExports: boolean }

type SourceSettings = {
  readonly path: Path.Path
  readonly file: ApiExtractorFile
  readonly tokens: TokenContext
  readonly packageFolder: string
  readonly version: string
  readonly workspaceRoot: string
  readonly tsconfigPath: string
}

const exportsSourced = (settings: SourceSettings): Effect.Effect<Sourced, ManifestRejected | NoSourceEntry | PlatformError, Platform> =>
  Effect.gen(function* () {
    const { path, file, tokens, packageFolder, workspaceRoot, tsconfigPath } = settings
    const exportsSource = yield* readPackage({ packageRoot: packageFolder })
    const rootFiles = exportsSource.entryPoints.map((entry) => path.resolve(packageFolder, entry.sourceFile))
    const source: PackageSource = Object.assign({}, exportsSource, {
      name: tokens.packageName,
      workspaceRoot,
      tsconfigPath,
    }, overrideFields(file, packageFolder, rootFiles))
    return { source, entryPointsFromExports: true }
  })

const configuredSourced = (settings: SourceSettings, entryFile: string): Sourced => {
  const { path, file, tokens, packageFolder, version, workspaceRoot, tsconfigPath } = settings
  const entryPoints: ReadonlyArray<SourceEntryPoint> = [{ exportPath: '.', sourceFile: path.relative(packageFolder, entryFile).split(path.sep).join('/') }]
  const source: PackageSource = Object.assign(
    { name: tokens.packageName, version, packageRoot: packageFolder, workspaceRoot, tsconfigPath, entryPoints },
    overrideFields(file, packageFolder, [entryFile]),
  )
  return { source, entryPointsFromExports: false }
}

const configuredEntryOf = (settings: SourceSettings, mainEntryPointFilePath: string) =>
  Effect.gen(function* () {
    const { path, tokens } = settings
    const fileSystem = yield* FileSystem.FileSystem
    const entryFile = yield* resolvePathWithTokens(path, tokens)('mainEntryPointFilePath')(mainEntryPointFilePath)
    const exists = yield* fileSystem.exists(entryFile)
    return yield* Option.match(Option.liftPredicate(entryFile, () => exists), {
      onNone: () => Effect.fail(rejected(entryFile, 'the "mainEntryPointFilePath" path does not exist')),
      onSome: (present) => Effect.succeed(present),
    })
  })

const sourceOf = (settings: SourceSettings): Effect.Effect<Sourced, LoadError, Platform> =>
  Effect.gen(function* () {
    const { path, file, tokens, packageFolder } = settings
    const workspaceRoot = (yield* nearestWith(path, packageFolder, 'pnpm-workspace.yaml')) ?? packageFolder
    const tsconfigPath = yield* resolvePathWithTokens(path, tokens)('tsconfigFilePath')(file.compiler?.tsconfigFilePath ?? `${PROJECT_FOLDER_TOKEN}/tsconfig.json`)
    const scope = { ...settings, workspaceRoot, tsconfigPath }
    const main = Option.fromNullishOr(file.mainEntryPointFilePath)
    return yield* Option.match(main, {
      onNone: () => exportsSourced(scope),
      onSome: (entry) => Effect.map(configuredEntryOf(scope, entry), (entryFile) => configuredSourced(scope, entryFile)),
    })
  })

const mergeLayers = (base: JsonObject, override: JsonObject): JsonObject =>
  Option.getOrElse(
    Option.flatMap(mergeJson(Option.some(base), Option.some(override)), (merged) => Option.filter(Option.some(merged), isJsonObject)),
    () => base,
  )

const mergedEntry = (path: Path.Path) => (merged: JsonObject, entry: ChainEntry): JsonObject => {
  const resolved = resolveConfigPaths(path, path.dirname(entry.file))(entry.json)
  return mergeLayers(merged, resolved)
}

const mergeChain = (path: Path.Path) => (entries: ReadonlyArray<ChainEntry>): JsonObject =>
  entries
    .slice()
    .reverse()
    .reduce<JsonObject>((merged, entry) => mergedEntry(path)(merged, entry), DEFAULTS)

const decodeConfig = (configFile: string, json: JsonObject): Effect.Effect<ApiExtractorFile, ConfigRejected> =>
  Schema.decodeEffect(ApiExtractorFile, { onExcessProperty: 'error' })(json).pipe(Effect.catchTag('SchemaError', (error) => Effect.fail(rejected(configFile, error.message))))

const messagesOf = (file: ApiExtractorFile): MessageSettings => ({
  compiler: file.messages?.compilerMessageReporting ?? { default: warning },
  extractor: file.messages?.extractorMessageReporting ?? { default: warning },
  tsdoc: file.messages?.tsdocMessageReporting ?? { default: warning },
})

const rollupOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext): Effect.Effect<RollupSettings, ConfigRejected> =>
  Effect.gen(function* () {
    const section = file.dtsRollup
    const resolve = resolvePathWithTokens(path, tokens)
    return {
      enabled: section?.enabled === true,
      untrimmedFilePath: yield* resolve('untrimmedFilePath')(section?.untrimmedFilePath ?? ''),
      alphaTrimmedFilePath: yield* resolve('alphaTrimmedFilePath')(section?.alphaTrimmedFilePath ?? ''),
      betaTrimmedFilePath: yield* resolve('betaTrimmedFilePath')(section?.betaTrimmedFilePath ?? ''),
      publicTrimmedFilePath: yield* resolve('publicTrimmedFilePath')(section?.publicTrimmedFilePath ?? ''),
      omitTrimmingComments: section?.omitTrimmingComments === true,
    }
  })

const docModelOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext) =>
  Effect.gen(function* () {
    const section = file.docModel
    return {
      enabled: section?.enabled === true,
      apiJsonFilePath: yield* resolvePathWithTokens(path, tokens)('apiJsonFilePath')(section?.apiJsonFilePath ?? ''),
      includeForgottenExports: section?.includeForgottenExports === true,
      projectFolderUrl: section?.projectFolderUrl ?? '',
      releaseTagsToTrim: section?.releaseTagsToTrim ?? DEFAULT_RELEASE_TAGS_TO_TRIM,
    }
  })

const tsdocFileOf = (path: Path.Path, projectFolder: string): Effect.Effect<Option.Option<string>, PlatformError, Platform> =>
  Effect.map(nearestWith(path, projectFolder, TSDOC_FILE_NAME), (folder) =>
    Option.map(Option.fromNullishOr(folder), (present) => path.join(present, TSDOC_FILE_NAME)),
  )

const loadWith = (path: Path.Path) => (json: JsonObject, configFile: string, configFolder: string): Effect.Effect<ExtractionSpec, LoadError, Platform> =>
  Effect.gen(function* () {
    const file = yield* decodeConfig(configFile, json)
    const projectFolder = yield* projectFolderOf(path)(file.projectFolder ?? LOOKUP_TOKEN, configFile, configFolder)
    const packageFolder = Option.getOrElse(Option.fromNullishOr(yield* nearestWith(path, projectFolder, 'package.json')), () => projectFolder)
    const { name, version, manifest } = yield* manifestOf(packageFolder)
    const tokens = tokensOf(projectFolder, name)
    const settings: SourceSettings = { path, file, tokens, packageFolder, version, workspaceRoot: packageFolder, tsconfigPath: '' }
    const { source, entryPointsFromExports } = yield* sourceOf(settings)
    const tsdocMetadataFilePath = yield* tsdocMetadataPathOf(path, file, tokens, packageFolder, manifest)
    return {
      configFile,
      projectFolder,
      packageFolder,
      packageName: name,
      unscopedPackageName: tokens.unscopedPackageName,
      packageVersion: version,
      entryPointsFromExports,
      source,
      bundledPackages: file.bundledPackages ?? [],
      newlineKind: file.newlineKind ?? 'crlf',
      enumMemberOrder: file.enumMemberOrder ?? 'by-name',
      testMode: file.testMode === true,
      apiReport: yield* apiReportOf(path, file, tokens),
      docModel: yield* docModelOf(path, file, tokens),
      dtsRollup: yield* rollupOf(path, file, tokens),
      tsdocMetadata: { enabled: tsdocMetadataFilePath !== '', tsdocMetadataFilePath },
      messages: messagesOf(file),
      tsdocConfiguration: yield* tsdocConfigurationOf(path, yield* tsdocFileOf(path, projectFolder)),
    }
  })

export const layer: Layer.Layer<ExtractionInput, never, Platform> = Layer.effect(
  ExtractionInput,
  Effect.succeed({
    load: (request) =>
      Effect.gen(function* () {
        const path = yield* Path.Path
        const fileSystem = yield* FileSystem.FileSystem
        const configFile = path.resolve(request.configFile ?? path.join(request.folder, CONFIG_FILE_NAME))
        const configured = yield* fileSystem.exists(configFile)
        if (!configured) return yield* loadWith(path)(NO_CONFIG, DEFAULTS_LABEL, path.resolve(request.folder))
        const entries = yield* chainOf(configFile)
        return yield* loadWith(path)(mergeChain(path)(entries), configFile, path.dirname(configFile))
      }),
  }),
)
