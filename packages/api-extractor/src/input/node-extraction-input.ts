import { TSDocTagDefinition } from '@microsoft/tsdoc'
import { Array as Arr, Effect, FileSystem, Layer, Match, Option, Path, Predicate, Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { CompilerOverride, PackageSource, SourceEntryPoint } from '../front-end/declarations.schema.js'
import { type ManifestRejected, NoSourceEntry } from '../front-end/front-end-error.schema.js'
import { readPackage } from '../front-end/read-package.js'
import { ApiExtractorFile, type EnumMemberOrder, type NewlineKind, type ReleaseTagName, type ReportVariantKind } from './api-extractor-file.schema.js'
import { extendsPathOf, nearestWith, type Platform, readJson, rejected } from './config-file.js'
import { DEFAULTS, NO_CONFIG, isJsonArray, isJsonObject, mergeJson, resolveConfigPaths, stringAt, valueAt } from './config-merge.js'
import { ConfigRejected } from './extraction-input-error.schema.js'
import { ExtractionInput, type ExtractionSpec, type LoadExtractionInputRequest, type MessageSettings, type ReportVariant, type RollupSettings } from './extraction-input.service.js'
import { TSDOC_FILE_NAME, tsdocConfigurationOf } from './tsdoc-configuration.js'

type JsonObject = Schema.JsonObject

const CONFIG_FILE_NAME = 'api-extractor.json'
const REPORT_SUFFIX = '.api.md'
const TSDOC_METADATA_FILE_NAME = 'tsdoc-metadata.json'
const DEFAULTS_LABEL = 'the extractor defaults'
const DEFAULT_REPORT_VARIANTS: ReadonlyArray<ReportVariantKind> = ['complete']
const DEFAULT_RELEASE_TAGS_TO_TRIM: ReadonlyArray<ReleaseTagName> = ['@internal']
const DEFAULT_REPORT_FILE_NAME = '<unscopedPackageName>.api.md'
const PROJECT_FOLDER_TOKEN = '<projectFolder>'
const LOOKUP_TOKEN = '<lookup>'
const TS_CONFIG_LOOKUP = `${PROJECT_FOLDER_TOKEN}/tsconfig.json`
const UNKNOWN_PACKAGE = 'unknown-package'
const WILDCARD_VERSIONS: ReadonlyArray<string> = ['*', '', 'latest']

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

type TokenContext = { readonly projectFolder: string; readonly packageName: string; readonly unscopedPackageName: string }

type ReportSection = NonNullable<ApiExtractorFile['apiReport']>
type DocModelSection = NonNullable<ApiExtractorFile['docModel']>
type RollupSection = NonNullable<ApiExtractorFile['dtsRollup']>
type MetadataSection = NonNullable<ApiExtractorFile['tsdocMetadata']>
type MessagesSection = NonNullable<ApiExtractorFile['messages']>
type CompilerSection = NonNullable<ApiExtractorFile['compiler']>

const orDefault = <A,>(value: Option.Option<A>, fallback: A): A => Option.getOrElse(value, () => fallback)

const textIn = <A,>(section: Option.Option<A>) => (read: (present: A) => string | undefined): Option.Option<string> =>
  Option.flatMap(section, (present) => Option.fromNullishOr(read(present)))

const flagIn = <A,>(section: Option.Option<A>) => (read: (present: A) => boolean | undefined): boolean =>
  Option.exists(Option.flatMap(section, (present) => Option.fromNullishOr(read(present))), (value) => value === true)

const listIn = <A, B>(section: Option.Option<A>) => (read: (present: A) => ReadonlyArray<B> | undefined, fallback: ReadonlyArray<B>): ReadonlyArray<B> =>
  orDefault(Option.flatMap(section, (present) => Option.fromNullishOr(read(present))), fallback)

const tableIn = (section: Option.Option<MessagesSection>) =>
  (read: (present: MessagesSection) => MessageSettings['compiler'] | undefined): MessageSettings['compiler'] =>
    orDefault(Option.flatMap(section, (present) => Option.fromNullishOr(read(present))), { default: warning })

const unscopedNameOf = (packageName: string): string => packageName.replace(/^@[^/]+\//, '')

const tokensOf = (projectFolder: string, packageName: string): TokenContext => ({
  projectFolder,
  packageName,
  unscopedPackageName: unscopedNameOf(packageName),
})

const nextFileOf = (path: Path.Path) => (current: string, json: JsonObject): Effect.Effect<Option.Option<string>, ConfigRejected | PlatformError, Platform> =>
  Option.match(Option.filter(stringAt(json, 'extends'), (specifier) => specifier !== ''), {
    onNone: () => Effect.succeed<Option.Option<string>>(Option.none()),
    onSome: (specifier) => Effect.asSome(extendsPathOf(path, current, specifier)),
  })

const chainEntry = (file: string, json: JsonObject): ChainEntry => ({ file, json })

const chainVisit = (path: Path.Path) => (visited: ReadonlyArray<string>) => (current: string): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const json = yield* readJson(current)
    const next = yield* nextFileOf(path)(current, json)
    return yield* Option.match(next, {
      onNone: () => Effect.succeed([chainEntry(current, json)]),
      onSome: (file) => continueChain(path)(visited)(current, file, json),
    })
  })

