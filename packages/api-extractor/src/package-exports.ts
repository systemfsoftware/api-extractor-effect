import { Schema } from 'effect'
import type { PackageEntryPoint } from './request.schema.js'

export type EntryPointResolution =
  | { readonly ok: true; readonly entries: ReadonlyArray<PackageEntryPoint> }
  | { readonly ok: false; readonly detail: string; readonly change: string }

type RawCandidate = {
  readonly declarationPath: string
  readonly sourcePath: string
  readonly js: boolean
}
type RawExport = {
  readonly exportPath: string
  readonly candidates: ReadonlyArray<RawCandidate>
  readonly wildcard: boolean
}
type RawEntry = {
  readonly exportPath: string
  readonly entryPoint: string
  readonly rawEntryPoint?: string
  readonly requestPaths: ReadonlyArray<string>
  readonly wildcard: boolean
}
type RawExports = {
  readonly entries: ReadonlyArray<RawExport>
  readonly wildcardIssues: ReadonlyArray<string>
}
type StagedMapping = {
  readonly commonFolder: string
  readonly declarationsFolder: string
}

export const commonFolderOf = (paths: ReadonlyArray<string>): string => {
  const folders = paths.map((path) => path.split('/').slice(0, -1))
  const first = folders[0]
  if (first === undefined) return ''
  const common = [...first]
  folders.slice(1).forEach((segments) => {
    let index = 0
    while (index < common.length && index < segments.length && common[index] === segments[index]) index += 1
    common.length = index
  })
  return common.join('/')
}
const folderPathOf = (value: string): string => {
  const normalized = normalizePath(value).replace(/\/+$/, '')
  return normalized === '.' ? '' : normalized
}
const isInOrSame = (child: string, parent: string): boolean =>
  parent === '' || child === parent || child.startsWith(`${parent}/`)
const stagedMappingOf = (input: {
  readonly entries: ReadonlyArray<RawExport>
  readonly declarationsFolder: string | undefined
}): StagedMapping | undefined => {
  if (input.declarationsFolder === undefined) return undefined
  const paths = input.entries.filter((entry) => !entry.wildcard)
    .flatMap((entry) => entry.candidates.map((candidate) => candidate.declarationPath))
  return { commonFolder: commonFolderOf(paths), declarationsFolder: folderPathOf(input.declarationsFolder) }
}
const stagedPathOf = (mapping: StagedMapping, declarationPath: string): string => {
  const relative = mapping.commonFolder === ''
    ? declarationPath
    : declarationPath.slice(mapping.commonFolder.length + 1)
  return mapping.declarationsFolder === '' ? relative : `${mapping.declarationsFolder}/${relative}`
}
const mappedDeclarationPathOf = (mapping: StagedMapping | undefined, declarationPath: string): string =>
  mapping === undefined ? declarationPath : stagedPathOf(mapping, declarationPath)

export const declarationsFolderConflictOf = (input: {
  readonly declarationsFolder?: string | undefined
  readonly entries: ReadonlyArray<{ readonly entryPoint: string }>
}): { readonly declarationsFolder: string; readonly outputFolder: string } | undefined => {
  if (input.declarationsFolder === undefined) return undefined
  const declarations = folderPathOf(input.declarationsFolder)
  const output = commonFolderOf(input.entries.map((entry) => entry.entryPoint))
  if (!isInOrSame(declarations, output) && !isInOrSame(output, declarations)) return undefined
  return { declarationsFolder: input.declarationsFolder, outputFolder: output === '' ? '.' : output }
}

const isDeclarationPath = (value: string): boolean => /\.d\.[cm]?ts$/.test(value)
const normalizePath = (value: string): string => (value.startsWith('./') ? value.slice(2) : value)
const isRecord = (value: Schema.Json | undefined): value is Schema.JsonObject => Schema.is(Schema.JsonObject)(value)
const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray => Array.isArray(value)

const jsDeclarationPath = (value: string): string | undefined => {
  if (value.endsWith('.mjs')) return `${value.slice(0, -4)}.d.mts`
  if (value.endsWith('.cjs')) return `${value.slice(0, -4)}.d.cts`
  if (value.endsWith('.jsx')) return `${value.slice(0, -4)}.d.ts`
  if (value.endsWith('.js')) return `${value.slice(0, -3)}.d.ts`
  return undefined
}
const candidateOf = (value: string): RawCandidate | undefined => {
  const normalized = normalizePath(value)
  if (isDeclarationPath(normalized)) {
    return { declarationPath: normalized, sourcePath: normalized, js: false }
  }
  const declarationPath = jsDeclarationPath(normalized)
  return declarationPath === undefined
    ? undefined
    : { declarationPath, sourcePath: normalized, js: true }
}
const targetCandidatesOf = (value: Schema.Json | undefined): ReadonlyArray<RawCandidate> => {
  if (typeof value === 'string') {
    const candidate = candidateOf(value)
    return candidate === undefined ? [] : [candidate]
  }
  if (isJsonArray(value)) return value.flatMap(targetCandidatesOf)
  if (!isRecord(value)) return []
  if (Object.hasOwn(value, 'types')) return targetCandidatesOf(value['types'])
  return Object.values(value).flatMap((nested) => targetCandidatesOf(nested))
}
const rawExportsOf = (value: Schema.Json | undefined, exportsPresent: boolean): RawExports => {
  if (!exportsPresent || value === undefined) return { entries: [], wildcardIssues: [] }
  if (!isRecord(value) || !Object.keys(value).some((key) => key.startsWith('.'))) {
    const candidates = targetCandidatesOf(value)
    return {
      entries: candidates.length === 0 ? [] : [{ exportPath: '.', candidates, wildcard: false }],
      wildcardIssues: [],
    }
  }
  const entries = Object.entries(value).filter(([exportPath]) => exportPath.startsWith('.')).map(([exportPath, target]) => ({
    exportPath,
    candidates: targetCandidatesOf(target),
    wildcard: exportPath.includes('*'),
  }))
  const wildcardIssues = entries
    .filter((entry) => entry.wildcard && entry.candidates.length > 0)
    .map((entry) => entry.exportPath)
  return { entries, wildcardIssues }
}

