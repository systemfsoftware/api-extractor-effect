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

const buildOf = (rolldown: RolldownFn, dts: DtsFn) => (request: { readonly projectFolder: string; readonly declarationFile: string }) =>
  Effect.tryPromise({
    try: () =>
      rolldown({
        input: request.declarationFile,
        cwd: request.projectFolder,
        logLevel: 'silent',
        plugins: [dts({ dtsOnly: true, cwd: request.projectFolder, tsconfig: true })],
      }),
    catch: (error) => ({ issue: error instanceof Error ? error.message : 'the bundler rejected the declaration' }),
  })

const entryOf =
  (rolldown: RolldownFn, dts: DtsFn) =>
  (request: { readonly projectFolder: string; readonly declarationFile: string; readonly exportPath: string }): Effect.Effect<BundledEntry, { readonly issue: string }> =>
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
      (entry) => entryOf(rolldown, dts)({ projectFolder: request.projectFolder, declarationFile: entry.declarationFile, exportPath: entry.exportPath }),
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
