import { Failure } from '@systemfsoftware/effect-machine'
import { Context, Effect, Layer, Path, type Scope } from 'effect'
import {
  API, SymbolFlags, type Checker, type DocumentIdentifier, type NodeHandle, type Program, type Project, type Symbol,
} from 'typescript/async'
import {
  isStringLiteralLikeNode, type FileReference, type Node, type SourceFile, type StringLiteralLikeNode,
} from 'typescript/ast'
import { EntryPointNotFound, ExtractFailure, PackageExportsMismatch, type CompilerFailure } from './errors.schema.js'
import type { CompilerRequest, PackageEntryPoint } from './request.schema.js'

export type CompilerEntrySource = PackageEntryPoint & { readonly sourceFile: SourceFile }
export type CompilerSources = {
  readonly entries: ReadonlyArray<CompilerEntrySource>
  readonly files: ReadonlyArray<SourceFile>
}
export type CompilerMethods = {
  readonly symbolAt: (node: Node) => Effect.Effect<Symbol | undefined, ExtractFailure>
  readonly symbolsAt: (nodes: ReadonlyArray<Node>) => Effect.Effect<ReadonlyArray<Symbol | undefined>, ExtractFailure>
  readonly exportsOf: (moduleSymbol: Symbol) => Effect.Effect<ReadonlyArray<Symbol>, ExtractFailure>
  readonly immediateAlias: (symbol: Symbol) => Effect.Effect<Symbol | undefined, ExtractFailure>
  readonly resolvedModulePath: (specifier: Node, sourceFile: SourceFile) => Effect.Effect<string | undefined, ExtractFailure>
  readonly resolvedTypeReferencePath: (
    directive: FileReference, sourceFile: SourceFile,
  ) => Effect.Effect<string | undefined, ExtractFailure>
  readonly resolveDeclaration: (handle: NodeHandle) => Effect.Effect<Node | undefined, ExtractFailure>
  readonly hasConstructSignatures: (node: Node) => Effect.Effect<boolean, ExtractFailure>
  readonly sourceFiles: Effect.Effect<CompilerSources, ExtractFailure>
  readonly namesInScope: Effect.Effect<ReadonlyArray<string>, ExtractFailure>
}
type OpenedProgram = {
  readonly program: Program
  readonly project: Project
  readonly checker: Checker
  readonly entrySources: ReadonlyArray<CompilerEntrySource>
  readonly projectFolder: string
}

export class Compiler extends Context.Service<Compiler, CompilerMethods>()(
  '@systemfsoftware/api-extractor/compiler.service/Compiler',
) {
  static readonly layer = (
    request: CompilerRequest,
  ): Layer.Layer<Compiler, CompilerFailure, Path.Path> => Layer.effect(Compiler, openCompiler(request))
}

const attempt = <A>(step: string, run: () => Promise<A>): Effect.Effect<A, ExtractFailure> =>
  Effect.tryPromise({ try: run, catch: (cause) => ExtractFailure.make({ step, cause }) })

const closeProgramBestEffort = (program: Program): Effect.Effect<void> =>
  attempt('dispose TypeScript program', () => program.dispose()).pipe(
    Failure.bestEffort('dispose TypeScript program'),
  )
const closeApiBestEffort = (api: API): Effect.Effect<void> =>
  attempt('close TypeScript compiler', () => api.close()).pipe(
    Failure.bestEffort('close TypeScript compiler'),
  )

const isDefinedSource = (sourceFile: SourceFile | undefined): sourceFile is SourceFile => sourceFile !== undefined
const missingEntryFailure = (entry: PackageEntryPoint): CompilerFailure => {
  const missing = EntryPointNotFound.make({ entryPoint: entry.label })
  const sought = entry.rawEntryPoint ?? entry.entryPoint
  const named = entry.rawEntryPoint === undefined
    ? `"${entry.entryPoint}"`
    : `"${entry.entryPoint}" (staged at "${entry.rawEntryPoint}")`
  return entry.declaredInExports
    ? PackageExportsMismatch.make({
      detail: `package.json "exports" entry "${entry.exportPath}" names ${named}, which was not found in the TypeScript program`,
      change: `Add "${sought}" to the tsconfig file or correct the "types" path for "${entry.exportPath}" in package.json "exports".`,
    })
    : missing
}
const entrySourceFileOf = (input: {
  readonly program: Program
  readonly entryPath: string
  readonly entry: PackageEntryPoint
}): Effect.Effect<SourceFile, CompilerFailure> =>
  attempt('read entry source file', () => input.program.getSourceFile(input.entryPath)).pipe(
    Effect.filterOrFail(isDefinedSource, () => missingEntryFailure(input.entry)),
  )

