import { Effect, Layer } from 'effect'
import { type BundledEntry, type RollupBundlerShape, RollupBundler } from './rollup-bundler.service.js'

type RolldownFn = typeof import('rolldown').rolldown

type DtsFn = typeof import('@systemfsoftware/rolldown-plugin-dts').dts

type RolldownBundle = Awaited<ReturnType<RolldownFn>>

type GenerateResult = Awaited<ReturnType<RolldownBundle['generate']>>

const isChunk = (output: GenerateResult['output'][number]): output is Extract<GenerateResult['output'][number], { readonly type: 'chunk' }> =>
  output.type === 'chunk'

const chunkCode = (output: GenerateResult): string =>
  output.output.filter(isChunk).map((chunk) => chunk.code).join('\n')

const scopedPackageNameOf = (parts: ReadonlyArray<string>): string => parts.slice(0, 2).join('/')

const unscopedPackageNameOf = (parts: ReadonlyArray<string>, fallback: string): string => parts[0] ?? fallback

const packageNameOf = (specifier: string): string =>
  specifier.startsWith('@') ? scopedPackageNameOf(specifier.split('/')) : unscopedPackageNameOf(specifier.split('/'), specifier)

const startsWithAny = (value: string, prefixes: ReadonlyArray<string>): boolean => prefixes.some((prefix) => value.startsWith(prefix))

const isBareSpecifier = (specifier: string): boolean => !startsWithAny(specifier, ['.', '/', '\u0000'])

const quiet = (): void => undefined

const quietLogger = { info: quiet, warn: quiet, error: quiet }

const buildOf = (rolldown: RolldownFn, dts: DtsFn) => (request: { readonly projectFolder: string; readonly declarationFile: string; readonly bundledPackages: ReadonlyArray<string> }) =>
  Effect.tryPromise({
    try: () =>
      rolldown({
        input: request.declarationFile,
        cwd: request.projectFolder,
        logLevel: 'silent',
        external: (id) => isBareSpecifier(id) && !request.bundledPackages.includes(packageNameOf(id)),
        plugins: [dts({ dtsOnly: true, cwd: request.projectFolder, tsconfig: true, logger: quietLogger })],
      }),
    catch: (error) => ({ issue: error instanceof Error ? error.message : 'the bundler rejected the declaration' }),
  })

const entryOf =
  (rolldown: RolldownFn, dts: DtsFn) =>
  (request: { readonly projectFolder: string; readonly declarationFile: string; readonly exportPath: string; readonly bundledPackages: ReadonlyArray<string> }): Effect.Effect<BundledEntry, { readonly issue: string }> =>
    Effect.flatMap(buildOf(rolldown, dts)(request), (bundle) =>
      Effect.tryPromise({
        try: async () => {
          try {
            return { exportPath: request.exportPath, code: chunkCode(await bundle.generate({ format: 'es' })) }
          } finally {
            await bundle.close()
          }
        },
        catch: (error) => ({ issue: error instanceof Error ? error.message : 'the bundler rejected the declaration' }),
      }),
    )

const runBundles = (rolldown: RolldownFn, dts: DtsFn): RollupBundlerShape => ({
  bundle: (request) =>
    Effect.forEach(
      request.entries,
      (entry) => entryOf(rolldown, dts)({ projectFolder: request.projectFolder, declarationFile: entry.declarationFile, exportPath: entry.exportPath, bundledPackages: request.bundledPackages }),
      { concurrency: 1 },
    ),
})

export const layer: Layer.Layer<RollupBundler, { readonly issue: string }> = Layer.effect(
  RollupBundler,
  Effect.gen(function* () {
    const rolldownModule = yield* Effect.tryPromise({
      try: () => import('rolldown'),
      catch: (error) => ({ issue: `rolldown did not load: ${error instanceof Error ? error.message : "unknown error"}` }),
    })
    const dtsModule = yield* Effect.tryPromise({
      try: () => import('@systemfsoftware/rolldown-plugin-dts'),
      catch: (error) => ({ issue: `@systemfsoftware/rolldown-plugin-dts did not load: ${error instanceof Error ? error.message : "unknown error"}` }),
    })
    return runBundles(rolldownModule.rolldown, dtsModule.dts)
  }),
)
