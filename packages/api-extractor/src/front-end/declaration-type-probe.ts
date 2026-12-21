import { Context, DateTime, Effect, HashMap, HashSet, Layer, Option, Semaphore } from 'effect'
import type { RawCompilerOptions } from 'typescript/async'
import type { FileSystemCallbacks } from 'typescript/fs'
import { serverFS } from 'typescript/fs'
import type { DeclarationGraph } from './declaration-graph.js'
import type { PackageSource } from './declarations.schema.js'
import {
  openSyncDeclarationTypeProgram,
  type DeclarationTypeProbeResult,
  type SyncDeclarationTypeProgram,
} from './typescript-program.handle.js'

export type DeclarationProbeSource = Pick<PackageSource, 'packageRoot' | 'tsconfigPath' | 'compilerOverride'>

export type DeclarationTypeProbeSession = {
  readonly classify: (file: string, position: number) => Effect.Effect<DeclarationTypeProbeResult | undefined, never>
}

export type DeclarationTypeProbeShape = {
  readonly withProbe: <A, E, R>(
    graph: DeclarationGraph,
    source: DeclarationProbeSource | undefined,
    use: (session: DeclarationTypeProbeSession) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>
}

export class DeclarationTypeProbe extends Context.Service<DeclarationTypeProbe, DeclarationTypeProbeShape>()(
  '@systemfsoftware/api-extractor/DeclarationTypeProbe',
) {}

export type DeclarationTypeProbeId = DeclarationTypeProbe

const noSession: DeclarationTypeProbeSession = {
  classify: () => Effect.undefined,
}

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
  skipLibCheck: true,
} as const

const EPOCH = DateTime.toDate(DateTime.makeUnsafe(0))
const SLASH = '/'

const pushSegment = (segments: Array<string>, segment: string): Array<string> =>
  segment === '..' ? segments.slice(0, -1) : [...segments, segment]

const isSegment = (segment: string): boolean => segment !== '' && segment !== '.'

const resolvePath = (path: string): string => {
  const expanded = path.startsWith(SLASH) ? path : `${process.cwd()}${SLASH}${path}`
  const segments = expanded.split(SLASH).filter(isSegment).reduce(pushSegment, [])
  return `${SLASH}${segments.join(SLASH)}`
}

const joinPath = (base: string, path: string): string => resolvePath(path.startsWith(SLASH) ? path : `${base}${SLASH}${path}`)

const dirnameOf = (path: string): string => {
  const at = path.lastIndexOf(SLASH)
  return at <= 0 ? SLASH : path.slice(0, at)
}

