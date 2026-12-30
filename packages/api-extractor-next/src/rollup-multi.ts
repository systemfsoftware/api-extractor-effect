import { makeWriter } from './indented-writer.js'
import type { ApiModel, Entity, EntryPointFacts } from './model.js'
import type { EntryRollupFile, RollupFile, RollupFiles, RollupVariant } from './request.schema.js'
import {
  renderSharedEntity, rollupContextOf, writeRollupPreamble,
} from './rollup.js'
import { entityLevel, keptEntityIdsOf, reachableEntitiesOf } from './rollup-trimming.js'

const SHARED_FILE_NAME = 'shared.d.ts'
const TRAILING_DTS = /\.d\.ts$/
const entryFileNameOf = (exportPath: string, used: Set<string>): string => {
  const base = exportPath === '.' ? 'index.d.ts' : `${exportPath.replace(/^\.\//, '')}.d.ts`
  let candidate = base
  let suffix = 2
  while (used.has(candidate)) {
    candidate = `${base.slice(0, -'.d.ts'.length)}-${suffix}.d.ts`
    suffix += 1
  }
  used.add(candidate)
  return candidate
}
const dirNameOf = (file: string): string => {
  const slash = file.lastIndexOf('/')
  return slash === -1 ? '' : file.slice(0, slash)
}
const relativeModuleOf = (fromFile: string, toFile: string): string => {
  const fromParts = dirNameOf(fromFile).split('/').filter((part) => part !== '')
  const toParts = toFile.split('/')
  let common = 0
  while (common < fromParts.length && common < toParts.length - 1 &&
    fromParts[common] === toParts[common]) {
    common += 1
  }
  const up = '../'.repeat(fromParts.length - common)
  const rest = toParts.slice(common).join('/')
  const joined = up + rest
  const prefixed = joined.startsWith('.') ? joined : `./${joined}`
  return prefixed.replace(TRAILING_DTS, '.js')
}
const sharedExportableIdsOf = (
  model: ApiModel,
  byId: ReadonlyMap<string, Entity>,
  kept: ReadonlySet<string>,
  threshold: number,
): ReadonlySet<string> => {
  const exported = new Set<string>()
  model.entries.forEach((entry) => entry.entryExports.forEach((item) => {
    const entity = byId.get(item.entityId)
    if (entity !== undefined && kept.has(item.entityId) && entityLevel(entity) >= threshold) {
      exported.add(item.entityId)
    }
  }))
  return exported
}
const sharedRollupTextOf = (
  model: ApiModel,
  variant: RollupVariant,
  omitTrimmingComments: boolean,
): string => {
  const context = rollupContextOf(model, variant, omitTrimmingComments)
  const reachable = reachableEntitiesOf({ model, byId: context.byId })
  const kept = keptEntityIdsOf({ reachable, byId: context.byId, threshold: context.threshold })
  const sharedExported = sharedExportableIdsOf(model, context.byId, kept, context.threshold)
  const writer = makeWriter()
  writeRollupPreamble(writer, model, reachable, kept)
  let wroteClause = false
  for (const entity of reachable) {
    if (entity.kind === 'import') {
      if (!kept.has(entity.id)) continue
      if (sharedExported.has(entity.id)) {
        writer.ensureSkippedLine()
        writer.writeLine(`export { ${entity.rollupNameForEmit} };`)
        wroteClause = true
      }
      continue
    }
    const included = entityLevel(entity) >= context.threshold
    if (!kept.has(entity.id)) {
      if (!context.omitTrimmingComments) {
        writer.ensureSkippedLine()
        writer.writeLine(`/* Excluded from this release type: ${entity.rollupNameForEmit} */`)
      }
      continue
    }
    renderSharedEntity(writer, entity, context, !included)
    if (sharedExported.has(entity.id)) {
      writer.ensureSkippedLine()
      writer.writeLine(`export { ${entity.rollupNameForEmit} };`)
      wroteClause = true
    }
  }
  if (!wroteClause) {
    writer.ensureSkippedLine()
    writer.writeLine('export { }')
  }
  return writer.toString().replace(/ +$/gm, '')
}
const thinRollupTextOf = (
  entry: EntryPointFacts,
  fileName: string,
  context: ReturnType<typeof rollupContextOf>,
  sharedExported: ReadonlySet<string>,
): string => {
  const specifier = relativeModuleOf(fileName, SHARED_FILE_NAME)
  const lines: Array<string> = []
  entry.entryExports.forEach((item) => {
    if (!sharedExported.has(item.entityId)) return
    const entity = context.byId.get(item.entityId)
    if (entity === undefined) return
    const name = entity.rollupNameForEmit
    const clause = name === item.exportName ? name : `${name} as ${item.exportName}`
    const typeOnly = item.typeOnly === true
    if (item.exportName === 'default') {
      lines.push(`${typeOnly ? 'export type' : 'export'} { ${clause.replace(/ as default$/, ' as default')} } from '${specifier}';`)
    } else {
      lines.push(`${typeOnly ? 'export type' : 'export'} { ${clause} } from '${specifier}';`)
    }
  })
  entry.starExportedExternalModulePaths.forEach((star) => {
    lines.push(`${star.typeOnly ? 'export type' : 'export'} * from "${star.path}";`)
  })
  if (lines.length === 0) lines.push('export { }')
  return `${lines.join('\n')}\n`
}
export const formatRollupFiles = (options: {
  readonly model: ApiModel
  readonly variant: RollupVariant
  readonly omitTrimmingComments?: boolean
}): RollupFiles => {
  const context = rollupContextOf(options.model, options.variant, options.omitTrimmingComments === true)
  const reachable = reachableEntitiesOf({ model: options.model, byId: context.byId })
  const kept = keptEntityIdsOf({ reachable, byId: context.byId, threshold: context.threshold })
  const sharedExported = sharedExportableIdsOf(options.model, context.byId, kept, context.threshold)
  const usedNames = new Set<string>([SHARED_FILE_NAME])
  const entries: Array<EntryRollupFile> = options.model.entries.map((entry) => {
    const fileName = entryFileNameOf(entry.exportPath, usedNames)
    return {
      exportPath: entry.exportPath,
      fileName,
      text: thinRollupTextOf(entry, fileName, context, sharedExported),
    }
  })
  const shared: RollupFile = {
    fileName: SHARED_FILE_NAME,
    text: sharedRollupTextOf(options.model, options.variant, options.omitTrimmingComments === true),
  }
  return { shared, entries }
}
