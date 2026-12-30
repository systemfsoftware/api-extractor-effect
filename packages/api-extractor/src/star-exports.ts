import { Effect, Order } from 'effect'
import type { SourceFile } from 'typescript/ast'
import type { CompilerMethods } from './compiler.service.js'
import type { ExtractFailure } from './errors.schema.js'
import type { StarExportPath } from './model.js'
import type { ExternalStarTarget } from './resolver-types.js'
import type { StarExportInfo } from './syntax-imports.js'

const starTargetOf = (
  compiler: CompilerMethods, star: StarExportInfo,
): Effect.Effect<ExternalStarTarget, ExtractFailure> =>
  compiler.symbolAt(star.moduleSpecifier).pipe(
    Effect.flatMap((symbol) =>
      symbol === undefined
        ? Effect.succeed({
          modulePath: star.modulePath, typeOnly: star.isTypeOnly,
          exportSymbolIds: new Set<number>(), sourceFile: star.sourceFile.fileName,
        })
        : compiler.exportsOf(symbol).pipe(
          Effect.map((symbols) => ({
            modulePath: star.modulePath,
            typeOnly: star.isTypeOnly,
            exportSymbolIds: new Set(symbols.map((item) => item.id)),
            sourceFile: star.sourceFile.fileName,
          })),
        ),
    ),
  )

const resolvedIsLocal = (path: string | undefined, localPaths: ReadonlySet<string>): path is string =>
  path !== undefined && localPaths.has(path)

const externalStarTargetsFrom = (
  compiler: CompilerMethods, localPaths: ReadonlySet<string>, starExports: ReadonlyArray<StarExportInfo>,
): Effect.Effect<ReadonlyArray<ExternalStarTarget>, ExtractFailure> =>
  Effect.forEach(starExports, (star) =>
    compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile).pipe(
      Effect.flatMap((path) =>
        resolvedIsLocal(path, localPaths)
          ? Effect.succeed<ReadonlyArray<ExternalStarTarget>>([])
          : starTargetOf(compiler, star).pipe(Effect.map((target) => [target])),
      ),
    )).pipe(Effect.map((targets) => targets.flat()))

const existingAnd = (left: boolean, right: boolean): boolean => left && right
const mergeStarTypeOnly = (existing: boolean | undefined, next: boolean): boolean =>
  existing === undefined ? next : existingAnd(existing, next)
const starPathOfEntry = ([path, typeOnly]: readonly [string, boolean]): StarExportPath => ({ path, typeOnly })
const starPathsOfFlags = (flags: Map<string, boolean>): ReadonlyArray<StarExportPath> =>
  Array.from(flags.entries()).map(starPathOfEntry).sort((left, right) => Order.String(left.path, right.path))
const starTargetFlagsOf = (targets: ReadonlyArray<ExternalStarTarget>): Map<string, boolean> =>
  targets.reduce<Map<string, boolean>>((byPath, target) => {
    byPath.set(target.modulePath, mergeStarTypeOnly(byPath.get(target.modulePath), target.typeOnly))
    return byPath
  }, new Map<string, boolean>())

export const externalStarTargetsOf = (input: {
  readonly compiler: CompilerMethods
  readonly localPaths: ReadonlySet<string>
  readonly starExports: ReadonlyArray<StarExportInfo>
}): Effect.Effect<ReadonlyArray<ExternalStarTarget>, ExtractFailure> =>
  externalStarTargetsFrom(input.compiler, input.localPaths, input.starExports)

export const starExportPathsOf = (externalStars: ReadonlyArray<ExternalStarTarget>): ReadonlyArray<StarExportPath> =>
  starPathsOfFlags(starTargetFlagsOf(externalStars))

type StarWalk = { readonly file: string; readonly typeOnly: boolean }
type StarWalkState = {
  readonly flags: Map<string, boolean>
  readonly seen: Set<string>
}
const starWalkStateOf = (): StarWalkState => ({ flags: new Map<string, boolean>(), seen: new Set<string>() })
const starPathMapOf = (
  entries: ReadonlyArray<readonly [string, ReadonlyArray<StarExportPath>]>,
): ReadonlyMap<string, ReadonlyArray<StarExportPath>> => new Map(entries)
const starExportsByFileOf = (
  starExports: ReadonlyArray<StarExportInfo>,
): ReadonlyMap<string, ReadonlyArray<StarExportInfo>> => {
  const byFile = new Map<string, Array<StarExportInfo>>()
  starExports.forEach((star) => {
    const list = byFile.get(star.sourceFile.fileName) ?? []
    list.push(star)
    byFile.set(star.sourceFile.fileName, list)
  })
  return byFile
}
const starWalkKeyOf = (walk: StarWalk): string => `${walk.file}\0${walk.typeOnly ? 'type' : 'value'}`
const entryStarFlagsOf = (
  input: {
    readonly compiler: CompilerMethods
    readonly localPaths: ReadonlySet<string>
    readonly byFile: ReadonlyMap<string, ReadonlyArray<StarExportInfo>>
    readonly entryFile: string
  },
): Effect.Effect<Map<string, boolean>, ExtractFailure> =>
  Effect.gen(function* () {
    const state = starWalkStateOf()
    const stack: Array<StarWalk> = [{ file: input.entryFile, typeOnly: false }]
    while (stack.length > 0) {
      const walk = stack.pop()
      if (walk === undefined) continue
      const key = starWalkKeyOf(walk)
      if (state.seen.has(key)) continue
      state.seen.add(key)
      for (const star of input.byFile.get(walk.file) ?? []) {
        const typeOnly = walk.typeOnly || star.isTypeOnly
        const resolved = yield* input.compiler.resolvedModulePath(star.moduleSpecifier, star.sourceFile)
        if (resolvedIsLocal(resolved, input.localPaths)) {
          stack.push({ file: resolved, typeOnly })
        } else {
          state.flags.set(star.modulePath, mergeStarTypeOnly(state.flags.get(star.modulePath), typeOnly))
        }
      }
    }
    return state.flags
  })

export const entryStarExportPathsOf = (input: {
  readonly compiler: CompilerMethods
  readonly localPaths: ReadonlySet<string>
  readonly starExports: ReadonlyArray<StarExportInfo>
  readonly entrySourceFiles: ReadonlyArray<SourceFile>
}): Effect.Effect<ReadonlyMap<string, ReadonlyArray<StarExportPath>>, ExtractFailure> =>
  Effect.gen(function* () {
    const byFile = starExportsByFileOf(input.starExports)
    const entries = yield* Effect.forEach(input.entrySourceFiles, (sourceFile) =>
      entryStarFlagsOf({
        compiler: input.compiler,
        localPaths: input.localPaths,
        byFile,
        entryFile: sourceFile.fileName,
      }).pipe(Effect.map((flags) => [sourceFile.fileName, starPathsOfFlags(flags)] as const)), { concurrency: 1 })
    return starPathMapOf(entries)
  })
