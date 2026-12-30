import { Failure, Machine } from '@systemfsoftware/effect-machine'
import { Context, Effect, Layer, type Path } from 'effect'
import { API, SymbolFlags, type Checker, type NodeHandle, type Program, type Project, type Symbol } from 'typescript/async'
import { isStringLiteralLikeNode, type Node, type SourceFile, type StringLiteralLikeNode } from 'typescript/ast'
import { EntryPointNotFound, ExtractFailure, type CompilerFailure } from './errors.schema.js'
import type { ExtractReportRequest } from './request.schema.js'

export type CompilerInput = {
  readonly request: ExtractReportRequest
  readonly path: Path.Path
}
export type CompilerSources = {
  readonly entrySourceFile: SourceFile
  readonly files: ReadonlyArray<SourceFile>
}
export type CompilerMethods = {
  readonly symbolAt: (node: Node) => Effect.Effect<Symbol | undefined, ExtractFailure>
  readonly symbolsAt: (nodes: ReadonlyArray<Node>) => Effect.Effect<ReadonlyArray<Symbol | undefined>, ExtractFailure>
  readonly exportsOf: (moduleSymbol: Symbol) => Effect.Effect<ReadonlyArray<Symbol>, ExtractFailure>
  readonly immediateAlias: (symbol: Symbol) => Effect.Effect<Symbol | undefined, ExtractFailure>
  readonly resolvedModulePath: (specifier: Node, sourceFile: SourceFile) => Effect.Effect<string | undefined, ExtractFailure>
  readonly resolveDeclaration: (handle: NodeHandle) => Effect.Effect<Node | undefined, ExtractFailure>
  readonly sourceFiles: Effect.Effect<CompilerSources, ExtractFailure>
  readonly namesInScope: Effect.Effect<ReadonlyArray<string>, ExtractFailure>
}
type CompilerShape = {
  readonly input: () => Effect.Effect<CompilerInput>
  readonly open: (input: CompilerInput) => Effect.Effect<OpenedProgram, CompilerFailure>
  readonly close: (opened: OpenedProgram) => Effect.Effect<void>
  readonly build: (opened: OpenedProgram) => Effect.Effect<CompilerMethods>
}
type OpenedProgram = {
  readonly api: API
  readonly program: Program
  readonly project: Project
  readonly checker: Checker
  readonly entrySourceFile: SourceFile
  readonly entryPath: string
  readonly projectFolder: string
}
const COMPILER_SERVICE_KEY = '@systemfsoftware/api-extractor-next/compiler.service/CompilerApi'

export class Compiler extends Machine.Service<Compiler, CompilerShape>()(COMPILER_SERVICE_KEY) {}
class CompilerApi extends Context.Service<CompilerApi, CompilerMethods>()(COMPILER_SERVICE_KEY) {}

class CompilerServiceUnavailable extends Failure.Defect('CompilerServiceUnavailable', {}) {}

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
const closeResources = (api: API, program: Program | undefined): Effect.Effect<void> =>
  Effect.gen(function* () {
    if (program !== undefined) yield* closeProgramBestEffort(program)
    yield* closeApiBestEffort(api)
  })

const isDefinedSource = (sourceFile: SourceFile | undefined): sourceFile is SourceFile => sourceFile !== undefined
const entrySourceFileOf = (input: {
  readonly program: Program
  readonly entryPath: string
  readonly entryPoint: string
}): Effect.Effect<SourceFile, CompilerFailure> =>
  attempt('read entry source file', () => input.program.getSourceFile(input.entryPath)).pipe(
    Effect.filterOrFail(isDefinedSource, () => EntryPointNotFound.make({ entryPoint: input.entryPoint })),
  )

const openWithApi = (input: {
  readonly api: API
  readonly request: ExtractReportRequest
  readonly configPath: string
  readonly entryPath: string
  readonly projectFolder: string
}): Effect.Effect<OpenedProgram, CompilerFailure> => {
  let program: Program | undefined
  const acquire = Effect.gen(function* () {
    const parsed = yield* attempt('read tsconfig', () => input.api.parseConfigFile(input.configPath))
    const created = yield* attempt('create TypeScript program', () =>
      input.api.createProgram(parsed.fileNames, parsed.options))
    program = created
    const entrySourceFile = yield* entrySourceFileOf({
      program: created, entryPath: input.entryPath, entryPoint: input.request.entryPoint,
    })
    const project = created.getProject()
    return {
      api: input.api, program, project, checker: project.checker, entrySourceFile,
      entryPath: input.entryPath, projectFolder: input.projectFolder,
    }
  })
  return acquire.pipe(
    Effect.onError((cause) => closeResources(input.api, program).pipe(Effect.as(cause))),
  )
}