function openCompiler(
  request: CompilerRequest,
): Effect.Effect<CompilerMethods, CompilerFailure, Path.Path | Scope.Scope> {
  return Effect.gen(function* () {
    const path = yield* Path.Path
    const api = yield* Effect.acquireRelease(
      Effect.sync(() => new API()),
      closeApiBestEffort,
    )
    const projectFolder = path.resolve(request.projectFolder)
    const configPath = path.resolve(request.projectFolder, request.tsconfigFilePath)
    const parsed = yield* attempt('read tsconfig', () => api.parseConfigFile(configPath))
    const rootNames: Array<DocumentIdentifier> = [...parsed.fileNames]
    request.entries.forEach((entry) => {
      if (entry.rawEntryPoint === undefined) return
      const rawRoot = path.resolve(request.projectFolder, entry.rawEntryPoint)
      if (!rootNames.includes(rawRoot)) rootNames.push(rawRoot)
    })
    const program = yield* Effect.acquireRelease(
      attempt('create TypeScript program', () => api.createProgram(rootNames, parsed.options)),
      closeProgramBestEffort,
    )
    const entrySources = yield* Effect.forEach(request.entries, (entry) => {
      const entryPath = path.resolve(request.projectFolder, entry.rawEntryPoint ?? entry.entryPoint)
      return entrySourceFileOf({ program, entryPath, entry }).pipe(
        Effect.map((sourceFile) => ({ ...entry, sourceFile })),
      )
    }, { concurrency: 1 })
    const project = program.getProject()
    const opened: OpenedProgram = {
      program, project, checker: project.checker, entrySources, projectFolder,
    }
    return yield* makeCompilerMethods(opened)
  })
}

const packagePrefix = (root: string): string => (root.endsWith('/') ? root : `${root}/`)
const relativeToRoot = (filePath: string, root: string): string => filePath.slice(packagePrefix(root).length)
const startsWithNodeModules = (filePath: string, root: string): boolean =>
  relativeToRoot(filePath, root).startsWith('node_modules/')
const isUnderRoot = (filePath: string, root: string): boolean =>
  filePath === root || filePath.startsWith(packagePrefix(root))
const isPackageFile = (filePath: string, root: string): boolean =>
  isUnderRoot(filePath, root) && !startsWithNodeModules(filePath, root)

const sourceFilesOf = (opened: OpenedProgram): Effect.Effect<CompilerSources, ExtractFailure> =>
  Effect.gen(function* () {
    const names = yield* attempt('list source files', () => opened.program.getSourceFileNames())
    const localNames = names.map(String).filter((filePath) => isPackageFile(filePath, opened.projectFolder))
    const files = yield* Effect.forEach(localNames, (filePath) =>
      attempt('read source file', () => opened.program.getSourceFile(filePath)), { concurrency: 8 })
    return { entries: opened.entrySources, files: files.filter(isDefinedSource) }
  })

const isGlobalDeclarationPath = (path: string): boolean =>
  /(?:^|\/)lib\.[^/]+\.d\.ts$/.test(path) || /(?:^|\/)@types\//.test(path)
const hasGlobalDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) => isGlobalDeclarationPath(String(declaration.path)))
const GLOBAL_NAME_FLAGS = SymbolFlags.Value | SymbolFlags.Type | SymbolFlags.Namespace
const namesInScopeOf = (opened: OpenedProgram): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.forEach(opened.entrySources, (entry) =>
    attempt('read names in scope', () =>
      opened.checker.getSymbolsInScope(entry.sourceFile, GLOBAL_NAME_FLAGS)).pipe(
      Effect.map((symbols) => symbols.filter(hasGlobalDeclaration).map((symbol) => symbol.name)),
    )).pipe(
    Effect.map((names) => [...new Set(names.flat())]),
  )

