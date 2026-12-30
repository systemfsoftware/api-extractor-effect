import { Effect, type Path } from 'effect'
import { API, SymbolFlags, type Checker, type Program, type Project, type Symbol } from 'typescript/async'
import type { SourceFile } from 'typescript/ast'
import { ExtractFailure } from './errors.schema.js'
import type { ExtractReportRequest } from './request.schema.js'

export type OpenedProgram = {
  readonly api: API; readonly program: Program; readonly project: Project; readonly checker: Checker
  readonly entrySourceFile: SourceFile; readonly entryPath: string; readonly projectFolder: string
}
export type LoadedSources = { readonly files: ReadonlyArray<SourceFile> }
type OpenInput = { readonly api: API; readonly parsed: Awaited<ReturnType<API['parseConfigFile']>>; readonly path: Path.Path; readonly request: ExtractReportRequest }

const ignoreFailure = (): undefined => undefined
const packagePrefix = (root: string): string => (root.endsWith('/') ? root : `${root}/`)
const relativeToRoot = (filePath: string, root: string): string => filePath.slice(packagePrefix(root).length)
const startsWithNodeModules = (filePath: string, root: string): boolean =>
  relativeToRoot(filePath, root).startsWith('node_modules/')
const isUnderRoot = (filePath: string, root: string): boolean => filePath === root || filePath.startsWith(packagePrefix(root))
const isPackageFile = (filePath: string, root: string): boolean =>
  isUnderRoot(filePath, root) && !startsWithNodeModules(filePath, root)
const closeOpened = (api: API, program: Program | undefined): Promise<void> =>
  (program === undefined ? Promise.resolve() : program.dispose().catch(ignoreFailure)).then(() => api.close().catch(ignoreFailure))
const closeAndReject = (api: API, program: Program | undefined, cause: ExtractFailure['cause']): Promise<never> =>
  closeOpened(api, program).then(() => Promise.reject(cause))

const openedWithProgram = (input: OpenInput & { readonly program: Program }): Promise<OpenedProgram> => {
  const entryPath = input.path.resolve(input.request.projectFolder, input.request.entryPoint)
  return input.program.getSourceFile(entryPath).then(
    (entrySourceFile) => {
      if (entrySourceFile === undefined) {
        return closeAndReject(input.api, input.program, new Error(`Entry point ${input.request.entryPoint} was not found in the program`))
      }
      const project = input.program.getProject()
      return Promise.resolve({
        api: input.api, program: input.program, project, checker: project.checker, entrySourceFile,
        entryPath, projectFolder: input.path.resolve(input.request.projectFolder),
      })
    },
    (cause) => closeAndReject(input.api, input.program, cause),
  )
}
const createdProgram = (input: OpenInput): Promise<OpenedProgram> =>
  input.api.createProgram(input.parsed.fileNames, input.parsed.options)
    .catch((cause) => closeAndReject(input.api, undefined, cause))
    .then((program) => openedWithProgram({ ...input, program }))
export const openProgramPromise = (input: { readonly request: ExtractReportRequest; readonly path: Path.Path }): Promise<OpenedProgram> => {
  const api = new API()
  const configPath = input.path.resolve(input.request.projectFolder, input.request.tsconfigFilePath)
  return api.parseConfigFile(configPath)
    .catch((cause) => closeAndReject(api, undefined, cause))
    .then((parsed) => createdProgram({ api, parsed, path: input.path, request: input.request }))
}
export const closeProgramPromise = (opened: OpenedProgram): Promise<void> => closeOpened(opened.api, opened.program)

const loadFile = (input: { readonly program: Program; readonly filePath: string }): Effect.Effect<SourceFile | undefined, ExtractFailure> =>
  Effect.tryPromise({
    try: () => input.program.getSourceFile(input.filePath),
    catch: (cause) => ExtractFailure.make({ step: 'read source file', cause }),
  })
const isDefinedSource = (sourceFile: SourceFile | undefined): sourceFile is SourceFile => sourceFile !== undefined
export const loadLocalSources = (opened: OpenedProgram): Effect.Effect<LoadedSources, ExtractFailure> =>
  Effect.gen(function* () {
    const names = yield* Effect.tryPromise({
      try: () => opened.program.getSourceFileNames(),
      catch: (cause) => ExtractFailure.make({ step: 'list source files', cause }),
    })
    const localNames = names.map(String).filter((filePath) => isPackageFile(filePath, opened.projectFolder))
    const sources = yield* Effect.forEach(localNames, (filePath) => loadFile({ program: opened.program, filePath }), { concurrency: 8 })
    return { files: sources.filter(isDefinedSource) }
  })

const isGlobalDeclarationPath = (path: string): boolean => /(?:^|\/)lib\.[^/]+\.d\.ts$/.test(path) || /(?:^|\/)@types\//.test(path)
const hasGlobalDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) => isGlobalDeclarationPath(String(declaration.path)))
export const globalNamesOf = (input: { readonly checker: Checker; readonly entrySourceFile: SourceFile }): Promise<ReadonlyArray<string>> =>
  input.checker
    .getSymbolsInScope(input.entrySourceFile, SymbolFlags.Value | SymbolFlags.Type | SymbolFlags.Namespace)
    .then((symbols) => symbols.filter(hasGlobalDeclaration).map((symbol) => symbol.name))