export const jsDeclarationCandidatesOf = (input: {
  readonly exportsValue: Schema.Json | undefined
  readonly exportsPresent: boolean
  readonly declarationsFolder?: string | undefined
}): ReadonlyArray<string> => {
  const raw = rawExportsOf(input.exportsValue, input.exportsPresent)
  const mapping = stagedMappingOf({ entries: raw.entries, declarationsFolder: input.declarationsFolder })
  const paths = new Set<string>()
  raw.entries.forEach((entry) => {
    if (entry.wildcard) return
    entry.candidates.forEach((candidate) => {
      if (candidate.js) paths.add(mappedDeclarationPathOf(mapping, candidate.declarationPath))
    })
  })
  return [...paths].sort()
}

const comparedExportPaths = (left: RawEntry, right: RawEntry): number =>
  left.exportPath < right.exportPath ? -1 : left.exportPath > right.exportPath ? 1 : 0
const mismatch = (detail: string, change: string): EntryPointResolution => ({ ok: false, detail, change })
const entriesDescription = (entries: ReadonlyArray<PackageEntryPoint>): string =>
  entries.map((entry) => `${entry.exportPath} -> ${entry.entryPoint}`).join(', ')
const sortedUnique = (values: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set(values)].sort()
const rawEntryOf = (
  raw: RawExport,
  existingDeclarations: ReadonlySet<string>,
  mapping: StagedMapping | undefined,
): RawEntry | EntryPointResolution | undefined => {
  const active = raw.candidates.filter((candidate) =>
    !candidate.js || existingDeclarations.has(mappedDeclarationPathOf(mapping, candidate.declarationPath)))
  const declarations = sortedUnique(active.map((candidate) => candidate.declarationPath))
  const first = declarations[0]
  if (first === undefined) return undefined
  const second = declarations[1]
  if (second !== undefined) {
    return mismatch(
      `package.json "exports" entry "${raw.exportPath}" names two different declaration files under different conditions: ${declarations.map((path) => `"${path}"`).join(', ')}`,
      `Make "${raw.exportPath}" name one declaration file under all conditions, or split the declarations into separate export subpaths.`,
    )
  }
  const rawEntryPoint = mapping === undefined ? undefined : stagedPathOf(mapping, first)
  return {
    exportPath: raw.exportPath,
    entryPoint: first,
    ...(rawEntryPoint === undefined ? {} : { rawEntryPoint }),
    requestPaths: sortedUnique(active.flatMap((candidate) => [candidate.declarationPath, candidate.sourcePath])),
    wildcard: raw.wildcard,
  }
}
const isResolution = (value: RawEntry | EntryPointResolution): value is EntryPointResolution =>
  'ok' in value
const isDefined = <T>(value: T | undefined): value is T => value !== undefined

export const resolvePackageEntryPoints = (input: {
  readonly exportsValue: Schema.Json | undefined
  readonly exportsPresent: boolean
  readonly entryPoint: string | undefined
  readonly existingDeclarations?: ReadonlySet<string>
  readonly declarationsFolder?: string | undefined
}): EntryPointResolution => {
  const rawExports = rawExportsOf(input.exportsValue, input.exportsPresent)
  const mapping = stagedMappingOf({ entries: rawExports.entries, declarationsFolder: input.declarationsFolder })
  const wildcard = rawExports.wildcardIssues[0]
  if (wildcard !== undefined) {
    return mismatch(
      `package.json "exports" entry "${wildcard}" is a wildcard pattern and cannot be extracted as one typed entry`,
      'Replace the wildcard export with explicit typed entries for each declaration file.',
    )
  }
  const existing = input.existingDeclarations ?? new Set<string>()
  const resolved = rawExports.entries
    .filter((entry) => !entry.wildcard)
    .map((entry) => rawEntryOf(entry, existing, mapping))
    .filter(isDefined)
  const issue = resolved.find(isResolution)
  if (issue !== undefined) return issue
  const raw = resolved.filter((entry): entry is RawEntry => !isResolution(entry)).sort(comparedExportPaths)
  if (raw.length > 0) {
    const requested = input.entryPoint === undefined ? undefined : normalizePath(input.entryPoint)
    if (requested !== undefined && !raw.some((entry) => entry.requestPaths.includes(requested))) {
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
        exportPath: entry.exportPath,
        entryPoint: entry.entryPoint,
        ...(entry.rawEntryPoint === undefined ? {} : { rawEntryPoint: entry.rawEntryPoint }),
        label: labelOf(entry),
        declaredInExports: true,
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
  const singleMapping = stagedMappingOf({
    entries: [{ exportPath: '.', candidates: [{ declarationPath: entryPoint, sourcePath: entryPoint, js: false }], wildcard: false }],
    declarationsFolder: input.declarationsFolder,
  })
  return {
    ok: true,
    entries: [{
      exportPath: '.',
      entryPoint,
      ...(singleMapping === undefined ? {} : { rawEntryPoint: stagedPathOf(singleMapping, entryPoint) }),
      label: input.entryPoint,
      declaredInExports: false,
    }],
  }
}
