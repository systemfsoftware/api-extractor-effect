import { ByteSize, DateTime, Effect, FileSystem, Layer, Option, Path, PlatformError } from 'effect'
import type { FileSystemCallbacks } from 'typescript/fs'

export type MemoryFiles = {
  readonly files: Map<string, string>
  readonly directories: Set<string>
  readonly links: Map<string, string>
}

export const emptyFiles = (): MemoryFiles => ({ files: new Map(), directories: new Set(), links: new Map() })

const POSIX = '/'

const notFound = (method: string, path: string): PlatformError.PlatformError =>
  PlatformError.systemError({ _tag: 'NotFound', module: 'FileSystem', method, pathOrDescriptor: path, description: `${path} does not exist` })

const normalise = (path: string): string => {
  const kept: Array<string> = []
  for (const part of path.split(POSIX)) {
    if (part === '' || part === '.') continue
    if (part === '..') kept.pop()
    else kept.push(part)
  }
  return POSIX + kept.join(POSIX)
}

const parentOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf(POSIX), 0)) || POSIX

const join = (directory: string, name: string): string => normalise(`${directory}${POSIX}${name}`)

const under = (store: MemoryFiles, path: string): ReadonlyArray<string> => {
  const prefix = path === POSIX ? POSIX : `${path}${POSIX}`
  return [...store.files.keys(), ...store.links.keys(), ...store.directories]
    .filter((candidate) => candidate.startsWith(prefix))
    .map((candidate) => candidate.slice(prefix.length))
    .filter((rest) => rest !== '')
}

const MAX_LINK_DEPTH = 40

const resolveLinks = (store: MemoryFiles, path: string): string => {
  let current = normalise(path)
  for (let depth = 0; depth < MAX_LINK_DEPTH; depth += 1) {
    const segments = current.split(POSIX).filter((segment) => segment !== '')
    let prefix = ''
    let replaced = false
    for (let index = 0; index < segments.length; index += 1) {
      prefix = `${prefix}${POSIX}${segments[index] ?? ''}`
      const target = store.links.get(prefix)
      if (target === undefined) continue
      const base = target.startsWith(POSIX) ? normalise(target) : join(parentOf(prefix), target)
      const rest = segments.slice(index + 1)
      current = rest.length === 0 ? base : normalise(`${base}${POSIX}${rest.join(POSIX)}`)
      replaced = true
      break
    }
    if (!replaced) return current
  }
  return current
}

const isFile = (store: MemoryFiles, path: string): boolean => store.files.has(resolveLinks(store, path))

const isDirectory = (store: MemoryFiles, path: string): boolean => {
  const resolved = resolveLinks(store, path)
  return resolved === POSIX || store.directories.has(resolved) || under(store, resolved).length > 0
}

const entryNames = (store: MemoryFiles, path: string): ReadonlyArray<string> => {
  const resolved = resolveLinks(store, path)
  const prefix = resolved === POSIX ? POSIX : `${resolved}${POSIX}`
  const names = new Set<string>()
  for (const candidate of [...store.files.keys(), ...store.links.keys(), ...store.directories]) {
    if (!candidate.startsWith(prefix) || candidate === resolved) continue
    const head = candidate.slice(prefix.length).split(POSIX)[0]
    if (head !== undefined && head !== '') names.add(head)
  }
  return [...names].sort()
}

const EPOCH = DateTime.toDate(DateTime.makeUnsafe(0))

const info = (type: 'File' | 'Directory', size: number): FileSystem.File.Info => ({
  type,
  mtime: Option.none(),
  atime: Option.none(),
  birthtime: Option.none(),
  dev: 0n,
  ino: Option.none(),
  mode: type === 'Directory' ? 0o755 : 0o644,
  nlink: Option.none(),
  uid: Option.none(),
  gid: Option.none(),
  rdev: Option.none(),
  size: ByteSize.bytes(size),
  blksize: Option.none(),
  blocks: Option.none(),
})

export type MemoryFileSystem = {
  readonly store: MemoryFiles
  readonly layer: Layer.Layer<FileSystem.FileSystem>
  readonly callbacks: FileSystemCallbacks
}

