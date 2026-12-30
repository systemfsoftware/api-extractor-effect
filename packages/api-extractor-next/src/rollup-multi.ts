import { Order } from 'effect'
import { makeWriter } from './indented-writer.js'
import type { ApiModel, Augmentation, Entity, EntryPointFacts } from './model.js'
import { commonFolderOf } from './package-exports.js'
import { entityIdsOfPieces } from './piece-ids.js'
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
const ownerPathsOf = (
  allOwnerPaths: ReadonlyArray<string>,
  owners: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  owners.length === 0
    ? allOwnerPaths
    : [...new Set(owners)].sort((left, right) => Order.String(left, right))
const extraFileNameOf = (input: {
  readonly sharedFileName: string
  readonly ordinal: number
  readonly reserved: Set<string>
}): string => {
  const slash = input.sharedFileName.lastIndexOf('/')
  const folder = slash === -1 ? '' : `${input.sharedFileName.slice(0, slash + 1)}`
  const extension = declarationExtensionOf(input.sharedFileName)
  const nameOf = (slot: number): string =>
    `${folder}augmentation${slot === 1 ? '' : `-${slot}`}${extension}`
  let slot = input.ordinal
  let candidate = nameOf(slot)
  while (input.reserved.has(candidate)) {
    slot += 1
    candidate = nameOf(slot)
  }
  input.reserved.add(candidate)
  return candidate
}
const augmentationRefsOf = (augmentation: Augmentation): ReadonlyArray<string> =>
  [...new Set(entityIdsOfPieces(() => true)(augmentation.declaration.content))]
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
  readonly sharedAugmentations: ReadonlyArray<Augmentation>
  readonly extraExported: ReadonlySet<string>
}): string => {
  const { model, context, reachable, kept, sharedExported, sharedAugmentations, extraExported } = input
  const writer = makeWriter()
  writeRollupPreamble({ writer, model, reachable, kept })
  let wroteClause = false
  for (const entity of reachable) {
    if (entity.kind === 'import') {
      if (!kept.has(entity.id)) continue
      if (sharedExported.has(entity.id) || extraExported.has(entity.id)) {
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
    if (sharedExported.has(entity.id) || extraExported.has(entity.id)) {
      writer.ensureSkippedLine()
      writer.writeLine(`export { ${entity.rollupNameForEmit} };`)
      wroteClause = true
    }
  }
  writeRollupAugmentations({ writer, augmentations: sharedAugmentations, context })
  if (!wroteClause) {
    writer.ensureSkippedLine()
    writer.writeLine('export { }')
  }
  return writer.toString().replace(/ +$/gm, '')
}
const extraRollupTextOf = (input: {
  readonly context: ReturnType<typeof rollupContextOf>
  readonly kept: ReadonlySet<string>
  readonly augmentations: ReadonlyArray<Augmentation>
  readonly fileName: string
  readonly sharedFileName: string
}): string => {
  const writer = makeWriter()
  writer.setTrimLeadingSpaces(true)
  const ids = input.augmentations.flatMap(augmentationRefsOf)
    .filter((id) => input.kept.has(id) && input.context.byId.has(id))
  const names = [...new Set(ids.map((id) => input.context.names.get(id) ?? ''))]
    .filter((name) => name !== '')
    .sort((left, right) => Order.String(left, right))
  if (names.length > 0) {
    const specifier = relativeModuleOf(input.fileName, input.sharedFileName)
    writer.writeLine(`import { ${names.join(', ')} } from '${specifier}';`)
  }
  writeRollupAugmentations({ writer, augmentations: input.augmentations, context: input.context })
  if (names.length === 0) {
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
  extraSpecifiers: ReadonlyArray<string>,
): string => {
  const specifier = relativeModuleOf(fileName, sharedFileName)
  const sharedLines: Array<string> = []
  entry.entryExports.forEach((item) => {
    if (!sharedExported.has(item.entityId)) return
    const entity = context.byId.get(item.entityId)
    if (entity === undefined) return
    const name = entity.rollupNameForEmit
    const clause = name === item.exportName ? name : `${name} as ${item.exportName}`
    const typeOnly = item.typeOnly === true
    sharedLines.push(`${typeOnly ? 'export type' : 'export'} { ${clause} } from '${specifier}';`)
  })
  const reExportsShared = sharedLines.length > 0
  const starLines = entry.starExportedExternalModulePaths.map((star) =>
    `${star.typeOnly ? 'export type' : 'export'} * from "${star.path}";`)
  const sideEffects = [
    ...(bringsShared && !reExportsShared ? [specifier] : []),
    ...extraSpecifiers,
  ]
  const lines = [
    ...sideEffects.map((sideEffect) => `import '${sideEffect}';`),
    ...sharedLines,
    ...starLines,
  ]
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
  const sharedExported = sharedExportableIdsOf(options.model, context.byId, kept, context.threshold)
  const entriesByFileName = new Map<string, EntryPointFacts>()
  const exportPathsByFileName = new Map<string, Array<string>>()
  options.model.entries.forEach((entry) => {
    if (!entriesByFileName.has(entry.entryPoint)) entriesByFileName.set(entry.entryPoint, entry)
    const paths = exportPathsByFileName.get(entry.entryPoint) ?? []
    if (!paths.includes(entry.exportPath)) paths.push(entry.exportPath)
    exportPathsByFileName.set(entry.entryPoint, paths)
  })
  const sharedFileName = sharedFileNameOf(options.model, new Set(entriesByFileName.keys()))
  const allOwnerPaths = [...new Set(options.model.entries.map((entry) => entry.exportPath))]
    .sort((left, right) => Order.String(left, right))
  const sharedOwnerKey = allOwnerPaths.join('\u0000')
  const groups = new Map<string, { readonly owners: ReadonlyArray<string>; readonly augmentations: Array<Augmentation> }>()
  options.model.augmentations.forEach((augmentation) => {
    const owners = ownerPathsOf(allOwnerPaths, augmentation.owners)
    const key = owners.join('\u0000')
    const group = groups.get(key) ?? { owners, augmentations: [] }
    group.augmentations.push(augmentation)
    groups.set(key, group)
  })
  const sharedAugmentations = groups.get(sharedOwnerKey)?.augmentations ?? []
  const extraGroups = [...groups.entries()]
    .filter(([key]) => key !== sharedOwnerKey)
    .sort(([left], [right]) => Order.String(left, right))
  const reserved = new Set<string>([...entriesByFileName.keys(), sharedFileName])
  const extraImportsByExportPath = new Map<string, Array<string>>()
  const extraExported = new Set<string>()
  const extra: Array<RollupFile> = extraGroups.map(([, group], index) => {
    const fileName = extraFileNameOf({ sharedFileName, ordinal: index + 1, reserved })
    const text = extraRollupTextOf({
      context, kept, augmentations: group.augmentations, fileName, sharedFileName,
    })
    group.owners.forEach((owner) => {
      const imports = extraImportsByExportPath.get(owner) ?? []
      if (!imports.includes(fileName)) imports.push(fileName)
      extraImportsByExportPath.set(owner, imports)
    })
    group.augmentations.forEach((augmentation) => augmentationRefsOf(augmentation).forEach((id) => {
      if (kept.has(id) && context.byId.has(id)) extraExported.add(id)
    }))
    return { fileName, text }
  })
  const bringsShared = sharedAugmentations.length > 0
  const entries: Array<EntryRollupFile> = [...entriesByFileName.values()].map((entry) => {
    const fileName = entry.entryPoint
    const exportPaths = exportPathsByFileName.get(fileName) ?? [entry.exportPath]
    const extraFiles = [...new Set(exportPaths.flatMap((path) => extraImportsByExportPath.get(path) ?? []))]
      .sort((left, right) => Order.String(left, right))
    const extraSpecifiers = extraFiles.map((extraFile) => relativeModuleOf(fileName, extraFile))
    return {
      exportPath: entry.exportPath,
      fileName,
      text: thinRollupTextOf(
        entry, fileName, sharedFileName, context, sharedExported, bringsShared, extraSpecifiers,
      ),
    }
  })
  const shared: RollupFile = {
    fileName: sharedFileName,
    text: sharedRollupTextOf({
      model: options.model,
      context,
      reachable,
      kept,
      sharedExported,
      sharedAugmentations,
      extraExported,
    }),
  }
  return { shared, extra, entries }
}
