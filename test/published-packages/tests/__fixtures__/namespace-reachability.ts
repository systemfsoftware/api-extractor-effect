import ts from 'typescript-5.9'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'

export type NamespaceAlias = {
  readonly alias: string
  readonly name: string
}

export type NamespaceEntryMetadata = {
  readonly aliases: ReadonlyArray<NamespaceAlias>
}

export type NamespaceEntryResult = {
  readonly entry: string
  readonly metadata: NamespaceEntryMetadata
}

type Access =
  | { readonly kind: 'local'; readonly localName: string }
  | { readonly kind: 'path'; readonly path: string }
  | { readonly kind: 'module'; readonly exportName: string; readonly specifier: string }

type DeclarationSymbol = ts.Symbol & { readonly declarations?: ReadonlyArray<ts.Declaration> }
type SourceExport = { readonly localName: string; readonly exportName: string }

const declarationFile = /\.d\.(ts|mts|cts)$/
const identifierName = /^[A-Za-z_$][\w$]*$/
const projectPrefix = (folder: string): string => `${resolve(folder)}${sep}`
const isLocalSource = (sourceFile: ts.SourceFile, folder: string): boolean => {
  const fileName = resolve(sourceFile.fileName)
  const prefix = projectPrefix(folder)
  return fileName.startsWith(prefix) && !fileName.slice(prefix.length).startsWith(`node_modules${sep}`) && declarationFile.test(fileName)
}
const nameOfDeclaration = (declaration: ts.Declaration): string | undefined => {
  if (
    ts.isInterfaceDeclaration(declaration) || ts.isTypeAliasDeclaration(declaration) || ts.isClassDeclaration(declaration)
    || ts.isFunctionDeclaration(declaration) || ts.isEnumDeclaration(declaration) || ts.isModuleDeclaration(declaration)
  ) {
    return declaration.name !== undefined && ts.isIdentifier(declaration.name) ? declaration.name.text : undefined
  }
  if (ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)) return declaration.name.text
  return undefined
}
const isTopLevelDeclaration = (declaration: ts.Declaration): boolean => {
  if (ts.isVariableDeclaration(declaration)) {
    const statement = declaration.parent?.parent
    return statement !== undefined && ts.isVariableStatement(statement) && ts.isSourceFile(statement.parent)
  }
  return ts.isSourceFile(declaration.parent)
}
const declarationOf = (symbol: ts.Symbol | undefined, folder: string): ts.Declaration | undefined => {
  const declarations = (symbol as DeclarationSymbol | undefined)?.declarations ?? []
  return declarations.find((declaration) => isLocalSource(declaration.getSourceFile(), folder) && isTopLevelDeclaration(declaration))
}
const resolveAlias = (checker: ts.TypeChecker, symbol: ts.Symbol | undefined): ts.Symbol | undefined => {
  if (symbol === undefined) return undefined
  return (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : symbol
}
const exportsOf = (checker: ts.TypeChecker, symbol: ts.Symbol): ReadonlyArray<ts.Symbol> => {
  try {
    return checker.getExportsOfModule(symbol)
  } catch {
    return []
  }
}
const isNamespaceSymbol = (checker: ts.TypeChecker, symbol: ts.Symbol | undefined): symbol is ts.Symbol => {
  if (symbol === undefined) return false
  const namespaceFlags = ts.SymbolFlags.NamespaceModule | ts.SymbolFlags.Namespace | ts.SymbolFlags.ValueModule | ts.SymbolFlags.Module
  return (symbol.flags & namespaceFlags) !== 0 && exportsOf(checker, symbol).length > 0
}
const moduleExportsOf = (
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
): ReadonlyArray<{ readonly name: string; readonly target: ts.Symbol | undefined }> => {
  const moduleSymbol = (sourceFile as ts.SourceFile & { readonly symbol?: ts.Symbol }).symbol ?? checker.getSymbolAtLocation(sourceFile)
  if (moduleSymbol === undefined) return []
  return exportsOf(checker, moduleSymbol).map((symbol) => ({ name: symbol.name, target: resolveAlias(checker, symbol) }))
}
const relativeSpecifierOf = (fromFile: string, toFile: string): string => {
  const relativePath = relative(dirname(fromFile), toFile).split(sep).join('/')
  const mapped = relativePath.replace(/\.d\.mts$/, '.mjs').replace(/\.d\.cts$/, '.cjs').replace(/\.d\.ts$/, '.js')
  return mapped.startsWith('.') ? mapped : `./${mapped}`
}
const uniqueName = (base: string, used: ReadonlySet<string>): string => {
  if (identifierName.test(base) && !used.has(base)) return base
  let index = 2
  while (used.has(`${base}_${index}`)) index += 1
  return `${base}_${index}`
}
const altEntryNameFor = (entry: string): string => {
  if (entry.endsWith('.d.mts')) return 'namespaced-entry.d.mts'
  if (entry.endsWith('.d.cts')) return 'namespaced-entry.d.cts'
  return 'namespaced-entry.d.ts'
}
type Analysis = {
  readonly checker: ts.TypeChecker
  readonly program: ts.Program
  readonly entryPath: string
  readonly folder: string
  readonly entrySource: ts.SourceFile
  readonly entryExports: ReadonlyArray<ts.Symbol>
  readonly directTargets: ReadonlySet<ts.Symbol | undefined>
}

const analysisOf = (folder: string, entry: string): Analysis => {
  const entryPath = resolve(folder, entry)
  const program = ts.createProgram([entryPath], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  })
  const entrySource = program.getSourceFile(entryPath)
  if (entrySource === undefined) throw new Error(`entry declaration not loaded: ${entry}`)
  const checker = program.getTypeChecker()
  const moduleSymbol = (entrySource as ts.SourceFile & { readonly symbol?: ts.Symbol }).symbol ?? checker.getSymbolAtLocation(entrySource)
  if (moduleSymbol === undefined) throw new Error(`entry declaration is not a module: ${entry}`)
  const entryExports = exportsOf(checker, moduleSymbol)
  return {
    checker,
    program,
    entryPath,
    folder,
    entrySource,
    entryExports,
    directTargets: new Set(entryExports.map((symbol) => resolveAlias(checker, symbol))),
  }
}