export const memoryFileSystem = (store: MemoryFiles = emptyFiles()): MemoryFileSystem => {
  let temporary = 0
  const fail = (method: string) => (path: string) => Effect.fail(notFound(method, path))

  const readDirectory = (path: string): Effect.Effect<Array<string>, PlatformError.PlatformError> =>
    isDirectory(store, path) ? Effect.sync(() => [...entryNames(store, path)]) : fail('readDirectory')(path)

  const makeDirectory = (path: string, options?: { readonly recursive?: boolean | undefined }): Effect.Effect<void, PlatformError.PlatformError> => {
    const target = normalise(path)
    if (options?.recursive === true) {
      let current = target
      while (current !== POSIX) {
        store.directories.add(current)
        current = parentOf(current)
      }
      return Effect.void
    }
    return isDirectory(store, parentOf(target)) ? Effect.sync(() => void store.directories.add(target)) : fail('makeDirectory')(target)
  }

  const remove = (path: string, options?: { readonly recursive?: boolean | undefined }): Effect.Effect<void, PlatformError.PlatformError> => {
    const target = normalise(path)
    if (store.links.delete(target) || store.files.delete(target)) return Effect.void
    if (!isDirectory(store, target)) return fail('remove')(target)
    const descendants = under(store, target)
    if (descendants.length > 0 && options?.recursive !== true) return fail('remove')(target)
    for (const name of descendants) void remove(join(target, name), { recursive: true })
    store.directories.delete(target)
    return Effect.void
  }

  const makeTemporary = (prefix: string | undefined): string => {
    temporary += 1
    const directory = `${POSIX}memory${POSIX}${prefix ?? 'tmp'}-${temporary}`
    store.directories.add(directory)
    return directory
  }

  const fileSystem = FileSystem.makeNoop({
    readFile: (path) => {
      const content = store.files.get(resolveLinks(store, path))
      return content === undefined ? Effect.fail(notFound('readFile', path)) : Effect.succeed(new TextEncoder().encode(content))
    },
    readFileString: (path) => {
      const content = store.files.get(resolveLinks(store, path))
      return content === undefined ? Effect.fail(notFound('readFileString', path)) : Effect.succeed(content)
    },
    writeFileString: (path, data) => {
      const target = normalise(path)
      return isDirectory(store, parentOf(target))
        ? Effect.sync(() => void store.files.set(target, data))
        : Effect.fail(notFound('writeFileString', target))
    },
    writeFile: (path, data) => {
      const target = normalise(path)
      return isDirectory(store, parentOf(target))
        ? Effect.sync(() => void store.files.set(target, new TextDecoder().decode(data)))
        : Effect.fail(notFound('writeFile', target))
    },
    exists: (path) => Effect.succeed(isFile(store, path) || isDirectory(store, path)),
    stat: (path) => {
      const resolved = resolveLinks(store, path)
      if (store.files.has(resolved)) return Effect.succeed(info('File', store.files.get(resolved)?.length ?? 0))
      if (isDirectory(store, resolved)) return Effect.succeed(info('Directory', 0))
      return Effect.fail(notFound('stat', path))
    },
    realPath: (path) => {
      const resolved = resolveLinks(store, path)
      return isFile(store, path) || isDirectory(store, path) ? Effect.succeed(resolved) : Effect.fail(notFound('realPath', path))
    },
    readDirectory: (path) => readDirectory(path),
    readDirectoryEntries: (path) =>
      Effect.map(readDirectory(path), (names) =>
        names.map((name): FileSystem.DirectoryEntry => {
          const child = join(path, name)
          if (store.links.has(normalise(child))) return { name, type: 'SymbolicLink' }
          if (isFile(store, child)) return { name, type: 'File' }
          return { name, type: 'Directory' }
        })),
    makeDirectory: (path, options) => makeDirectory(path, { recursive: options?.recursive }),
    makeTempDirectory: (options) => Effect.sync(() => makeTemporary(options?.prefix)),
    makeTempDirectoryScoped: (options) => Effect.acquireRelease(Effect.sync(() => makeTemporary(options?.prefix)), (directory) => Effect.orDie(remove(directory, { recursive: true }))),
    symlink: (target, path) => Effect.sync(() => void store.links.set(normalise(path), target)),
    readLink: (path) => Effect.fromOption(Option.fromNullishOr(store.links.get(normalise(path))), () => notFound('readLink', path)),
    remove: (path, options) => remove(path, { recursive: options?.recursive }),
    rename: (from, to) => {
      const target = normalise(from)
      const next = normalise(to)
      const content = store.files.get(target)
      if (content !== undefined) {
        store.files.delete(target)
        return Effect.sync(() => void store.files.set(next, content))
      }
      return Effect.sync(() => {
        store.directories.add(next)
        store.directories.delete(target)
      })
    },
  })

  const callbacks: FileSystemCallbacks = {
    fileExists: (path) => isFile(store, path),
    readFile: (path) => store.files.get(resolveLinks(store, path)),
    directoryExists: (path) => isDirectory(store, path),
    getAccessibleEntries: (path) => ({
      files: entryNames(store, path).filter((name) => isFile(store, join(path, name))),
      directories: entryNames(store, path).filter((name) => isDirectory(store, join(path, name)) && !isFile(store, join(path, name))),
      symlinks: entryNames(store, path).filter((name) => store.links.has(normalise(join(path, name)))),
    }),
    realpath: (path) => resolveLinks(store, path),
    stat: (path) => {
      const resolved = resolveLinks(store, path)
      const content = store.files.get(resolved)
      if (content !== undefined) return { mode: 0o644, size: content.length, mtime: EPOCH }
      return isDirectory(store, resolved) ? { mode: 0o755, size: 0, mtime: EPOCH } : undefined
    },
    writeFile: () => undefined,
    removeFile: () => undefined,
  }

  return { store, layer: Layer.succeed(FileSystem.FileSystem, fileSystem), callbacks }
}

export const memoryPath: Layer.Layer<Path.Path> = Path.layer
