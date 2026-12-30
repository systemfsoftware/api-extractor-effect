import { Schema } from 'effect'
import type { PackageEntryPoint } from './request.schema.js'

export type EntryPointResolution =
  | { readonly ok: true; readonly entries: ReadonlyArray<PackageEntryPoint> }
  | { readonly ok: false; readonly detail: string; readonly change: string }

type RawEntry = { readonly exportPath: string; readonly entryPoint: string }
const isDeclarationPath = (value: string): boolean => /\.d\.[cm]?ts$/.test(value)
const normalizePath = (value: string): string => (value.startsWith('./') ? value.slice(2) : value)
const isRecord = (value: Schema.Json | undefined): value is Schema.JsonObject => Schema.is(Schema.JsonObject)(value)
const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray => Array.isArray(value)

const typesPathOf = (value: Schema.Json | undefined): string | undefined => {
  if (typeof value === 'string') return isDeclarationPath(value) ? normalizePath(value) : undefined
  if (isJsonArray(value)) {
    for (const item of value) {
      const found = typesPathOf(item)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (!isRecord(value)) return undefined
  if (Object.hasOwn(value, 'types')) {
    const found = typesPathOf(value['types'])
    if (found !== undefined) return found
  }
  for (const nested of Object.values(value)) {
    const found = typesPathOf(nested)
    if (found !== undefined) return found
  }
  return undefined
}
const subpathEntriesOf = (value: Schema.JsonObject): ReadonlyArray<RawEntry> =>
  Object.entries(value).flatMap(([exportPath, target]) => {
    if (!exportPath.startsWith('.') || exportPath.includes('*')) return []
    const entryPoint = typesPathOf(target)
    return entryPoint === undefined ? [] : [{ exportPath, entryPoint }]
  })
const entriesOfExports = (value: Schema.Json | undefined): ReadonlyArray<RawEntry> => {
  if (isRecord(value)) {
    const subpaths = subpathEntriesOf(value)
    if (subpaths.length > 0) return subpaths
  }
  const root = typesPathOf(value)
  return root === undefined ? [] : [{ exportPath: '.', entryPoint: root }]
}
const comparedExportPaths = (left: RawEntry, right: RawEntry): number =>
  left.exportPath < right.exportPath ? -1 : left.exportPath > right.exportPath ? 1 : 0
const mismatch = (detail: string, change: string): EntryPointResolution => ({ ok: false, detail, change })
const entriesDescription = (entries: ReadonlyArray<PackageEntryPoint>): string =>
  entries.map((entry) => `${entry.exportPath} -> ${entry.entryPoint}`).join(', ')

export const resolvePackageEntryPoints = (input: {
  readonly exportsValue: Schema.Json | undefined
  readonly exportsPresent: boolean
  readonly entryPoint: string | undefined
}): EntryPointResolution => {
  const raw = input.exportsPresent ? [...entriesOfExports(input.exportsValue)].sort(comparedExportPaths) : []
  if (raw.length > 0) {
    const requested = input.entryPoint === undefined ? undefined : normalizePath(input.entryPoint)
    if (requested !== undefined && !raw.some((entry) => entry.entryPoint === requested)) {
      const declared = raw.map((entry) => ({ ...entry, label: entry.exportPath, declaredInExports: true }))
      return mismatch(
        `the request entry point "${input.entryPoint}" is not a typed entry in package.json "exports" (${entriesDescription(declared)})`,
        `Set entryPoint to one of those files or add "${input.entryPoint}" to package.json "exports".`,
      )
    }
    const labelOf = (entry: RawEntry): string =>
      raw.length === 1 ? (requested ?? entry.entryPoint) : entry.exportPath
    return {
      ok: true,
      entries: raw.map((entry) => ({
        ...entry, label: labelOf(entry), declaredInExports: true,
      })),
    }
  }
  if (input.exportsPresent) {
    return mismatch(
      'package.json "exports" has no typed entry',
      'Add a typed export ("types" pointing to a .d.ts, .d.mts or .d.cts file) to package.json "exports", or remove "exports" to use the request entryPoint.',
    )
  }
  if (input.entryPoint === undefined) {
    return mismatch(
      'package.json has no "exports" and the request has no entryPoint',
      'Add a typed export ("types" pointing to a .d.ts, .d.mts or .d.cts file) to package.json "exports", or pass entryPoint in the request.',
    )
  }
  const entryPoint = normalizePath(input.entryPoint)
  return { ok: true, entries: [{ exportPath: '.', entryPoint, label: input.entryPoint, declaredInExports: false }] }
}