const continueChain = (path: Path.Path) =>
  (visited: ReadonlyArray<string>) =>
  (current: string, file: string, json: JsonObject): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> =>
    Option.match(Option.liftPredicate(file, (next) => !visited.includes(next)), {
      onNone: () => Effect.fail(rejected(file, `the "extends" chain is a cycle: "${current}" extends "${file}", which is already in the chain`)),
      onSome: (next) => Effect.map(chainVisit(path)([...visited, current])(next), (rest) => [chainEntry(current, json), ...rest]),
    })

const chainOf = (configFile: string): Effect.Effect<ReadonlyArray<ChainEntry>, ConfigRejected | PlatformError, Platform> =>
  Effect.flatMap(Path.Path, (path) => chainVisit(path)([])(path.resolve(configFile)))

type PackageFields = { readonly name: string; readonly version: string; readonly manifest: JsonObject }

const parseManifest = (manifestFile: string, text: string): Effect.Effect<JsonObject, ConfigRejected> =>
  Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown))(text).pipe(
    Effect.catchTag('SchemaError', () => Effect.fail(rejected(manifestFile, 'the manifest is not JSON'))),
    Effect.filterOrFail(isJsonObject, () => rejected(manifestFile, 'the manifest does not hold a JSON object')),
  )

const manifestTextOf = (packageFolder: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const fileSystem = yield* FileSystem.FileSystem
    return yield* Effect.option(fileSystem.readFileString(path.join(packageFolder, 'package.json')))
  })

const manifestOf = (packageFolder: string): Effect.Effect<PackageFields, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const text = yield* manifestTextOf(packageFolder)
    const manifestFile = path.join(packageFolder, 'package.json')
    const json = yield* Option.match(text, {
      onNone: () => Effect.succeed<JsonObject>({}),
      onSome: (content) => parseManifest(manifestFile, content),
    })
    return {
      name: orDefault(stringAt(json, 'name'), UNKNOWN_PACKAGE),
      version: orDefault(stringAt(json, 'version'), '0.0.0'),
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

const tokenChecked = (fieldName: string) => (expanded: string): Effect.Effect<string, ConfigRejected> =>
  Option.match(unrecognizedToken(expanded), { onNone: () => Effect.succeed(expanded), onSome: unrecognizedFailure(fieldName) })

const checkedExpansion = (tokens: TokenContext, fieldName: string) => (value: string): Effect.Effect<string, ConfigRejected> =>
  Effect.succeed(folderExpanded(tokens)(packageExpanded(tokens)(value))).pipe(
    Effect.filterOrFail((expanded) => !misplacedProjectFolder(expanded), () => rejected(fieldName, 'the "<projectFolder>" token must appear at the start of the value')),
    Effect.filterOrFail((expanded) => !misplacedLookup(expanded), () => rejected(fieldName, 'the "<lookup>" token is not valid here')),
    Effect.flatMap(tokenChecked(fieldName)),
  )

const resolvedOrEmpty = (path: Path.Path) => (tokens: TokenContext) => (expanded: string): string =>
  expanded === '' ? '' : path.resolve(tokens.projectFolder, expanded)

const resolvePathWithTokens = (path: Path.Path, tokens: TokenContext) => (fieldName: string) => (value: string): Effect.Effect<string, ConfigRejected> =>
  Effect.map(checkedExpansion(tokens, fieldName)(value), resolvedOrEmpty(path)(tokens))

const tokenlessProjectFolder = (path: Path.Path) => (setting: string, configFile: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const folder = path.resolve(setting)
    return (yield* fileSystem.exists(folder)) ? folder : yield* rejected(configFile, `the "projectFolder" path does not exist: ${folder}`)
  })

const lookedUpProjectFolder = (path: Path.Path) => (configFile: string, configFolder: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const found = yield* nearestWith(path, configFolder, 'tsconfig.json')
    return yield* Effect.fromOption(Option.fromNullishOr(found), () =>
      rejected(configFile, 'the "projectFolder" setting uses the "<lookup>" token, but no tsconfig.json was found in that folder or a parent'),
    )
  })

const isLookupSetting = (setting: string): boolean => setting.trim() === LOOKUP_TOKEN

