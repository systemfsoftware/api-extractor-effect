import type { ImportInfo } from './model.js'

export type MutableImportDescriptor = {
  readonly key: string
  readonly modulePath: string
  importKind: ImportInfo['importKind']
  exportName: string
  localName: string
  synthetic: boolean
  isTypeOnlyEverywhere: boolean
  typeOnlyStyle?: 'phase' | 'inline'
}
export type DescriptorOptions = {
  readonly modulePath: string
  readonly importKind: ImportInfo['importKind']
  readonly exportName: string
  readonly localName: string
  readonly isTypeOnly: boolean
  readonly typeOnlyStyle?: 'phase' | 'inline'
  readonly synthetic?: boolean
}
export type ImportDescriptorTable = {
  readonly get: (key: string) => MutableImportDescriptor | undefined
  readonly ensure: (options: DescriptorOptions) => MutableImportDescriptor
  readonly values: () => IterableIterator<MutableImportDescriptor>
}

const isStarOrEquals = (kind: ImportInfo['importKind']): boolean => kind === 'star' || kind === 'equals'
const starOrEqualsSuffix = (kind: ImportInfo['importKind']): string => (kind === 'star' ? '*' : '=')
const nonImportTypeSuffix = (options: DescriptorOptions): string =>
  isStarOrEquals(options.importKind) ? starOrEqualsSuffix(options.importKind) : options.exportName
const firstDotSegment = (text: string): string => text.split('.')[0] ?? text
const suffixOf = (options: DescriptorOptions): string =>
  options.importKind === 'importType' ? firstDotSegment(options.exportName) : nonImportTypeSuffix(options)
const descriptorKey = (options: DescriptorOptions): string => `${options.modulePath}:${suffixOf(options)}`
const adoptSourceIdentity = (descriptor: MutableImportDescriptor, options: DescriptorOptions): void => {
  if (!descriptor.synthetic || options.synthetic === true) return
  descriptor.importKind = options.importKind
  descriptor.exportName = options.exportName
  descriptor.localName = options.localName
  descriptor.synthetic = false
  if (options.typeOnlyStyle !== undefined) descriptor.typeOnlyStyle = options.typeOnlyStyle
}
const updateDescriptor = (
  descriptor: MutableImportDescriptor, options: DescriptorOptions,
): MutableImportDescriptor => {
  adoptSourceIdentity(descriptor, options)
  descriptor.isTypeOnlyEverywhere = descriptor.isTypeOnlyEverywhere && options.isTypeOnly
  if (descriptor.typeOnlyStyle === undefined && options.typeOnlyStyle !== undefined) {
    descriptor.typeOnlyStyle = options.typeOnlyStyle
  }
  return descriptor
}
const insertDescriptor = (byKey: Map<string, MutableImportDescriptor>, options: DescriptorOptions, key: string): MutableImportDescriptor => {
  const descriptor: MutableImportDescriptor = {
    key, modulePath: options.modulePath, importKind: options.importKind, exportName: options.exportName,
    localName: options.localName, synthetic: options.synthetic === true,
    isTypeOnlyEverywhere: options.isTypeOnly,
    ...(options.typeOnlyStyle === undefined ? {} : { typeOnlyStyle: options.typeOnlyStyle }),
  }
  byKey.set(key, descriptor)
  return descriptor
}
const ensureDescriptor = (byKey: Map<string, MutableImportDescriptor>, options: DescriptorOptions): MutableImportDescriptor => {
  const key = descriptorKey(options)
  const existing = byKey.get(key)
  if (existing !== undefined) return updateDescriptor(existing, options)
  return insertDescriptor(byKey, options, key)
}
export const makeDescriptorTable = (): ImportDescriptorTable => {
  const byKey = new Map<string, MutableImportDescriptor>()
  return { get: (key) => byKey.get(key), ensure: (options) => ensureDescriptor(byKey, options), values: () => byKey.values() }
}
