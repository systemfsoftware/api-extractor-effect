import { makeWriter } from './indented-writer.js'
import type { ApiModel, Entity, EntryPointFacts } from './model.js'
import { commonFolderOf } from './package-exports.js'
import type { EntryRollupFile, RollupFile, RollupFiles, RollupVariant } from './request.schema.js'
import {
  renderSharedEntity, rollupContextOf, writeRollupAugmentations, writeRollupPreamble,
} from './rollup.js'
import { entityLevel, keptEntityIdsOf, reachableEntitiesOf } from './rollup-trimming.js'

const declarationExtensionOf = (entryPoint: string): string => {
  if (entryPoint.endsWith('.d.mts')) return '.d.mts'
  if (entryPoint.endsWith('.d.cts')) return '.d.cts'
  return '.d.ts'
}
const sharedFileNameOf = (model: ApiModel, entryFileNames: ReadonlySet<string>): string => {
  const folder = commonFolderOf(model.entries.map((entry) => entry.entryPoint))
  const extension = declarationExtensionOf(model.entries[0]?.entryPoint ?? '')
  const stem = folder === '' ? 'shared' : `${folder}/shared`
  let candidate = `${stem}${extension}`
  let suffix = 2
  while (entryFileNames.has(candidate)) {
    candidate = `${stem}-${suffix}${extension}`
    suffix += 1
  }
  return candidate
}
const moduleExtensionOf = (fileName: string): string => {
  if (fileName.endsWith('.d.mts')) return '.mjs'
  if (fileName.endsWith('.d.cts')) return '.cjs'
  return '.js'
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
  const extension = moduleExtensionOf(toFile)
  return prefixed.replace(/\.d\.(?:mts|cts|ts)$/, extension)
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
const sharedRollupTextOf = (input: {
  readonly model: ApiModel
  readonly context: ReturnType<typeof rollupContextOf>
  readonly reachable: ReadonlyArray<Entity>
  readonly kept: ReadonlySet<string>
  readonly sharedExported: ReadonlySet<string>
}): string => {
  const { model, context, reachable, kept, sharedExported } = input
  const writer = makeWriter()
  writeRollupPreamble({ writer, model, reachable, kept })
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
    renderSharedEntity({ writer, entity, context, keptBelowLevel: !included })
    if (sharedExported.has(entity.id)) {
      writer.ensureSkippedLine()
      writer.writeLine(`export { ${entity.rollupNameForEmit} };`)
      wroteClause = true
    }
  }
  writeRollupAugmentations({ writer, augmentations: model.augmentations, context })
  if (!wroteClause) {
    writer.ensureSkippedLine()
    writer.writeLine('export { }')
  }
  return writer.toString().replace(/ +$/gm, '')
}
const thinRollupTextOf = (
  entry: EntryPointFacts,
  fileName: string,
  sharedFileName: string,
  context: ReturnType<typeof rollupContextOf>,
  sharedExported: ReadonlySet<string>,
  bringsShared: boolean,
): string => {
  const specifier = relativeModuleOf(fileName, sharedFileName)
  const lines: Array<string> = []
  entry.entryExports.forEach((item) => {
    if (!sharedExported.has(item.entityId)) return
    const entity = context.byId.get(item.entityId)
    if (entity === undefined) return
    const name = entity.rollupNameForEmit
    const clause = name === item.exportName ? name : `${name} as ${item.exportName}`
    const typeOnly = item.typeOnly === true
    lines.push(`${typeOnly ? 'export type' : 'export'} { ${clause} } from '${specifier}';`)
  })
  const reExportsShared = lines.length > 0
  entry.starExportedExternalModulePaths.forEach((star) => {
    lines.push(`${star.typeOnly ? 'export type' : 'export'} * from "${star.path}";`)
  })
  if (bringsShared && !reExportsShared) lines.unshift(`import '${specifier}';`)
  if (lines.length === 0) lines.push('export { }')
  return `${lines.join('\n')}\n`
}
export const formatRollupFiles = (options: {
  readonly model: ApiModel
  readonly variant: RollupVariant
  readonly omitTrimmingComments?: boolean
}): RollupFiles => {
  const context = rollupContextOf({
    model: options.model, variant: options.variant, omitTrimmingComments: options.omitTrimmingComments === true,
  })
  const reachable = reachableEntitiesOf({ model: options.model, byId: context.byId })
  const kept = keptEntityIdsOf({
    reachable, byId: context.byId, threshold: context.threshold,
    augmentations: options.model.augmentations,
  })
  const bringsShared = options.model.augmentations.length > 0
  const sharedExported = sharedExportableIdsOf(options.model, context.byId, kept, context.threshold)
  const entriesByFileName = new Map<string, EntryPointFacts>()
  options.model.entries.forEach((entry) => {
    if (!entriesByFileName.has(entry.entryPoint)) entriesByFileName.set(entry.entryPoint, entry)
  })
  const sharedFileName = sharedFileNameOf(options.model, new Set(entriesByFileName.keys()))
  const entries: Array<EntryRollupFile> = [...entriesByFileName.values()].map((entry) => {
    const fileName = entry.entryPoint
    return {
      exportPath: entry.exportPath,
      fileName,
      text: thinRollupTextOf(entry, fileName, sharedFileName, context, sharedExported, bringsShared),
    }
  })
  const shared: RollupFile = {
    fileName: sharedFileName,
    text: sharedRollupTextOf({
      model: options.model, context, reachable, kept, sharedExported,
    }),
  }
  return { shared, entries }
}
