import { Context, DateTime, Effect, Exit, HashMap, HashSet, Layer, Option, Ref, Scope, Semaphore } from 'effect'
import type { RawCompilerOptions } from 'typescript/async'
import type { FileSystemCallbacks } from 'typescript/fs'
import type { DeclarationGraph } from './declaration-graph.js'
import type { PackageSource } from './declarations.schema.js'
import type { CompilerUnavailable } from './front-end-error.schema.js'
import { openProgram, type DeclarationTypeProbeResult, type OpenedProgram, type ProgramHandle } from './typescript-program.handle.js'

export type DeclarationProbeSource = Pick<PackageSource, 'packageRoot' | 'tsconfigPath' | 'compilerOverride' | 'skipLibCheck'>

export type DeclarationTypeProbeSession = {
  readonly classify: (file: string, position: number) => Effect.Effect<DeclarationTypeProbeResult | undefined, CompilerUnavailable>
}

export type DeclarationTypeProbeShape = {
  readonly withProbe: <A, E, R>(
    graph: DeclarationGraph,
    source: DeclarationProbeSource | undefined,
    use: (session: DeclarationTypeProbeSession) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E | CompilerUnavailable, R>
}

export class DeclarationTypeProbe extends Context.Service<DeclarationTypeProbe, DeclarationTypeProbeShape>()(
  '@systemfsoftware/api-extractor/DeclarationTypeProbe',
) {}

export type DeclarationTypeProbeId = DeclarationTypeProbe

type OverlayState = {
  files: HashMap.HashMap<string, string>
  directories: HashSet.HashSet<string>
  absolutePaths: HashMap.HashMap<string, string>
}

const PROBE_OPTION_OVERRIDES = {
  noEmit: true,
  declaration: false,
  declarationMap: false,
  emitDeclarationOnly: false,
  composite: false,
  incremental: false,
} as const

const EPOCH = DateTime.toDate(DateTime.makeUnsafe(0))
const SLASH = '/'

const pushSegment = (segments: Array<string>, segment: string): Array<string> =>
  segment === '..' ? segments.slice(0, -1) : [...segments, segment]

const isSegment = (segment: string): boolean => segment !== '' && segment !== '.'

const resolvePath = (base: string, path: string): string => {
  const expanded = path.startsWith(SLASH) ? path : `${base}${SLASH}${path}`
  const segments = expanded.split(SLASH).filter(isSegment).reduce(pushSegment, [])
  return `${SLASH}${segments.join(SLASH)}`
}

const joinPath = (base: string, path: string): string => resolvePath(base, path)

const dirnameOf = (path: string): string => {
  const at = path.lastIndexOf(SLASH)
  return at <= 0 ? SLASH : path.slice(0, at)
}

const prefixOf = (directory: string): string => (directory.endsWith(SLASH) ? directory : `${directory}${SLASH}`)

const isDirectChild = (directory: string, candidate: string): boolean => {
  const prefix = prefixOf(directory)
  return candidate.startsWith(prefix) && !candidate.slice(prefix.length).includes(SLASH)
}

const basenameOf = (path: string): string => path.slice(path.lastIndexOf(SLASH) + 1)

const childNamesOf = (paths: ReadonlyArray<string>, directory: string): Array<string> =>
  paths.filter((candidate) => isDirectChild(directory, candidate)).map(basenameOf)

const packageRootOf = (source: DeclarationProbeSource | undefined): string | undefined =>
  source === undefined ? undefined : source.packageRoot

const baseDirOf = (source: DeclarationProbeSource | undefined): string => packageRootOf(source) ?? process.cwd()

const absolutePathsOf = (baseDir: string, graph: DeclarationGraph): HashMap.HashMap<string, string> =>
  HashMap.fromIterable(HashMap.toEntries(graph.files).map(([path]) => [path, joinPath(baseDir, path)] as const))

const filesOf = (baseDir: string, graph: DeclarationGraph): HashMap.HashMap<string, string> =>
  HashMap.fromIterable(HashMap.toEntries(graph.files).map(([path, scope]) => [joinPath(baseDir, path), scope.text] as const))

const relativeUnder = (root: string, directory: string): string | undefined =>
  directory.startsWith(prefixOf(root)) ? directory.slice(prefixOf(root).length) : undefined

const segmentsOf = (relative: string | undefined): ReadonlyArray<string> =>
  relative === undefined ? [] : relative.split(SLASH).filter((segment) => segment !== '')

const directoriesUnder = (root: string, segments: ReadonlyArray<string>): ReadonlyArray<string> => {
  const directories: Array<string> = []
  let current = root
  for (const segment of segments) {
    current = `${current}${SLASH}${segment}`
    directories.push(current)
  }
  return directories
}

const overlayDirectoriesOf = (baseDir: string, file: string): ReadonlyArray<string> => {
  const root = resolvePath(baseDir, '')
  return directoriesUnder(root, segmentsOf(relativeUnder(root, dirnameOf(file))))
}

const directoriesOfGraph = (baseDir: string, graph: DeclarationGraph): HashSet.HashSet<string> =>
  HashSet.fromIterable(HashMap.toEntries(graph.files).flatMap(([path]) => overlayDirectoriesOf(baseDir, joinPath(baseDir, path))))

const overlayOf = (graph: DeclarationGraph, source: DeclarationProbeSource | undefined): OverlayState => {
  const baseDir = baseDirOf(source)
  return {
    files: filesOf(baseDir, graph),
    directories: directoriesOfGraph(baseDir, graph),
    absolutePaths: absolutePathsOf(baseDir, graph),
  }
}

const entriesOf = (state: OverlayState) => (directory: string) => ({
  files: childNamesOf([...HashMap.keys(state.files)], directory),
  directories: childNamesOf([...state.directories], directory),
  symlinks: undefined,
})

const fileStatOf = (content: string) => ({ mode: 0o644, size: content.length, mtime: EPOCH })
const directoryStat = { mode: 0o755, size: 0, mtime: EPOCH }

type ServerFS = typeof import('typescript/fs')['serverFS']

const statOf = (server: ServerFS, state: OverlayState, path: string) =>
  Option.match(HashMap.get(state.files, path), {
    onSome: fileStatOf,
    onNone: () => (HashSet.has(state.directories, path) ? directoryStat : server.useOS),
  })

const inOverlay = (state: OverlayState, path: string): boolean =>
  HashMap.has(state.files, path) || HashSet.has(state.directories, path)

const callbacksOf = (server: ServerFS, state: () => OverlayState): FileSystemCallbacks => ({
  fileExists: (file) => {
    const path = resolvePath(process.cwd(), String(file))
    return HashMap.has(state().files, path) ? true : server.useOS
  },
  readFile: (file) => {
    const path = resolvePath(process.cwd(), String(file))
    return Option.getOrElse(HashMap.get(state().files, path), () => server.useOS)
  },
  directoryExists: (directory) => {
    const path = resolvePath(process.cwd(), String(directory))
    return HashSet.has(state().directories, path) ? true : server.useOS
  },
  getAccessibleEntries: (directory) => {
    const path = resolvePath(process.cwd(), String(directory))
    return HashSet.has(state().directories, path) ? entriesOf(state())(path) : server.useOS
  },
  realpath: (path) => {
    const resolved = resolvePath(process.cwd(), String(path))
    return inOverlay(state(), resolved) ? resolved : server.useOS
  },
  stat: (path) => statOf(server, state(), resolvePath(process.cwd(), String(path))),
  writeFile: () => undefined,
  removeFile: () => undefined,
})

const missingConfigCause = (error: CompilerUnavailable): boolean => String(error.cause).includes('could not read file')

const configuredOptionsOf = (
  program: ProgramHandle,
  source: DeclarationProbeSource,
): Effect.Effect<RawCompilerOptions, CompilerUnavailable> =>
  source.compilerOverride === undefined
    ? Effect.map(program.parseConfigFile(source.tsconfigPath), (config) => config.options).pipe(
        Effect.catchTag('CompilerUnavailable', (error) =>
          missingConfigCause(error) ? Effect.succeed<RawCompilerOptions>({}) : Effect.fail(error),
        ),
      )
    : Effect.map(program.parseJsonConfig(source.compilerOverride.tsconfig, source.compilerOverride.configDirectory), (config) => config.options)

const skipLibCheckOptionsOf = (source: DeclarationProbeSource): Partial<RawCompilerOptions> =>
  source.skipLibCheck === undefined ? {} : { skipLibCheck: source.skipLibCheck }

const mergedOptionsOf = (
  defaults: RawCompilerOptions,
  configured: RawCompilerOptions,
  skipLibCheck: Partial<RawCompilerOptions>,
): RawCompilerOptions => ({
  ...defaults,
  ...configured,
  ...PROBE_OPTION_OVERRIDES,
  customConditions: [],
  ...skipLibCheck,
})

const optionsOf = (program: ProgramHandle, source: DeclarationProbeSource | undefined): Effect.Effect<RawCompilerOptions, CompilerUnavailable> =>
  source === undefined
    ? Effect.succeed(program.defaultDeclarationOptions)
    : Effect.map(configuredOptionsOf(program, source), (configured) =>
        mergedOptionsOf(program.defaultDeclarationOptions, configured, skipLibCheckOptionsOf(source)),
      )

const sessionOf = (
  openedOf: Effect.Effect<OpenedProgram, CompilerUnavailable>,
  absolutePaths: HashMap.HashMap<string, string>,
  baseDir: string,
): DeclarationTypeProbeSession => ({
  classify: (file, position) => {
    const absolute = Option.getOrElse(HashMap.get(absolutePaths, file), () => resolvePath(baseDir, file))
    return Effect.flatMap(openedOf, (opened) => opened.declarationTypeAt(absolute, position))
  },
})

const emptyOverlay = (): OverlayState => ({ files: HashMap.empty(), directories: HashSet.empty(), absolutePaths: HashMap.empty() })

export const layer: Layer.Layer<DeclarationTypeProbeId> = Layer.effect(
  DeclarationTypeProbe,
  Effect.gen(function* () {
    const layerScope = yield* Effect.scope
    const semaphore = yield* Semaphore.make(1)
    const handle = yield* Ref.make<Option.Option<ProgramHandle>>(Option.none())
    let overlay: OverlayState = emptyOverlay()
    const handleOf = Effect.gen(function* () {
      const existing = yield* Ref.get(handle)
      return yield* Option.match(existing, {
        onSome: Effect.succeed,
        onNone: () =>
          Effect.gen(function* () {
            const { serverFS } = yield* Effect.promise(() => import('typescript/fs'))
            const created = yield* Effect.provideService(
              openProgram({ cwd: process.cwd(), fs: callbacksOf(serverFS, () => overlay) }),
              Scope.Scope,
              layerScope,
            )
            yield* Ref.set(handle, Option.some(created))
            return created
          }),
      })
    })
    const withProbe: DeclarationTypeProbeShape['withProbe'] = (graph, source, use) =>
      semaphore.withPermit(
        Effect.gen(function* () {
          const baseDir = baseDirOf(source)
          overlay = overlayOf(graph, source)
          const runScope = yield* Scope.make()
          const run = Effect.gen(function* () {
            const cached = yield* Ref.make<Option.Option<OpenedProgram>>(Option.none())
            const openedOf = Effect.gen(function* () {
              const existing = yield* Ref.get(cached)
              return yield* Option.match(existing, {
                onSome: Effect.succeed,
                onNone: () =>
                  Effect.gen(function* () {
                    const program = yield* handleOf
                    const options = yield* optionsOf(program, source)
                    const opened = yield* Effect.provideService(
                      program.open({ options, rootFiles: [...HashMap.keys(overlay.files)] }),
                      Scope.Scope,
                      runScope,
                    )
                    yield* Ref.set(cached, Option.some(opened))
                    return opened
                  }),
              })
            })
            return yield* use(sessionOf(openedOf, overlay.absolutePaths, baseDir))
          })
          return yield* Effect.ensuring(
            run,
            Effect.gen(function* () {
              yield* Effect.ignoreCause(Scope.close(runScope, Exit.void))
              overlay = emptyOverlay()
            }),
          )
        }),
      )
    return DeclarationTypeProbe.of({ withProbe })
  }),
)
