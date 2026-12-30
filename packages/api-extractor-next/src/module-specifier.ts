import type { ApiModel } from './model.js'

export type RelativeModuleSpecifierFinding = {
  readonly declaration: string
  readonly modulePath: string
  readonly reason: string
}
const RELATIVE_PREFIXES: ReadonlyArray<string> = ['./', '../', '.\\', '..\\']
export const isRelativeModuleSpecifier = (modulePath: string): boolean =>
  modulePath === '.' || modulePath === '..' ||
  RELATIVE_PREFIXES.some((prefix) => modulePath.startsWith(prefix))
const relativeReasonOf = (modulePath: string): string =>
  `a report and a rollup are single files, so the relative module specifier "${modulePath}" cannot be written`
const importFindingOf = (model: ApiModel): RelativeModuleSpecifierFinding | undefined => {
  const entity = model.entities.find((item) => {
    const modulePath = item.importInfo?.modulePath
    return modulePath !== undefined && isRelativeModuleSpecifier(modulePath)
  })
  const modulePath = entity?.importInfo?.modulePath
  return entity === undefined || modulePath === undefined
    ? undefined
    : { declaration: entity.localName, modulePath, reason: relativeReasonOf(modulePath) }
}
const starFindingOf = (model: ApiModel): RelativeModuleSpecifierFinding | undefined => {
  const entry = model.starExportedExternalModulePaths.find((item) => isRelativeModuleSpecifier(item.path))
  return entry === undefined
    ? undefined
    : {
        declaration: `export * from '${entry.path}'`, modulePath: entry.path,
        reason: relativeReasonOf(entry.path),
      }
}
export const relativeModuleSpecifierFindingOf = (model: ApiModel): RelativeModuleSpecifierFinding | undefined =>
  importFindingOf(model) ?? starFindingOf(model)