const projectFolderOf = (path: Path.Path) => (setting: string, configFile: string, configFolder: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
  isLookupSetting(setting) ? lookedUpProjectFolder(path)(configFile, configFolder) : tokenlessProjectFolder(path)(setting, configFile)

const reportFileNameBaseOf = (reportFileName: string): string =>
  Option.getOrElse(
    Option.filter(Option.some(reportFileName), (name) => !name.includes('/') && !name.includes('\\')),
    () => reportFileName,
  ).replace(new RegExp(`${REPORT_SUFFIX}$`), '')

const variantFileName = (tokens: TokenContext, base: string) => (kind: ReportVariantKind): Effect.Effect<ReportVariant, ConfigRejected> =>
  Effect.map(checkedExpansion(tokens, 'reportFileName')(`${base}${kind === 'complete' ? '' : `.${kind}`}${REPORT_SUFFIX}`), (fileName) => ({ kind, fileName }))

const variantsOf = (tokens: TokenContext, base: string, kinds: ReadonlyArray<ReportVariantKind>): Effect.Effect<ReadonlyArray<ReportVariant>, ConfigRejected> =>
  Effect.forEach(kinds, variantFileName(tokens, base), { concurrency: 1 })

const orProjectFolder = (tokens: TokenContext) => (value: string): string => (value === '' ? tokens.projectFolder : value)

const DEFAULT_TAG_NAMES: ReadonlyArray<string> = Object.keys(DEFAULT_TAGS_TO_REPORT)

const tagsToReport = (section: Option.Option<{ readonly [tag: string]: boolean }>): ReadonlyArray<string> =>
  Option.match(section, {
    onNone: () => DEFAULT_TAG_NAMES,
    onSome: (tags) =>
      Object.entries(Object.assign({}, DEFAULT_TAGS_TO_REPORT, tags))
        .filter(([, enabled]) => enabled)
        .map(([tag]) => tag),
  })

const reportFileNameRead = (section: ReportSection): string | undefined => section.reportFileName

const reportFolderRead = (section: ReportSection): string | undefined => section.reportFolder

const reportTempFolderRead = (section: ReportSection): string | undefined => section.reportTempFolder

const reportEnabledRead = (section: ReportSection): boolean | undefined => section.enabled

const reportForgottenRead = (section: ReportSection): boolean | undefined => section.includeForgottenExports

const reportVariantsRead = (section: ReportSection): ReadonlyArray<ReportVariantKind> | undefined => section.reportVariants

const RELEASE_TAG_NAMES: ReadonlySet<string> = new Set(['@public', '@alpha', '@beta', '@internal'])

const releaseTagNameErrorOf = (tag: string): ReadonlyArray<string> =>
  RELEASE_TAG_NAMES.has(tag)
    ? [`${tag}: Release tags are always included in API reports and must not be specified`]
    : []

const isErrorValue = (value: unknown): value is Error => value instanceof Error

const tagNameErrorOf = (tag: string): ReadonlyArray<string> => {
  try {
    TSDocTagDefinition.validateTSDocTagName(tag)
    return []
  } catch (error) {
    const message = Match.value(error).pipe(
      Match.when(isErrorValue, (cause) => cause.message),
      Match.orElse(() => 'Invalid tag name'),
    )
    return [`${tag}: ${message}`]
  }
}

const tagErrorsOf = (tag: string): ReadonlyArray<string> => [...releaseTagNameErrorOf(tag), ...tagNameErrorOf(tag)]

const tagsToReportErrors = (tags: Readonly<Record<string, boolean>>): ReadonlyArray<string> =>
  Object.keys(tags).flatMap(tagErrorsOf)

const validateReportTags = (configFile: string, file: ApiExtractorFile): Effect.Effect<void, ConfigRejected> => {
  const tags = Option.flatMap(Option.fromNullishOr(file.apiReport), (present) => Option.fromNullishOr(present.tagsToReport))
  return Option.match(tags, {
    onNone: () => Effect.void,
    onSome: (present) => {
      const errors = tagsToReportErrors(present)
      if (errors.length === 0) return Effect.void
      const message = [`"tagsToReport" contained one or more invalid tags:`, ...errors.map((error) => `\t- ${error}`)].join('\n')
      return Effect.fail(rejected(configFile, message))
    },
  })
}

const reportTagsOf = (section: Option.Option<ReportSection>): ReadonlyArray<string> =>
  Option.match(Option.flatMap(section, (present) => Option.fromNullishOr(present.tagsToReport)), {
    onNone: () => DEFAULT_TAG_NAMES,
    onSome: (tags) => tagsToReport(Option.some(tags)),
  })

const reportFolderOf = (path: Path.Path, tokens: TokenContext, section: Option.Option<ReportSection>): Effect.Effect<string, ConfigRejected> =>
  Effect.map(resolvePathWithTokens(path, tokens)('reportFolder')(orDefault(textIn(section)(reportFolderRead), PROJECT_FOLDER_TOKEN)), orProjectFolder(tokens))

const reportTempFolderOf = (path: Path.Path, tokens: TokenContext, section: Option.Option<ReportSection>): Effect.Effect<string, ConfigRejected> =>
  Effect.map(resolvePathWithTokens(path, tokens)('reportTempFolder')(orDefault(textIn(section)(reportTempFolderRead), PROJECT_FOLDER_TOKEN)), orProjectFolder(tokens))

const apiReportOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext): Effect.Effect<ExtractionSpec['apiReport'], ConfigRejected> =>
  Effect.gen(function* () {
    const section = Option.fromNullishOr(file.apiReport)
    const fileNameBase = reportFileNameBaseOf(orDefault(textIn(section)(reportFileNameRead), DEFAULT_REPORT_FILE_NAME))
    return {
      enabled: flagIn(section)(reportEnabledRead),
      variants: yield* variantsOf(tokens, fileNameBase, listIn<ReportSection, ReportVariantKind>(section)(reportVariantsRead, DEFAULT_REPORT_VARIANTS)),
      reportFolder: yield* reportFolderOf(path, tokens, section),
      reportTempFolder: yield* reportTempFolderOf(path, tokens, section),
      includeForgottenExports: flagIn(section)(reportForgottenRead),
      tagsToReport: reportTagsOf(section),
    }
  })

