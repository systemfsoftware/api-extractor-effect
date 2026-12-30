import { Function as Fn, Match, Option, Path, Predicate, Schema } from 'effect'

export type Json = Schema.Json
export type JsonObject = Schema.JsonObject

const PROJECT_FOLDER_TOKEN = '<projectFolder>'
const LOOKUP_TOKEN = '<lookup>'

const warning = { logLevel: 'warning' }

const EXTRACTOR_MESSAGES: JsonObject = {
  default: warning,
  'ae-forgotten-export': { logLevel: 'warning', addToApiReportFile: true },
  'ae-incompatible-release-tags': { logLevel: 'warning', addToApiReportFile: true },
  'ae-internal-missing-underscore': { logLevel: 'warning', addToApiReportFile: true },
  'ae-internal-mixed-release-tag': { logLevel: 'warning', addToApiReportFile: true },
  'ae-undocumented': { logLevel: 'none' },
  'ae-unresolved-inheritdoc-reference': { logLevel: 'warning', addToApiReportFile: true },
  'ae-unresolved-inheritdoc-base': { logLevel: 'warning', addToApiReportFile: true },
  'ae-wrong-input-file-type': { logLevel: 'error' },
}

export const DEFAULTS: JsonObject = {
  projectFolder: LOOKUP_TOKEN,
  bundledPackages: [],
  trimUnusedImports: false,
  newlineKind: 'crlf',
  enumMemberOrder: 'by-name',
  compiler: { tsconfigFilePath: `${PROJECT_FOLDER_TOKEN}/tsconfig.json`, skipLibCheck: false },
  apiReport: {
    enabled: false,
    reportFileName: '<unscopedPackageName>.api.md',
    reportFolder: `${PROJECT_FOLDER_TOKEN}/etc/`,
    reportTempFolder: `${PROJECT_FOLDER_TOKEN}/temp/`,
    includeForgottenExports: false,
  },
  docModel: {
    enabled: false,
    apiJsonFilePath: `${PROJECT_FOLDER_TOKEN}/temp/<unscopedPackageName>.api.json`,
    includeForgottenExports: false,
    releaseTagsToTrim: ['@internal'],
  },
  dtsRollup: {
    enabled: false,
    untrimmedFilePath: `${PROJECT_FOLDER_TOKEN}/dist/<unscopedPackageName>.d.ts`,
    alphaTrimmedFilePath: '',
    betaTrimmedFilePath: '',
    publicTrimmedFilePath: '',
    omitTrimmingComments: false,
  },
  tsdocMetadata: { enabled: true, tsdocMetadataFilePath: LOOKUP_TOKEN },
  messages: {
    compilerMessageReporting: { default: warning },
    extractorMessageReporting: EXTRACTOR_MESSAGES,
    tsdocMessageReporting: { default: warning },
  },
  testMode: false,
}

export const NO_CONFIG: JsonObject = Object.fromEntries([
  ...Object.entries(DEFAULTS),
  ['newlineKind', 'lf'],
  ['tsdocMetadata', { enabled: false, tsdocMetadataFilePath: LOOKUP_TOKEN }],
])

export const isJsonObject = (value: unknown): value is JsonObject => Predicate.isObject(value) && !Array.isArray(value)

const hasPlainPrototype = (value: Json): boolean => Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null

const isPlainObject = (value: Json): value is JsonObject => isJsonObject(value) && hasPlainPrototype(value)

export const valueAt: {
  (json: JsonObject, key: string): Option.Option<Json>
  (key: string): (json: JsonObject) => Option.Option<Json>
} = Fn.dual(2, (json: JsonObject, key: string): Option.Option<Json> => Option.fromNullishOr(json[key]))

const objectAt = (json: JsonObject, key: string): Option.Option<JsonObject> => Option.filter(valueAt(json, key), isJsonObject)

export const stringAt: {
  (json: JsonObject, key: string): Option.Option<string>
  (key: string): (json: JsonObject) => Option.Option<string>
} = Fn.dual(2, (json: JsonObject, key: string): Option.Option<string> =>
  Option.flatMap(valueAt(json, key), (value) => (typeof value === 'string' ? Option.some(value) : Option.none())))

