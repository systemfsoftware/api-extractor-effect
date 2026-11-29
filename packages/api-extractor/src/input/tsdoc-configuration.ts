import { TSDocConfiguration } from '@microsoft/tsdoc'
import { TSDocConfigFile } from '@microsoft/tsdoc-config'
import { Effect, Function as Fn, Match, Option, type Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { extendsPathOf, type Platform, readJson, rejected } from './config-file.js'
import { type Json, type JsonObject, isJsonArray, valueAt } from './config-merge.js'
import { ConfigRejected } from './extraction-input-error.schema.js'

export const TSDOC_FILE_NAME = 'tsdoc.json'
export const TSDOC_BASE_SPECIFIER = '@microsoft/api-extractor/extends/tsdoc-base.json'
export const TSDOC_SCHEMA_URL = 'https://developer.microsoft.com/json-schemas/tsdoc/v0/tsdoc.schema.json'

const AEDOC_BASE: JsonObject = {
  tagDefinitions: [
    { tagName: '@betaDocumentation', syntaxKind: 'modifier' },
    { tagName: '@internalRemarks', syntaxKind: 'block' },
    { tagName: '@preapproved', syntaxKind: 'modifier' },
  ],
  supportForTags: {
    '@alpha': true,
    '@beta': true,
    '@defaultValue': true,
    '@decorator': true,
    '@deprecated': true,
    '@eventProperty': true,
    '@example': true,
    '@experimental': true,
    '@inheritDoc': true,
    '@internal': true,
    '@label': true,
    '@link': true,
    '@override': true,
    '@packageDocumentation': true,
    '@param': true,
    '@privateRemarks': true,
    '@public': true,
    '@readonly': true,
    '@remarks': true,
    '@returns': true,
    '@sealed': true,
    '@see': true,
    '@throws': true,
    '@typeParam': true,
    '@virtual': true,
    '@betaDocumentation': true,
    '@internalRemarks': true,
    '@preapproved': true,
  },
}

const withSchema = (json: JsonObject): JsonObject => Object.fromEntries([['$schema', TSDOC_SCHEMA_URL], ...Object.entries(json)])

const withoutExtends = (json: JsonObject): JsonObject => Object.fromEntries(Object.entries(json).filter(([key]) => key !== 'extends'))

const stringsOf = (items: ReadonlyArray<Json>): ReadonlyArray<string> => items.filter((item): item is string => typeof item === 'string')

const extendsSpecifiersOf = (json: JsonObject): ReadonlyArray<string> =>
  Option.match(valueAt(json, 'extends'), {
    onNone: () => [],
    onSome: (value) =>
      Match.value(value).pipe(
        Match.when(Match.string, (specifier) => [specifier]),
        Match.when(isJsonArray, stringsOf),
        Match.orElse(() => []),
      ),
  })

const errorsOf = (origin: string) => (file: TSDocConfigFile): Option.Option<ConfigRejected> =>
  file.hasErrors ? Option.some(rejected(origin, file.getErrorSummary())) : Option.none()

const withoutErrors = (origin: string) => (file: TSDocConfigFile): Effect.Effect<void, ConfigRejected> =>
  Option.match(errorsOf(origin)(file), { onNone: () => Effect.void, onSome: (error) => Effect.fail(error) })

const applyObject = (configuration: TSDocConfiguration) => (origin: string) => (json: JsonObject): Effect.Effect<void, ConfigRejected> =>
  Effect.gen(function* () {
    const file = TSDocConfigFile.loadFromObject(withSchema(json))
    yield* withoutErrors(origin)(file)
    file.updateParser(configuration)
    yield* withoutErrors(origin)(file)
  })

const applyUnseen = (configuration: TSDocConfiguration, path: Path.Path, applied: ReadonlyArray<string>) => (file: string): Effect.Effect<void, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const json = yield* readJson(file)
    yield* Effect.forEach(extendsSpecifiersOf(json), applySpecifier(configuration, path, applied)(file), { concurrency: 1, discard: true })
    yield* applyObject(configuration)(file)(withoutExtends(json))
  })

const applySpecifier = (configuration: TSDocConfiguration, path: Path.Path, applied: ReadonlyArray<string>) => (from: string) => (specifier: string): Effect.Effect<void, ConfigRejected | PlatformError, Platform> =>
  specifier === TSDOC_BASE_SPECIFIER
    ? applyObject(configuration)(TSDOC_BASE_SPECIFIER)(AEDOC_BASE)
    : Effect.flatMap(extendsPathOf(path, from, specifier), (target) => applyFileAt(configuration, path, applied)(target))

const applyFileAt = (configuration: TSDocConfiguration, path: Path.Path, applied: ReadonlyArray<string>) => (file: string): Effect.Effect<void, ConfigRejected | PlatformError, Platform> =>
  applied.includes(file) ? Effect.void : applyUnseen(configuration, path, [...applied, file])(file)

export const tsdocConfigurationOf: {
  (tsdocFile: Option.Option<string>): (path: Path.Path) => Effect.Effect<TSDocConfiguration, ConfigRejected | PlatformError, Platform>
  (path: Path.Path, tsdocFile: Option.Option<string>): Effect.Effect<TSDocConfiguration, ConfigRejected | PlatformError, Platform>
} = Fn.dual(2, (path: Path.Path, tsdocFile: Option.Option<string>): Effect.Effect<TSDocConfiguration, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const configuration = new TSDocConfiguration()
    yield* applyObject(configuration)(TSDOC_BASE_SPECIFIER)(AEDOC_BASE)
    yield* Option.match(tsdocFile, {
      onNone: () => Effect.void,
      onSome: (file) => applyFileAt(configuration, path, [])(file),
    })
    return configuration
  }))
