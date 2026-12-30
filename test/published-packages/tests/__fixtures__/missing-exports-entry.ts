import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'

export type MissingExportItem = {
  readonly typeName: string
  readonly declaration: string
  readonly emittedName: string
  readonly localName: string
  readonly sourceFile: string
}

export type MissingExportsEntryResult = {
  readonly entry: string
  readonly exportedNames: ReadonlyArray<string>
}

const relativeSpecifierOf = (fromFile: string, toFile: string): string => {
  const relativePath = relative(dirname(fromFile), toFile).split(sep).join('/')
  const mapped = relativePath.replace(/\.d\.mts$/, '.mjs').replace(/\.d\.cts$/, '.cjs').replace(/\.d\.ts$/, '.js')
  return mapped.startsWith('.') ? mapped : `./${mapped}`
}

const altEntryPathOf = (entryPath: string): string => {
  if (entryPath.endsWith('.d.mts')) return resolve(dirname(entryPath), 'missing-exports-entry.d.mts')
  if (entryPath.endsWith('.d.cts')) return resolve(dirname(entryPath), 'missing-exports-entry.d.cts')
  return resolve(dirname(entryPath), 'missing-exports-entry.d.ts')
}

export const buildMissingExportsEntry = (input: {
  readonly folder: string
  readonly entry: string
  readonly missing: ReadonlyArray<MissingExportItem>
}): MissingExportsEntryResult => {
  const entryPath = resolve(input.folder, input.entry)
  const locations = new Map<string, { readonly file: string; readonly localName: string }>()
  input.missing.forEach((item) => {
    if (locations.has(item.emittedName)) return
    if (item.sourceFile === '') {
      throw new Error(`missing type "${item.typeName}" has no local source declaration`)
    }
    locations.set(item.emittedName, {
      file: resolve(input.folder, item.sourceFile),
      localName: item.localName,
    })
  })
  const entryLines: Array<string> = []
  const pendingExports = new Map<string, Array<{ readonly localName: string; readonly alias: string }>>()
  const exportedNames: Array<string> = []
  locations.forEach((location, emittedName) => {
    const index = exportedNames.length
    if (location.file === entryPath) {
      entryLines.push(
        location.localName === emittedName
          ? `export { ${location.localName} };`
          : `export { ${location.localName} as ${emittedName} };`,
      )
    } else {
      const alias = `__missing_export_${index}`
      const pending = pendingExports.get(location.file) ?? []
      pending.push({ localName: location.localName, alias })
      pendingExports.set(location.file, pending)
      entryLines.push(
        `export { ${alias} as ${emittedName} } from '${relativeSpecifierOf(entryPath, location.file)}';`,
      )
    }
    exportedNames.push(emittedName)
  })
  pendingExports.forEach((exports, file) => {
    const lines = exports.map(({ localName, alias }) => `export { ${localName} as ${alias} };`)
    writeFileSync(file, `${readFileSync(file, 'utf8')}\n${lines.join('\n')}\n`)
  })
  const altEntryPath = altEntryPathOf(entryPath)
  writeFileSync(altEntryPath, `${readFileSync(entryPath, 'utf8')}\n${entryLines.join('\n')}\n`)
  const entry = relative(resolve(input.folder), altEntryPath).split(sep).join('/')
  return { entry, exportedNames }
}