const mergeObjects = (base: JsonObject, override: JsonObject): JsonObject =>
  Object.fromEntries([
    ...Object.entries(base).filter(([key]) => !Object.hasOwn(override, key)),
    ...Object.entries(override).map(([key, value]) => [key, mergeValue(Option.fromNullishOr(base[key]), value)] as const),
  ])

const mergeWithBase = (base: Option.Option<Json>) => (override: JsonObject): JsonObject =>
  Option.match(Option.filter(base, isPlainObject), {
    onNone: () => override,
    onSome: (plainBase) => mergeObjects(plainBase, override),
  })

export const isJsonArray = (value: Json): value is Schema.JsonArray => Array.isArray(value)

const mergeValue = (base: Option.Option<Json>, override: Json): Json =>
  Match.value(override).pipe(
    Match.when(isJsonArray, (items) => items),
    Match.when(isPlainObject, mergeWithBase(base)),
    Match.orElse((value) => value),
  )

export const mergeJson: {
  (base: Option.Option<Json>, override: Option.Option<Json>): Option.Option<Json>
  (override: Option.Option<Json>): (base: Option.Option<Json>) => Option.Option<Json>
} = Fn.dual(2, (base: Option.Option<Json>, override: Option.Option<Json>): Option.Option<Json> => Option.map(override, (value) => mergeValue(base, value)))

const nonEmpty = (value: string): boolean => value !== ''

const relativeText = (path: Path.Path) => (value: string): boolean => !path.isAbsolute(value) && !value.startsWith(PROJECT_FOLDER_TOKEN)

const joinableText = (path: Path.Path) => (value: string): boolean => nonEmpty(value) && relativeText(path)(value)

const stringAtLike = (value: Json): Option.Option<string> => (typeof value === 'string' ? Option.some(value) : Option.none())

const joinFromFolder = (path: Path.Path, folder: string) => (value: Json): Json =>
  Option.match(Option.filter(stringAtLike(value), joinableText(path)), {
    onNone: () => value,
    onSome: (text) => path.join(folder, text),
  })

const resolveEntry = (path: Path.Path, folder: string, fields: ReadonlyArray<string>) => (key: string, value: Json): readonly [string, Json] =>
  [key, fields.includes(key) ? joinFromFolder(path, folder)(value) : value]

const resolveSection = (path: Path.Path, folder: string, fields: ReadonlyArray<string>) => (section: JsonObject): JsonObject =>
  Object.fromEntries(Object.entries(section).map(([key, value]) => resolveEntry(path, folder, fields)(key, value)))

type PathSection = readonly [Option.Option<string>, ReadonlyArray<string>]

const PATH_SECTIONS: ReadonlyArray<PathSection> = [
  [Option.none(), ['projectFolder', 'mainEntryPointFilePath']],
  [Option.some('compiler'), ['tsconfigFilePath']],
  [Option.some('apiReport'), ['reportFolder', 'reportTempFolder']],
  [Option.some('docModel'), ['apiJsonFilePath']],
  [Option.some('dtsRollup'), ['untrimmedFilePath', 'alphaTrimmedFilePath', 'betaTrimmedFilePath', 'publicTrimmedFilePath']],
  [Option.some('tsdocMetadata'), ['tsdocMetadataFilePath']],
]

const resolveNested = (path: Path.Path, folder: string) => (resolved: JsonObject, key: string, fields: ReadonlyArray<string>): JsonObject =>
  Option.match(objectAt(resolved, key), {
    onNone: () => resolved,
    onSome: (nested) => Object.assign({}, resolved, { [key]: resolveSection(path, folder, fields)(nested) }),
  })

const resolveOne = (path: Path.Path, folder: string) => (resolved: JsonObject, [section, fields]: PathSection): JsonObject =>
  Option.match(section, {
    onNone: () => resolveSection(path, folder, fields)(resolved),
    onSome: (key) => resolveNested(path, folder)(resolved, key, fields),
  })

export const resolveConfigPaths: {
  (path: Path.Path, folder: string): (json: JsonObject) => JsonObject
  (json: JsonObject, path: Path.Path, folder: string): JsonObject
} = Fn.dual(2, (path: Path.Path, folder: string) => (json: JsonObject): JsonObject => PATH_SECTIONS.reduce<JsonObject>((resolved, section) => resolveOne(path, folder)(resolved, section), json))