const resolveStringModulePath = (
  opened: OpenedProgram,
  memo: Map<Node, string>,
  specifier: StringLiteralLikeNode,
  sourceFile: SourceFile,
): Effect.Effect<string | undefined, ExtractFailure> => {
  const cached = memo.get(specifier)
  if (cached !== undefined) return Effect.succeed(cached)
  return attempt('resolve module specifier', () =>
    opened.program.getResolvedModuleFromModuleSpecifier(specifier, sourceFile.fileName)).pipe(
    Effect.map((resolved) => (resolved === undefined ? undefined : resolved.resolvedFileName)),
    Effect.tap((path) => Effect.sync(() => { if (path !== undefined) memo.set(specifier, path) })),
  )
}
const resolvedModulePathOf = (
  opened: OpenedProgram,
  memo: Map<Node, string>,
  specifier: Node,
  sourceFile: SourceFile,
): Effect.Effect<string | undefined, ExtractFailure> =>
  isStringLiteralLikeNode(specifier)
    ? resolveStringModulePath(opened, memo, specifier, sourceFile)
    : Effect.undefined

const makeCompilerMethods = (opened: OpenedProgram): Effect.Effect<CompilerMethods> =>
  Effect.sync(() => {
    const aliasMemo = new Map<number, Symbol>()
    const exportsMemo = new Map<number, ReadonlyArray<Symbol>>()
    const modulePathMemo = new Map<Node, string>()
    const immediateAlias = (symbol: Symbol): Effect.Effect<Symbol | undefined, ExtractFailure> => {
      const cached = aliasMemo.get(symbol.id)
      if (cached !== undefined) return Effect.succeed(cached)
      return attempt('read immediate alias', () => opened.checker.getImmediateAliasedSymbol(symbol)).pipe(
        Effect.tap((alias) => Effect.sync(() => { if (alias !== undefined) aliasMemo.set(symbol.id, alias) })),
      )
    }
    const exportsOf = (moduleSymbol: Symbol): Effect.Effect<ReadonlyArray<Symbol>, ExtractFailure> => {
      const cached = exportsMemo.get(moduleSymbol.id)
      if (cached !== undefined) return Effect.succeed(cached)
      return attempt('read module exports', () => opened.checker.getExportsOfModule(moduleSymbol)).pipe(
        Effect.tap((symbols) => Effect.sync(() => { exportsMemo.set(moduleSymbol.id, symbols) })),
      )
    }
    const symbolsAt = (nodes: ReadonlyArray<Node>): Effect.Effect<ReadonlyArray<Symbol | undefined>, ExtractFailure> =>
      nodes.length === 0
        ? Effect.succeed([])
        : attempt('read symbols at nodes', () => opened.checker.getSymbolAtLocation(nodes))
    const hasConstructSignatures = (node: Node): Effect.Effect<boolean, ExtractFailure> =>
      Effect.gen(function* () {
        const symbol = yield* attempt('read symbol for constructability', () => opened.checker.getSymbolAtLocation(node))
        if (symbol === undefined) return false
        const type = yield* attempt('read type for constructability', () => opened.checker.getTypeOfSymbol(symbol))
        const signatures = yield* attempt('read construct signatures', () => type.getConstructSignatures())
        return signatures.length > 0
      })
    return {
      symbolAt: (node) => attempt('read symbol at node', () => opened.checker.getSymbolAtLocation(node)),
      symbolsAt,
      exportsOf,
      immediateAlias,
      resolvedModulePath: (specifier, sourceFile) => resolvedModulePathOf(opened, modulePathMemo, specifier, sourceFile),
      resolvedTypeReferencePath: (directive, sourceFile) =>
        attempt('resolve type reference directive', () =>
          opened.program.getResolvedTypeReferenceDirectiveFromTypeReferenceDirective(directive, sourceFile.fileName)).pipe(
          Effect.map((resolved) => resolved?.resolvedFileName),
        ),
      resolveDeclaration: (handle) => attempt('resolve declaration', () => handle.resolve(opened.project)),
      hasConstructSignatures,
      sourceFiles: sourceFilesOf(opened),
      namesInScope: namesInScopeOf(opened),
    }
  })