const accessMapOf = (analysis: Analysis): Map<ts.Symbol, Access> => {
  const { checker, entrySource } = analysis
  const access = new Map<ts.Symbol, Access>()
  const setLocal = (symbol: ts.Symbol | undefined, localName: string): void => {
    if (symbol !== undefined && !access.has(symbol)) access.set(symbol, { kind: 'local', localName })
  }
  const exposeNamespacePaths = (symbol: ts.Symbol, prefix: string, depth = 0): void => {
    if (depth > 8) return
    exportsOf(checker, symbol).forEach((exported) => {
      const target = resolveAlias(checker, exported)
      if (target === undefined) return
      if (!access.has(target)) access.set(target, { kind: 'path', path: `${prefix}.${exported.name}` })
      if (isNamespaceSymbol(checker, target)) exposeNamespacePaths(target, `${prefix}.${exported.name}`, depth + 1)
    })
  }
  const addBinding = (symbol: ts.Symbol | undefined, name: string): void => {
    if (symbol === undefined) return
    setLocal(symbol, name)
    if (isNamespaceSymbol(checker, symbol)) exposeNamespacePaths(symbol, name)
  }
  entrySource.statements.forEach((statement) => {
    if (
      ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isClassDeclaration(statement)
      || ts.isFunctionDeclaration(statement) || ts.isEnumDeclaration(statement)
    ) {
      if (statement.name !== undefined) addBinding(checker.getSymbolAtLocation(statement.name), statement.name.text)
      return
    }
    if (ts.isModuleDeclaration(statement)) {
      if (statement.name !== undefined && ts.isIdentifier(statement.name)) {
        addBinding(checker.getSymbolAtLocation(statement.name), statement.name.text)
      }
      return
    }
    if (ts.isVariableStatement(statement)) {
      statement.declarationList.declarations.forEach((declaration) => {
        if (ts.isIdentifier(declaration.name)) addBinding(checker.getSymbolAtLocation(declaration.name), declaration.name.text)
      })
      return
    }
    if (!ts.isImportDeclaration(statement) || statement.importClause === undefined) return
    const clause = statement.importClause
    if (clause.name !== undefined) addBinding(resolveAlias(checker, checker.getSymbolAtLocation(clause.name)), clause.name.text)
    const bindings = clause.namedBindings
    if (bindings === undefined) return
    if (ts.isNamespaceImport(bindings)) {
      addBinding(resolveAlias(checker, checker.getSymbolAtLocation(bindings.name)), bindings.name.text)
      return
    }
    bindings.elements.forEach((element) => {
      addBinding(resolveAlias(checker, checker.getSymbolAtLocation(element.name)), element.name.text)
    })
  })
  return access
}