const openCompiler = (input: CompilerInput): Effect.Effect<OpenedProgram, CompilerFailure> =>
  Effect.gen(function* () {
    const api = new API()
    const projectFolder = input.path.resolve(input.request.projectFolder)
    const configPath = input.path.resolve(input.request.projectFolder, input.request.tsconfigFilePath)
    const entryPath = input.path.resolve(input.request.projectFolder, input.request.entryPoint)
    return yield* openWithApi({ api, request: input.request, configPath, entryPath, projectFolder })
  })

const closeCompiler = (opened: OpenedProgram): Effect.Effect<void> =>
  closeResources(opened.api, opened.program)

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
    return { entrySourceFile: opened.entrySourceFile, files: files.filter(isDefinedSource) }
  })

const isGlobalDeclarationPath = (path: string): boolean =>
  /(?:^|\/)lib\.[^/]+\.d\.ts$/.test(path) || /(?:^|\/)@types\//.test(path)
const hasGlobalDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) => isGlobalDeclarationPath(String(declaration.path)))
const GLOBAL_NAME_FLAGS = SymbolFlags.Value | SymbolFlags.Type | SymbolFlags.Namespace
const namesInScopeOf = (opened: OpenedProgram): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  attempt('read names in scope', () =>
    opened.checker.getSymbolsInScope(opened.entrySourceFile, GLOBAL_NAME_FLAGS)).pipe(
    Effect.map((symbols) => symbols.filter(hasGlobalDeclaration).map((symbol) => symbol.name)),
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
    return {
      symbolAt: (node) => attempt('read symbol at node', () => opened.checker.getSymbolAtLocation(node)),
      symbolsAt,
      exportsOf,
      immediateAlias,
      resolvedModulePath: (specifier, sourceFile) => resolvedModulePathOf(opened, modulePathMemo, specifier, sourceFile),
      resolveDeclaration: (handle) => attempt('resolve declaration', () => handle.resolve(opened.project)),
      sourceFiles: sourceFilesOf(opened),
      namesInScope: namesInScopeOf(opened),
    }
  })

const layerImpl = (live: CompilerShape) =>
  Layer.effect(
    CompilerApi,
    Effect.gen(function* () {
      const input = yield* live.input()
      const opened = yield* Effect.acquireRelease(live.open(input), live.close)
      return yield* live.build(opened)
    }),
  )

Reflect.defineProperty(Compiler, 'layer', { value: layerImpl })

export const compilerLayer = (input: CompilerInput): Layer.Layer<Compiler, CompilerFailure> =>
  Compiler.layer({
    input: () => Effect.succeed(input),
    open: openCompiler,
    close: closeCompiler,
    build: makeCompilerMethods,
  })

const FUNCTION_METHOD_NAMES = [
  'symbolAt', 'symbolsAt', 'exportsOf', 'immediateAlias', 'resolvedModulePath', 'resolveDeclaration',
] as const
const EFFECT_MEMBER_NAMES = ['sourceFiles', 'namesInScope'] as const
const isFunctionProperty = (value: object, name: string): boolean =>
  typeof Reflect.get(value, name) === 'function'
const isPresentProperty = (value: object, name: string): boolean =>
  Reflect.get(value, name) !== undefined
const hasCompilerMethods = (value: object): value is object & CompilerMethods =>
  FUNCTION_METHOD_NAMES.every((name) => isFunctionProperty(value, name))
  && EFFECT_MEMBER_NAMES.every((name) => isPresentProperty(value, name))
const missingCompilerService = CompilerServiceUnavailable.make({
  message: 'the compiler layer did not provide the compiler methods',
})
export const compilerService: Effect.Effect<CompilerMethods, never, Compiler> =
  Effect.gen(function* () {
    const service = yield* Compiler
    if (!hasCompilerMethods(service)) return yield* Failure.die(missingCompilerService)
    return service
  })