const dirnameOf = (value: string): string => {
  const slash = value.lastIndexOf('/')
  return slash < 0 ? '.' : value.slice(0, slash)
}

const firstStringOf = (value: Schema.Json | undefined): Option.Option<string> => Option.filter(Option.fromNullishOr(value), Predicate.isString)

const nestedTypesOf = (object: JsonObject): Option.Option<string> => Option.flatMap(valueAt(object, 'types'), (nested) => typesPathOf(Option.some(nested)))

const arrayTypesOf = (items: Schema.JsonArray): Option.Option<string> => firstStringOf(items[0])

function typesPathOf(value: Option.Option<Schema.Json>): Option.Option<string> {
  return Option.flatMap(value, presentTypesPathOf)
}

const stringTypesOf = (present: Schema.Json): Option.Option<string> => (Predicate.isString(present) ? Option.some(present) : Option.none())

const objectTypesOf = (present: Schema.Json): Option.Option<string> => (isJsonObject(present) ? nestedTypesOf(present) : Option.none())

const jsonArrayTypesOf = (present: Schema.Json): Option.Option<string> => (isJsonArray(present) ? arrayTypesOf(present) : Option.none())

const presentTypesPathOf = (present: Schema.Json): Option.Option<string> => Option.firstSomeOf([stringTypesOf(present), objectTypesOf(present), jsonArrayTypesOf(present)])

const rootExportOf = (exports: JsonObject): Option.Option<Schema.Json> => Option.orElse(valueAt(exports, '.'), () => valueAt(exports, '*'))

const nestedRootTypesOf = (exports: JsonObject): Option.Option<string> => Option.flatMap(rootExportOf(exports), (root) => typesPathOf(Option.some(root)))

const exportsObjectTypesOf = (exports: Schema.Json): Option.Option<string> => (isJsonObject(exports) ? nestedRootTypesOf(exports) : Option.none())

const exportsTypesPath = (exports: Schema.Json): Option.Option<string> => Option.firstSomeOf([stringTypesOf(exports), exportsObjectTypesOf(exports), jsonArrayTypesOf(exports)])

const versionTripleOf = (match: RegExpExecArray): ReadonlyArray<number> => [Number(match[1]), Number(match[2]), Number(match[3])]

const wildcardVersionOf = (range: string): Option.Option<ReadonlyArray<number>> =>
  WILDCARD_VERSIONS.includes(range) ? Option.some([0, 0, 0]) : Option.none()

const minimumVersionOfRange = (range: string): Option.Option<ReadonlyArray<number>> =>
  Option.match(Option.fromNullishOr(/^(?:\^|~|>=)?\s*v?(\d+)\.(\d+)\.(\d+)/.exec(range.trim())), {
    onNone: () => wildcardVersionOf(range.trim()),
    onSome: (match) => Option.some(versionTripleOf(match)),
  })

const entryOrZero = (values: ReadonlyArray<number>) => (index: number): number => orDefault(Option.fromNullishOr(values[index]), 0)

const differenceAt = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) => (index: number): number => entryOrZero(left)(index) - entryOrZero(right)(index)

const differencesOf = (left: ReadonlyArray<number>, right: ReadonlyArray<number>): ReadonlyArray<number> =>
  Array.from({ length: Math.max(left.length, right.length) }, (_, index) => differenceAt(left, right)(index))

const firstDifferenceOf = (differences: ReadonlyArray<number>): Option.Option<number> => Option.fromNullishOr(differences.find((difference) => difference !== 0))