const moduleAccessOf = (analysis: Analysis): Map<ts.Symbol, Access> => {
  const { checker, entrySource } = analysis
  const access = new Map<ts.Symbol, Access>()
  entrySource.statements.forEach((statement) => {
    if (!ts.isExportDeclaration(statement) || statement.exportClause === undefined || !ts.isNamespaceExport(statement.exportClause)) return
    const specifier = statement.moduleSpecifier
    if (specifier === undefined || !ts.isStringLiteral(specifier)) return
    const moduleFile = checker.getSymbolAtLocation(specifier)?.declarations?.find(
      (declaration): declaration is ts.SourceFile => ts.isSourceFile(declaration),
    )
    const moduleExports = moduleFile === undefined ? [] : moduleExportsOf(checker, moduleFile)
    moduleExports.forEach((exported) => {
      if (exported.target !== undefined && !access.has(exported.target)) {
        access.set(exported.target, { kind: 'module', exportName: exported.name, specifier: specifier.text })
      }
    })
  })
  return access
}

export const buildNamespaceEntry = (input: {
  readonly folder: string
  readonly entry: string
}): NamespaceEntryResult | undefined => {
  const analysis = analysisOf(input.folder, input.entry)
  const { checker, entryPath, folder, entryExports, directTargets } = analysis
  const access = accessMapOf(analysis)
  const moduleAccess = moduleAccessOf(analysis)
  const reachable = new Map<ts.Symbol, { readonly depth: number }>()
  const queue: Array<ts.Symbol> = []
  const queueSymbol = (symbol: ts.Symbol | undefined): void => {
    if (symbol === undefined) return
    if ((symbol.flags & ts.SymbolFlags.Alias) !== 0) return
    queue.push(symbol)
  }
  const addReachable = (symbol: ts.Symbol | undefined): void => {
    if (symbol === undefined || directTargets.has(symbol)) return
    if (declarationOf(symbol, folder) === undefined) return
    if (!reachable.has(symbol)) reachable.set(symbol, { depth: 0 })
    queueSymbol(symbol)
  }
  const enqueueNamespace = (namespace: ts.Symbol, depth: number): void => {
    exportsOf(checker, namespace).forEach((exported) => {
      const target = resolveAlias(checker, exported)
      if (target === undefined) return
      if (isNamespaceSymbol(checker, target)) {
        if (!directTargets.has(target) && declarationOf(target, folder) !== undefined && !reachable.has(target)) reachable.set(target, { depth })
        enqueueNamespace(target, depth + 1)
        queueSymbol(target)
        return
      }
      addReachable(target)
    })
  }
  entryExports.forEach((exported) => {
    const target = resolveAlias(checker, exported)
    if (isNamespaceSymbol(checker, target)) enqueueNamespace(target, 1)
  })
  if (reachable.size === 0) return undefined
  const visited = new Set<ts.Symbol>()
  let cursor = 0
  while (cursor < queue.length) {
    const symbol = queue[cursor]
    cursor += 1
    if (symbol === undefined || visited.has(symbol)) continue
    visited.add(symbol)
    const declarations = (symbol as DeclarationSymbol).declarations ?? []
    declarations.forEach((declaration) => {
      if (!isLocalSource(declaration.getSourceFile(), folder)) return
      const visit = (node: ts.Node): void => {
        if (ts.isIdentifier(node)) {
          const target = resolveAlias(checker, checker.getSymbolAtLocation(node))
          if (target !== undefined && declarationOf(target, folder) !== undefined) {
            addReachable(target)
            if (isNamespaceSymbol(checker, target)) enqueueNamespace(target, 2)
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(declaration)
    })
  }
  const usedNames = new Set(entryExports.map((symbol) => symbol.name))
  const pendingExports = new Map<string, { readonly file: string; readonly exports: Array<SourceExport> }>()
  const entryLines: Array<string> = []
  const aliases: Array<NamespaceAlias> = []
  const sourceFileCache = new Map<string, ReadonlyArray<{ readonly name: string; readonly target: ts.Symbol | undefined }>>()
  const exportsByFile = (sourceFile: ts.SourceFile) => {
    const cached = sourceFileCache.get(sourceFile.fileName)
    if (cached !== undefined) return cached
    const exports = moduleExportsOf(checker, sourceFile)
    sourceFileCache.set(sourceFile.fileName, exports)
    return exports
  }
  const sortedSymbols = [...reachable.keys()].sort((left, right) => {
    const leftDecl = declarationOf(left, folder)
    const rightDecl = declarationOf(right, folder)
    const leftFile = leftDecl?.getSourceFile().fileName ?? ''
    const rightFile = rightDecl?.getSourceFile().fileName ?? ''
    return `${left.name}\0${leftFile}`.localeCompare(`${right.name}\0${rightFile}`)
  })
  sortedSymbols.forEach((symbol) => {
    const declaration = declarationOf(symbol, folder)
    if (declaration === undefined) return
    const sourceFile = declaration.getSourceFile()
    const naturalName = nameOfDeclaration(declaration) ?? symbol.name
    const alias = uniqueName(`__member_${naturalName}`, usedNames)
    usedNames.add(alias)
    aliases.push({ alias, name: naturalName })
    const localAccess = access.get(symbol)
    const module = moduleAccess.get(symbol)
    if (localAccess?.kind === 'local') {
      entryLines.push(localAccess.localName === alias ? `export { ${localAccess.localName} };` : `export { ${localAccess.localName} as ${alias} };`)
      return
    }
    if (localAccess?.kind === 'path') {
      entryLines.push(`export import ${alias} = ${localAccess.path};`)
      return
    }
    if (module?.kind === 'module') {
      entryLines.push(`export { ${module.exportName} as ${alias} } from '${module.specifier}';`)
      return
    }
    if (resolve(sourceFile.fileName) === resolve(entryPath)) {
      entryLines.push(naturalName === alias ? `export { ${naturalName} };` : `export { ${naturalName} as ${alias} };`)
      return
    }
    const existing = exportsByFile(sourceFile).find((exported) => exported.target === symbol)
    if (existing !== undefined) {
      entryLines.push(`export { ${existing.name} as ${alias} } from '${relativeSpecifierOf(entryPath, sourceFile.fileName)}';`)
      return
    }
    const fileExports = pendingExports.get(sourceFile.fileName) ?? { file: sourceFile.fileName, exports: [] }
    const usedInFile = new Set(exportsByFile(sourceFile).map((exported) => exported.name))
    fileExports.exports.forEach((exported) => usedInFile.add(exported.exportName))
    const exportName = uniqueName(naturalName, usedInFile)
    fileExports.exports.push({ localName: naturalName, exportName })
    pendingExports.set(sourceFile.fileName, fileExports)
    entryLines.push(`export { ${exportName} as ${alias} } from '${relativeSpecifierOf(entryPath, sourceFile.fileName)}';`)
  })
  pendingExports.forEach(({ file, exports }) => {
    const text = readFileSync(file, 'utf8')
    const lines = exports.map(({ localName, exportName }) => (localName === exportName ? localName : `${localName} as ${exportName}`))
    writeFileSync(file, `${text}\nexport { ${lines.join(', ')} };\n`)
  })
  const altEntryPath = resolve(dirname(entryPath), altEntryNameFor(input.entry))
  writeFileSync(altEntryPath, `${readFileSync(entryPath, 'utf8')}\n${entryLines.join('\n')}\n`)
  const entry = relative(resolve(folder), altEntryPath).split(sep).join('/')
  return { entry, metadata: { aliases } }
}
