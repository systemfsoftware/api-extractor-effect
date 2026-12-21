import { Effect, FileSystem, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { Declarations } from '../front-end/declarations.schema.js'
import type { ExtractionSpec } from '../input/extraction-input.service.js'
import { type BundledEntry, RollupBundler, type RollupBundlerId, type RollupEntryRequest, type RollupRejected } from '../output/rollup-bundler.service.js'

const TEMP_FOLDER = 'temp'
const ROLLUP_FOLDER = 'rollup-declarations'
const declarationConfigOf = (skipLibCheck: boolean): string =>
  JSON.stringify({
    compilerOptions: {
      target: 'esnext',
      module: 'esnext',
      moduleResolution: 'bundler',
      declaration: true,
      skipLibCheck,
    },
  })

const relativeWithin = (root: string) => (file: string): string => (file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file.replace(/^[A-Za-z]:?[\\/]+/, ''))

const materializedPathOf = (path: Path.Path) => (tempRoot: string) => (root: string) => (file: string): string =>
  path.join(tempRoot, relativeWithin(root)(file).split('\\').join('/'))

const writeFile = (path: Path.Path) => (file: string, text: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true })
    yield* fileSystem.writeFileString(file, text)
  })

const tempRootOf = (path: Path.Path) => (spec: ExtractionSpec): string => path.join(spec.projectFolder, TEMP_FOLDER, ROLLUP_FOLDER)

const materialize = (path: Path.Path) => (spec: ExtractionSpec) => (declarations: Declarations): Effect.Effect<ReadonlyArray<RollupEntryRequest>, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const tempRoot = tempRootOf(path)(spec)
    const targetOf = materializedPathOf(path)(tempRoot)(spec.packageFolder)
    yield* writeFile(path)(path.join(tempRoot, 'tsconfig.json'), declarationConfigOf(spec.source.skipLibCheck === true))
    yield* Effect.forEach(declarations.files, (file) => writeFile(path)(targetOf(file.path), file.text), { concurrency: 1 })
    return yield* Effect.forEach(
      declarations.entryPoints,
      (entry) => Effect.succeed({ exportPath: entry.exportPath, declarationFile: targetOf(entry.declarationFile) }),
      { concurrency: 1 },
    )
  })

const removeTemp = (path: Path.Path) => (spec: ExtractionSpec) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    yield* fileSystem.remove(tempRootOf(path)(spec), { recursive: true, force: true })
  })

export type BundleRequest = {
  readonly spec: ExtractionSpec
  readonly declarations: Declarations
}

export const bundledDeclarations = (request: BundleRequest): Effect.Effect<ReadonlyArray<BundledEntry>, RollupRejected | PlatformError, FileSystem.FileSystem | Path.Path | RollupBundlerId> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const bundler = yield* RollupBundler
    return yield* Effect.gen(function* () {
      const entries = yield* materialize(path)(request.spec)(request.declarations)
      return yield* bundler.bundle({ projectFolder: tempRootOf(path)(request.spec), entries, bundledPackages: request.spec.bundledPackages })
    }).pipe(Effect.ensuring(removeTemp(path)(request.spec).pipe(Effect.ignore)))
  })