const compareVersions = (left: ReadonlyArray<number>, right: ReadonlyArray<number>): number => orDefault(firstDifferenceOf(differencesOf(left, right)), 0)

type VersionedEntry = { readonly version: ReadonlyArray<number>; readonly path: string }

const higherOf = (best: VersionedEntry) => (entry: VersionedEntry): VersionedEntry => (compareVersions(entry.version, best.version) > 0 ? entry : best)

const highestVersionOf = (entries: ReadonlyArray<VersionedEntry>): Option.Option<VersionedEntry> =>
  entries.reduce<Option.Option<VersionedEntry>>(
    (best, entry) => Option.match(best, { onNone: () => Option.some(entry), onSome: (current) => Option.some(higherOf(current)(entry)) }),
    Option.none(),
  )

const entryPathOf = (paths: Schema.Json): Option.Option<string> =>
  Option.flatMap(Option.filter(Option.fromNullishOr(paths), isJsonObject), (object) =>
    Option.orElse(Option.flatMap(valueAt(object, '.'), firstStringOf), () => Option.flatMap(valueAt(object, '*'), firstStringOf)),
  )

const versionedEntryOf = (range: string, paths: Schema.Json): ReadonlyArray<VersionedEntry> =>
  Option.toArray(Option.flatMap(minimumVersionOfRange(range), (version) => Option.map(entryPathOf(paths), (path) => ({ version, path }))))

const versionedEntries = (versions: JsonObject): ReadonlyArray<VersionedEntry> =>
  Object.entries(versions).flatMap(([range, paths]) => versionedEntryOf(range, paths))

const typesVersionsPathOf = (typesVersions: Schema.Json | undefined): Option.Option<string> =>
  Option.flatMap(Option.filter(Option.fromNullishOr(typesVersions), isJsonObject), (versions) => Option.map(highestVersionOf(versionedEntries(versions)), (best) => best.path))

const TSDOC_METADATA_HINTS: ReadonlyArray<(manifest: JsonObject) => Option.Option<string>> = [
  (manifest) => stringAt(manifest, 'tsdocMetadata'),
  (manifest) => Option.flatMap(valueAt(manifest, 'exports'), exportsTypesPath),
  (manifest) => valueAt(manifest, 'typesVersions').pipe(Option.getOrUndefined, typesVersionsPathOf),
  (manifest) => Option.orElse(stringAt(manifest, 'types'), () => stringAt(manifest, 'typings')),
  (manifest) => stringAt(manifest, 'main'),
]

const tsdocMetadataHintOf = (manifest: JsonObject): string =>
  orDefault(Option.flatMap(Arr.findFirst(TSDOC_METADATA_HINTS, (hint) => Option.isSome(hint(manifest))), (hint) => hint(manifest)), TSDOC_METADATA_FILE_NAME)

const metadataPathFor = (path: Path.Path) => (packageFolder: string, manifest: JsonObject): string =>
  path.resolve(packageFolder, `${dirnameOf(tsdocMetadataHintOf(manifest))}/${TSDOC_METADATA_FILE_NAME}`)

const metadataSettingRead = (section: MetadataSection): string | undefined => section.tsdocMetadataFilePath

const metadataEnabledRead = (section: MetadataSection): boolean | undefined => section.enabled

const metadataEnabled = (file: ApiExtractorFile): boolean => flagIn(Option.fromNullishOr(file.tsdocMetadata))(metadataEnabledRead)

const metadataSettingOf = (file: ApiExtractorFile): string => orDefault(textIn(Option.fromNullishOr(file.tsdocMetadata))(metadataSettingRead), '')

const metadataPathForSetting = (path: Path.Path) => (tokens: TokenContext) => (packageFolder: string, manifest: JsonObject) => (setting: string): Effect.Effect<string, ConfigRejected> =>
  isLookupSetting(setting) ? Effect.succeed(metadataPathFor(path)(packageFolder, manifest)) : resolvePathWithTokens(path, tokens)('tsdocMetadataFilePath')(setting)

const tsdocMetadataPathOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext, packageFolder: string, manifest: JsonObject): Effect.Effect<string, ConfigRejected> =>
  metadataEnabled(file)
    ? metadataPathForSetting(path)(tokens)(packageFolder, manifest)(metadataSettingOf(file))
    : Effect.succeed('')

const compilerSectionOf = (file: ApiExtractorFile): Option.Option<CompilerSection> => Option.fromNullishOr(file.compiler)

const skipLibCheckOf = (file: ApiExtractorFile): boolean =>
  Option.getOrElse(Option.flatMap(compilerSectionOf(file), (section) => Option.fromNullishOr(section.skipLibCheck)), () => false)

const compilerOverrideRead = (section: CompilerSection): Schema.JsonObject | undefined => section.overrideTsconfig

