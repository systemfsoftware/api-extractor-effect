import type { Path } from 'effect'
import {
  API,
  SymbolFlags,
  type Checker,
  type Program,
  type Symbol,
} from 'typescript/async'
import { isImportTypeNode, isStringLiteralLikeNode, type Node, type SourceFile } from 'typescript/ast'
import { ExtractFailure } from './errors.schema.js'
import type { ExtractReportRequest } from './request.schema.js'
import { relativeSpecifiersOf } from './syntax.js'

export type OpenedProgram = {
  readonly api: API
  readonly program: Program
  readonly checker: Checker
  readonly entrySourceFile: SourceFile
  readonly entryPath: string
}

export type OpenProgramOutcome =
  | { readonly ok: true; readonly opened: OpenedProgram }
  | { readonly ok: false; readonly failure: ExtractFailure }

export type LoadedSources = {
  readonly files: ReadonlyMap<string, SourceFile>
  readonly resolvedSpecifiers: ReadonlyMap<Node, string>
}

type LoadedState = {
  readonly program: Program
  readonly queue: Array<SourceFile>
  cursor: number
  readonly files: Map<string, SourceFile>
  readonly resolvedSpecifiers: Map<Node, string>
}

const resolutionNodeOf = (specifier: Node): Node => (isImportTypeNode(specifier) ? specifier.argument : specifier)

const resolvedFileNameOf = (resolved: { readonly resolvedFileName: string } | undefined): string | undefined =>
  resolved === undefined ? undefined : resolved.resolvedFileName

const resolvedPathFor = (program: Program, sourceFile: SourceFile, specifier: Node): Promise<string | undefined> => {
  const resolutionNode = resolutionNodeOf(specifier)
  return isStringLiteralLikeNode(resolutionNode)
    ? program.getResolvedModuleFromModuleSpecifier(resolutionNode, sourceFile.fileName).then(resolvedFileNameOf)
    : Promise.resolve(undefined)
}

const ignoreFailure = (): undefined => undefined

const closeResources = (resources: { readonly api: API; readonly program: Program }): Promise<void> =>
  resources.program
    .dispose()
    .catch(ignoreFailure)
    .then(() => resources.api.close().catch(ignoreFailure))

const missingEntryOutcome = (
  api: API,
  program: Program,
  request: ExtractReportRequest,
): Promise<OpenProgramOutcome> =>
  closeResources({ api, program }).then(() => ({
    ok: false,
    failure: ExtractFailure.make({
      step: 'open program',
      cause: `Entry point ${request.entryPoint} was not found in the program`,
    }),
  }))

const openWithProgram = (input: {
  readonly api: API
  readonly program: Program
  readonly request: ExtractReportRequest
  readonly path: Path.Path
}): Promise<OpenProgramOutcome> => {
  const entryPath = input.path.resolve(input.request.projectFolder, input.request.entryPoint)
  return input.program
    .getSourceFile(entryPath)
    .then((entrySourceFile) =>
      entrySourceFile === undefined
        ? missingEntryOutcome(input.api, input.program, input.request)
        : Promise.resolve({
            ok: true,
            opened: {
              api: input.api,
              program: input.program,
              checker: input.program.getProject().checker,
              entrySourceFile,
              entryPath,
            },
          }),
    )
}

export const openProgram = (input: {
  readonly request: ExtractReportRequest
  readonly path: Path.Path
}): Promise<OpenProgramOutcome> => {
  const api = new API()
  const configPath = input.path.resolve(input.request.projectFolder, input.request.tsconfigFilePath)
  return api
    .parseConfigFile(configPath)
    .then((parsed) => api.createProgram(parsed.fileNames, parsed.options))
    .then((program) => openWithProgram({ api, program, request: input.request, path: input.path }))
}

export const closeProgram = (opened: OpenedProgram): Promise<void> =>
  closeResources({ api: opened.api, program: opened.program })

const storeLoadedSource = (
  state: LoadedState,
  resolvedPath: string,
  source: SourceFile | undefined,
): void => {
  if (source === undefined) return
  state.files.set(resolvedPath, source)
  state.queue.push(source)
}

const addLoadedSource = (state: LoadedState, resolvedPath: string): Promise<void> => {
  if (state.files.has(resolvedPath)) return Promise.resolve()
  return state.program.getSourceFile(resolvedPath).then((source) => storeLoadedSource(state, resolvedPath, source))
}

const registerResolution = (state: LoadedState, specifier: Node, resolvedPath: string | undefined): Promise<void> => {
  if (resolvedPath === undefined) return Promise.resolve()
  state.resolvedSpecifiers.set(specifier, resolvedPath)
  return addLoadedSource(state, resolvedPath)
}

const registerResolutions = (
  state: LoadedState,
  specifiers: ReadonlyArray<Node>,
  resolutions: ReadonlyArray<string | undefined>,
): Promise<void> =>
  specifiers.reduce<Promise<void>>(
    (previous, specifier, index) =>
      previous.then(() => registerResolution(state, specifier, resolutions[index])),
    Promise.resolve(),
  )

const processSourceFile = (state: LoadedState, sourceFile: SourceFile): Promise<void> => {
  const relative = relativeSpecifiersOf(sourceFile)
  return Promise.all(relative.map((specifier) => resolvedPathFor(state.program, sourceFile, specifier))).then(
    (resolutions) => registerResolutions(state, relative, resolutions),
  )
}

const processLoadedQueue = (state: LoadedState): Promise<void> => {
  const sourceFile = state.queue[state.cursor]
  if (sourceFile === undefined) return Promise.resolve()
  state.cursor += 1
  return processSourceFile(state, sourceFile).then(() => processLoadedQueue(state))
}

export const loadLocalSources = (input: {
  readonly program: Program
  readonly entrySourceFile: SourceFile
}): Promise<LoadedSources> => {
  const state: LoadedState = {
    program: input.program,
    queue: [input.entrySourceFile],
    cursor: 0,
    files: new Map([[input.entrySourceFile.fileName, input.entrySourceFile]]),
    resolvedSpecifiers: new Map(),
  }
  return processLoadedQueue(state).then(() => ({
    files: state.files,
    resolvedSpecifiers: state.resolvedSpecifiers,
  }))
}

const isGlobalDeclarationPath = (path: string): boolean =>
  /(?:^|\/)lib\.[^/]+\.d\.ts$/.test(path) || /(?:^|\/)@types\//.test(path)

const hasGlobalDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) => isGlobalDeclarationPath(String(declaration.path)))

export const globalNamesOf = (input: {
  readonly checker: Checker
  readonly entrySourceFile: SourceFile
}): Promise<ReadonlyArray<string>> =>
  input.checker
    .getSymbolsInScope(input.entrySourceFile, SymbolFlags.Value | SymbolFlags.Type | SymbolFlags.Namespace)
    .then((symbols) => symbols.filter(hasGlobalDeclaration).map((symbol) => symbol.name))
