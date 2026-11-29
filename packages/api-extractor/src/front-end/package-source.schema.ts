import { Match, Predicate, Schema, SchemaTransformation } from 'effect'
import { canonicalJsonTextOf } from '../canonical-json.schema.js'
import { ExportConditions, ExportExcluded, ExportFallbacks, ExportPath, ExportTarget } from './export-target.schema.js'

/** npm's own `exports` grammar: a path, `null`, an ordered fallback list, or a condition map. */
type EncodedConditions = { readonly [condition: string]: EncodedExportTarget }

type EncodedExportTarget = string | null | ReadonlyArray<EncodedExportTarget> | EncodedConditions

const EncodedExportTarget: Schema.Codec<EncodedExportTarget> = Schema.suspend((): Schema.Codec<EncodedExportTarget> =>
  Schema.Union([Schema.String, Schema.Null, Schema.Array(EncodedExportTarget), Schema.Record(Schema.String, EncodedExportTarget)]),
).annotate({ recursionBudget: { maxDepth: 6, depthSize: 'small' } })

const isEncodedArray = (target: EncodedExportTarget): target is ReadonlyArray<EncodedExportTarget> => Array.isArray(target)

const isEncodedConditions = (target: EncodedExportTarget): target is EncodedConditions =>
  Predicate.isObject(target) && !isEncodedArray(target)

const conditionsOf = (conditions: EncodedConditions): { readonly [condition: string]: ExportTarget } =>
  Object.fromEntries(Object.entries(conditions).map(([condition, target]) => [condition, exportTargetOf(target)] as const))

function exportTargetOf(encoded: EncodedExportTarget): ExportTarget {
  return Match.value(encoded).pipe(
    Match.when(Match.string, (path) => ExportPath.make({ path })),
    Match.when(isEncodedArray, (targets) => ExportFallbacks.make({ targets: targets.map(exportTargetOf) })),
    Match.when(isEncodedConditions, (conditions) => ExportConditions.make({ conditions: conditionsOf(conditions) })),
    Match.orElse(() => ExportExcluded.make({})),
  )
}

const encodedConditionsOf = (conditions: { readonly [condition: string]: ExportTarget }): EncodedConditions =>
  Object.fromEntries(Object.entries(conditions).map(([condition, target]) => [condition, encodedOf(target)] as const))

function encodedOf(target: ExportTarget): EncodedExportTarget {
  return Match.value(target).pipe(
    Match.tag('Path', ({ path }) => path),
    Match.tag('Fallbacks', ({ targets }) => targets.map(encodedOf)),
    Match.tag('Conditions', ({ conditions }) => encodedConditionsOf(conditions)),
    Match.tag('Excluded', () => null),
    Match.exhaustive,
  )
}

/**
 * npm `exports` → `ExportTarget`: decode reads any key order, encode writes the
 * grammar back. The condition map keeps its declared order; the front-end asks
 * for one named condition rather than npm's first-match resolution, so the
 * domain does not model that order.
 */
export const ExportTargetFromPackageExports: Schema.Codec<ExportTarget, EncodedExportTarget> = EncodedExportTarget.pipe(
  Schema.decodeTo(ExportTarget, SchemaTransformation.transform<ExportTarget, EncodedExportTarget>({ decode: exportTargetOf, encode: encodedOf })),
)

type PackageManifestFields = {
  readonly name: Schema.String
  readonly version: Schema.String
  readonly exports: Schema.optionalKey<Schema.Union<readonly [Schema.String, Schema.$Record<Schema.String, typeof ExportTargetFromPackageExports>]>>
}

export const PackageManifest: Schema.Struct<PackageManifestFields> = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  exports: Schema.optionalKey(Schema.Union([Schema.String, Schema.Record(Schema.String, ExportTargetFromPackageExports)])),
})
export type PackageManifest = typeof PackageManifest.Type

export type PackageManifestFromJsonText = Schema.Codec<PackageManifest, string>

/** package.json's encoding: decode accepts any key order, encode writes canonical bytes. */
export const PackageManifestFromJsonText: PackageManifestFromJsonText = canonicalJsonTextOf(PackageManifest)