const compilerOverrideOf = (file: ApiExtractorFile, packageFolder: string, rootFiles: ReadonlyArray<string>): Option.Option<CompilerOverride> =>
  Option.map(Option.flatMap(compilerSectionOf(file), (section) => Option.fromNullishOr(compilerOverrideRead(section))), (tsconfig) => ({ tsconfig, configDirectory: packageFolder, rootFiles }))

const overrideFields = (file: ApiExtractorFile, packageFolder: string, rootFiles: ReadonlyArray<string>): { readonly compilerOverride?: CompilerOverride } =>
  Option.match(compilerOverrideOf(file, packageFolder, rootFiles), {
    onNone: () => ({}),
    onSome: (override) => ({ compilerOverride: override }),
  })

type SourceSettings = {
  readonly path: Path.Path
  readonly file: ApiExtractorFile
  readonly tokens: TokenContext
  readonly packageFolder: string
  readonly version: string
}

type Sourced = { readonly source: PackageSource; readonly entryPointsFromExports: boolean; readonly mainEntryPointFilePath: string }

const workspaceRootOf = (path: Path.Path) => (packageFolder: string): Effect.Effect<string, PlatformError, Platform> =>
  Effect.map(nearestWith(path, packageFolder, 'pnpm-workspace.yaml'), (found) => orDefault(Option.fromNullishOr(found), packageFolder))

const tsconfigRead = (section: CompilerSection): string | undefined => section.tsconfigFilePath

const tsconfigPathOf = (path: Path.Path) => (settings: SourceSettings): Effect.Effect<string, ConfigRejected> =>
  resolvePathWithTokens(path, settings.tokens)('tsconfigFilePath')(orDefault(textIn(compilerSectionOf(settings.file))(tsconfigRead), TS_CONFIG_LOOKUP))

const exportsSourced = (settings: SourceSettings) => (workspaceRoot: string, tsconfigPath: string): Effect.Effect<Sourced, ManifestRejected | NoSourceEntry | PlatformError, Platform> =>
  Effect.gen(function* () {
    const { path, file, tokens, packageFolder } = settings
    const exportsSource = yield* readPackage({ packageRoot: packageFolder })
    const rootFiles = exportsSource.entryPoints.map((entry) => path.resolve(packageFolder, entry.sourceFile))
    const source: PackageSource = Object.assign({}, exportsSource, {
      name: tokens.packageName,
      workspaceRoot,
      tsconfigPath,
      skipLibCheck: skipLibCheckOf(file),
    }, overrideFields(file, packageFolder, rootFiles))
    return { source, entryPointsFromExports: true, mainEntryPointFilePath: '' }
  })

const relativeEntryFile = (path: Path.Path) => (packageFolder: string, entryFile: string): string =>
  path.relative(packageFolder, entryFile).split(path.sep).join('/')

const configuredSourced = (settings: SourceSettings) => (workspaceRoot: string, tsconfigPath: string, entryFile: string): Sourced => {
  const { path, file, tokens, packageFolder, version } = settings
  const entryPoints: ReadonlyArray<SourceEntryPoint> = [{ exportPath: '.', sourceFile: relativeEntryFile(path)(packageFolder, entryFile) }]
  const source: PackageSource = Object.assign(
    { name: tokens.packageName, version, packageRoot: packageFolder, workspaceRoot, tsconfigPath, entryPoints, skipLibCheck: skipLibCheckOf(file) },
    overrideFields(file, packageFolder, [entryFile]),
  )
  return { source, entryPointsFromExports: false, mainEntryPointFilePath: entryFile }
}

const configuredEntryOf = (settings: SourceSettings) => (mainEntryPointFilePath: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const entryFile = yield* resolvePathWithTokens(settings.path, settings.tokens)('mainEntryPointFilePath')(mainEntryPointFilePath)
    const exists = yield* fileSystem.exists(entryFile)
    return yield* Effect.fromOption(Option.liftPredicate(entryFile, () => exists), () => rejected(entryFile, 'the "mainEntryPointFilePath" path does not exist'))
  })

const mainEntryPointOf = (file: ApiExtractorFile): Option.Option<string> => Option.fromNullishOr(file.mainEntryPointFilePath)

const sourceOf = (settings: SourceSettings): Effect.Effect<Sourced, LoadError, Platform> =>
  Effect.gen(function* () {
    const workspaceRoot = yield* workspaceRootOf(settings.path)(settings.packageFolder)
    const tsconfigPath = yield* tsconfigPathOf(settings.path)(settings)
    return yield* Option.match(mainEntryPointOf(settings.file), {
      onNone: () => exportsSourced(settings)(workspaceRoot, tsconfigPath),
      onSome: (entry) => Effect.map(configuredEntryOf(settings)(entry), (entryFile) => configuredSourced(settings)(workspaceRoot, tsconfigPath, entryFile)),
    })
  })