const directoriesOf = (file: string): ReadonlyArray<string> => {
  const parent = dirnameOf(file)
  return parent === SLASH ? [SLASH] : [parent, ...directoriesOf(parent)]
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
  HashMap.fromIterable(
    HashMap.toEntries(graph.files).map(([path]) => [path, joinPath(baseDir, path)] as const),
  )

const filesOf = (baseDir: string, graph: DeclarationGraph): HashMap.HashMap<string, string> =>
  HashMap.fromIterable(
    HashMap.toEntries(graph.files).map(([path, scope]) => [joinPath(baseDir, path), scope.text] as const),
  )

const directoriesOfGraph = (baseDir: string, graph: DeclarationGraph): HashSet.HashSet<string> =>
  HashSet.fromIterable(
    HashMap.toEntries(graph.files).flatMap(([path]) => directoriesOf(joinPath(baseDir, path))),
  )

const overlayOf = (graph: DeclarationGraph, source: DeclarationProbeSource | undefined): OverlayState => {
  const baseDir = baseDirOf(source)
  return {
    files: filesOf(baseDir, graph),
    directories: directoriesOfGraph(baseDir, graph),
    absolutePaths: absolutePathsOf(baseDir, graph),
  }
}

const emptyOverlay = (): OverlayState => ({
  files: HashMap.empty(),
  directories: HashSet.empty(),
  absolutePaths: HashMap.empty(),
})

const isInOverlay = (state: OverlayState, path: string): boolean =>
  HashMap.has(state.files, path) || HashSet.has(state.directories, path)

const entriesOf = (state: OverlayState) => (directory: string) => ({
  files: childNamesOf([...HashMap.keys(state.files)], directory),
  directories: childNamesOf([...state.directories], directory),
  symlinks: undefined,
})

const fileStatOf = (content: string) => ({ mode: 0o644, size: content.length, mtime: EPOCH })
const directoryStat = { mode: 0o755, size: 0, mtime: EPOCH }

const statOf = (state: OverlayState, path: string) =>
  Option.match(HashMap.get(state.files, path), {
    onSome: fileStatOf,
    onNone: () => (HashSet.has(state.directories, path) ? directoryStat : serverFS.useOS),
  })

const callbacksOf = (state: () => OverlayState): FileSystemCallbacks => ({
  fileExists: (file) => {
    const path = resolvePath(String(file))
    return HashMap.has(state().files, path) ? true : serverFS.useOS
  },
  readFile: (file) => {
    const path = resolvePath(String(file))
    return Option.getOrElse(HashMap.get(state().files, path), () => serverFS.useOS)
  },
  directoryExists: (directory) => {
    const path = resolvePath(String(directory))
    return HashSet.has(state().directories, path) ? true : serverFS.useOS
  },
  getAccessibleEntries: (directory) => {
    const path = resolvePath(String(directory))
    return HashSet.has(state().directories, path) ? entriesOf(state())(path) : serverFS.useOS
  },
  realpath: (path) => {
    const resolved = resolvePath(String(path))
    return isInOverlay(state(), resolved) ? resolved : serverFS.useOS
  },
  stat: (path) => statOf(state(), resolvePath(String(path))),
  writeFile: () => undefined,
  removeFile: () => undefined,
})

const sourceOptionsOf = (program: SyncDeclarationTypeProgram, source: DeclarationProbeSource): RawCompilerOptions | undefined =>
  source.compilerOverride === undefined
    ? program.parseConfigOptions(source.tsconfigPath)
    : program.parseJsonConfigOptions(source.compilerOverride.tsconfig, source.compilerOverride.configDirectory)

const configuredOptionsOf = (program: SyncDeclarationTypeProgram, source: DeclarationProbeSource | undefined): RawCompilerOptions | undefined =>
  source === undefined ? undefined : sourceOptionsOf(program, source)

const optionsOf = (program: SyncDeclarationTypeProgram, source: DeclarationProbeSource | undefined): RawCompilerOptions => {
  const defaults = program.defaultDeclarationOptions
  const configured = configuredOptionsOf(program, source)
  return configured === undefined ? defaults : { ...defaults, ...configured, ...PROBE_OPTION_OVERRIDES }
}

const sessionOf = (opened: NonNullable<ReturnType<SyncDeclarationTypeProgram['open']>>, absolutePaths: HashMap.HashMap<string, string>): DeclarationTypeProbeSession => ({
  classify: (file, position) => {
    const absolute = Option.getOrElse(HashMap.get(absolutePaths, file), () => resolvePath(file))
    return Effect.sync(() => opened.declarationTypeAt(absolute, position))
  },
})

const runOpened = <A, E, R>(
  program: SyncDeclarationTypeProgram,
  source: DeclarationProbeSource | undefined,
  overlay: OverlayState,
  use: (session: DeclarationTypeProbeSession) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> => {
  const opened = program.open(optionsOf(program, source), [...HashMap.keys(overlay.files)])
  return Option.match(Option.fromNullishOr(opened), {
    onNone: () => use(noSession),
    onSome: (present) =>
      Effect.ensuring(
        use(sessionOf(present, overlay.absolutePaths)),
        Effect.sync(() => present.dispose()),
      ),
  })
}

export const layer: Layer.Layer<DeclarationTypeProbeId> = Layer.effect(
  DeclarationTypeProbe,
  Effect.gen(function* () {
    let overlay = emptyOverlay()
    const program = yield* Effect.acquireRelease(
      Effect.sync(() => openSyncDeclarationTypeProgram({ cwd: process.cwd(), fs: callbacksOf(() => overlay) })),
      (opened) => Effect.sync(() => opened.close()),
    )
    const semaphore = yield* Semaphore.make(1)
    const withProbe: DeclarationTypeProbeShape['withProbe'] = (graph, source, use) =>
      semaphore.withPermit(
        Effect.gen(function* () {
          overlay = overlayOf(graph, source)
          return yield* Effect.ensuring(
            runOpened(program, source, overlay, use),
            Effect.sync(() => {
              overlay = emptyOverlay()
            }),
          )
        }),
      )
    return DeclarationTypeProbe.of({ withProbe })
  }),
)