const mergeLayers = (base: JsonObject, override: JsonObject): JsonObject =>
  orDefault(Option.flatMap(mergeJson(Option.some(base), Option.some(override)), (merged) => Option.filter(Option.some(merged), isJsonObject)), base)

const mergedEntry = (path: Path.Path) => (merged: JsonObject, entry: ChainEntry): JsonObject =>
  mergeLayers(merged, resolveConfigPaths(path, path.dirname(entry.file))(entry.json))

const mergeChain = (path: Path.Path) => (entries: ReadonlyArray<ChainEntry>): JsonObject =>
  entries
    .slice()
    .reverse()
    .reduce<JsonObject>((merged, entry) => mergedEntry(path)(merged, entry), DEFAULTS)

const decodeConfig = (configFile: string, json: JsonObject): Effect.Effect<ApiExtractorFile, ConfigRejected> =>
  Schema.decodeEffect(ApiExtractorFile, { onExcessProperty: 'error' })(json).pipe(Effect.catchTag('SchemaError', (error) => Effect.fail(rejected(configFile, error.message))))

const validateSupportedSettings = (configFile: string, file: ApiExtractorFile): Effect.Effect<void, ConfigRejected> =>
  file.trimUnusedImports === true
    ? Effect.fail(rejected(configFile, 'this version does not support the "trimUnusedImports" setting; remove it or set it to false'))
    : Effect.void

const messagesOf = (file: ApiExtractorFile): MessageSettings => {
  const section = Option.fromNullishOr(file.messages)
  return {
    compiler: tableIn(section)((present) => present.compilerMessageReporting),
    extractor: tableIn(section)((present) => present.extractorMessageReporting),
    tsdoc: tableIn(section)((present) => present.tsdocMessageReporting),
  }
}

const rollupEnabledRead = (section: RollupSection): boolean | undefined => section.enabled

const rollupOmitRead = (section: RollupSection): boolean | undefined => section.omitTrimmingComments

const rollupPathOf = (path: Path.Path, tokens: TokenContext, section: Option.Option<RollupSection>) =>
  (fieldName: string, read: (present: RollupSection) => string | undefined): Effect.Effect<string, ConfigRejected> =>
    resolvePathWithTokens(path, tokens)(fieldName)(orDefault(textIn(section)(read), ''))

const rollupOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext): Effect.Effect<RollupSettings, ConfigRejected> =>
  Effect.gen(function* () {
    const section = Option.fromNullishOr(file.dtsRollup)
    const resolve = rollupPathOf(path, tokens, section)
    return {
      enabled: flagIn(section)(rollupEnabledRead),
      untrimmedFilePath: yield* resolve('untrimmedFilePath', (present) => present.untrimmedFilePath),
      alphaTrimmedFilePath: yield* resolve('alphaTrimmedFilePath', (present) => present.alphaTrimmedFilePath),
      betaTrimmedFilePath: yield* resolve('betaTrimmedFilePath', (present) => present.betaTrimmedFilePath),
      publicTrimmedFilePath: yield* resolve('publicTrimmedFilePath', (present) => present.publicTrimmedFilePath),
      omitTrimmingComments: flagIn(section)(rollupOmitRead),
    }
  })

const docModelEnabledRead = (section: DocModelSection): boolean | undefined => section.enabled

const docModelForgottenRead = (section: DocModelSection): boolean | undefined => section.includeForgottenExports

const docModelUrlRead = (section: DocModelSection): string | undefined => section.projectFolderUrl

const docModelJsonRead = (section: DocModelSection): string | undefined => section.apiJsonFilePath

const docModelTagsRead = (section: DocModelSection): ReadonlyArray<ReleaseTagName> | undefined => section.releaseTagsToTrim

const docModelOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext): Effect.Effect<ExtractionSpec['docModel'], ConfigRejected> =>
  Effect.gen(function* () {
    const section = Option.fromNullishOr(file.docModel)
    return {
      enabled: flagIn(section)(docModelEnabledRead),
      apiJsonFilePath: yield* resolvePathWithTokens(path, tokens)('apiJsonFilePath')(orDefault(textIn(section)(docModelJsonRead), '')),
      includeForgottenExports: flagIn(section)(docModelForgottenRead),
      projectFolderUrl: orDefault(textIn(section)(docModelUrlRead), ''),
      releaseTagsToTrim: listIn<DocModelSection, ReleaseTagName>(section)(docModelTagsRead, DEFAULT_RELEASE_TAGS_TO_TRIM),
    }
  })

const tsdocFileOf = (path: Path.Path, projectFolder: string): Effect.Effect<Option.Option<string>, PlatformError, Platform> =>
  Effect.map(nearestWith(path, projectFolder, TSDOC_FILE_NAME), (folder) =>
    Option.map(Option.fromNullishOr(folder), (present) => path.join(present, TSDOC_FILE_NAME)),
  )

const newlineOf = (file: ApiExtractorFile): NewlineKind => file.newlineKind ?? 'crlf'

const enumOrderOf = (file: ApiExtractorFile): EnumMemberOrder => file.enumMemberOrder ?? 'by-name'

const testModeOf = (file: ApiExtractorFile): boolean => file.testMode === true

const bundledPackagesOf = (file: ApiExtractorFile): ReadonlyArray<string> => file.bundledPackages ?? []

const nonEmptyPath = (value: string): boolean => value !== ''

const packageFolderOf = (path: Path.Path) => (projectFolder: string): Effect.Effect<string, PlatformError, Platform> =>
  Effect.map(nearestWith(path, projectFolder, 'package.json'), (found) => orDefault(Option.fromNullishOr(found), projectFolder))

const projectFolderSettingOf = (file: ApiExtractorFile): string => orDefault(textIn(Option.some(file))((present) => present.projectFolder), LOOKUP_TOKEN)

const sourceSettingsOf = (path: Path.Path, file: ApiExtractorFile, tokens: TokenContext, packageFolder: string, version: string): SourceSettings => ({
  path,
  file,
  tokens,
  packageFolder,
  version,
})

const specFromParts = (
  file: ApiExtractorFile,
  configFile: string,
  projectFolder: string,
  packageFolder: string,
  packageName: string,
  version: string,
  sourced: Sourced,
  manifest: JsonObject,
): Effect.Effect<ExtractionSpec, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const tokens = tokensOf(projectFolder, packageName)
    const tsdocMetadataFilePath = yield* tsdocMetadataPathOf(path, file, tokens, packageFolder, manifest)
    return {
      configFile,
      projectFolder,
      packageFolder,
      packageName,
      unscopedPackageName: tokens.unscopedPackageName,
      packageVersion: version,
      entryPointsFromExports: sourced.entryPointsFromExports,
      mainEntryPointFilePath: sourced.mainEntryPointFilePath,
      source: sourced.source,
      bundledPackages: bundledPackagesOf(file),
      newlineKind: newlineOf(file),
      enumMemberOrder: enumOrderOf(file),
      testMode: testModeOf(file),
      apiReport: yield* apiReportOf(path, file, tokens),
      docModel: yield* docModelOf(path, file, tokens),
      dtsRollup: yield* rollupOf(path, file, tokens),
      tsdocMetadata: { enabled: nonEmptyPath(tsdocMetadataFilePath), tsdocMetadataFilePath },
      messages: messagesOf(file),
      tsdocConfiguration: yield* tsdocConfigurationOf(path, yield* tsdocFileOf(path, projectFolder)),
    }
  })

const configFileFor = (path: Path.Path) => (request: LoadExtractionInputRequest): string =>
  path.resolve(orDefault(Option.fromNullishOr(request.configFile), path.join(request.folder, CONFIG_FILE_NAME)))

const loadOrDefaults = (path: Path.Path) => (configFile: string, configured: boolean, request: LoadExtractionInputRequest): Effect.Effect<ExtractionSpec, LoadError, Platform> =>
  configured
    ? Effect.flatMap(chainOf(configFile), (entries) => loadFile(path)(mergeChain(path)(entries), configFile, path.dirname(configFile)))
    : loadFile(path)(NO_CONFIG, DEFAULTS_LABEL, path.resolve(request.folder))

const loadFile = (path: Path.Path) => (json: JsonObject, configFile: string, configFolder: string): Effect.Effect<ExtractionSpec, LoadError, Platform> =>
  Effect.gen(function* () {
    const file = yield* decodeConfig(configFile, json)
    yield* validateSupportedSettings(configFile, file)
    yield* validateReportTags(configFile, file)
    const projectFolder = yield* projectFolderOf(path)(projectFolderSettingOf(file), configFile, configFolder)
    const packageFolder = yield* packageFolderOf(path)(projectFolder)
    const { name, version, manifest } = yield* manifestOf(packageFolder)
    const settings = sourceSettingsOf(path, file, tokensOf(projectFolder, name), packageFolder, version)
    const sourced = yield* sourceOf(settings)
    return yield* specFromParts(file, configFile, projectFolder, packageFolder, name, version, sourced, manifest)
  })

export const layer: Layer.Layer<ExtractionInput, never, Platform> = Layer.effect(
  ExtractionInput,
  Effect.succeed({
    load: (request) =>
      Effect.gen(function* () {
        const path = yield* Path.Path
        const fileSystem = yield* FileSystem.FileSystem
        const configFile = configFileFor(path)(request)
        const configured = yield* fileSystem.exists(configFile)
        return yield* loadOrDefaults(path)(configFile, configured, request)
      }),
  }),
)
