import { NodeServices } from '@effect/platform-node'
import { describe } from '@systemfsoftware/vitest'
import { Effect, FileSystem, Path } from 'effect'
import { extractReport, type ExtractReportRequest } from '../mod.js'

const tsconfig = `{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "target": "ESNext",
    "strict": true,
    "noEmit": true
  },
  "files": ["index.ts"]
}
`

const errorOf = (entryText: string) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const projectFolder = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'api-extractor-next-' })
    yield* fileSystem.writeFileString(path.join(projectFolder, 'tsconfig.json'), tsconfig)
    yield* fileSystem.writeFileString(path.join(projectFolder, 'index.ts'), entryText)
    const request: ExtractReportRequest = {
      projectFolder,
      entryPoint: 'index.ts',
      tsconfigFilePath: 'tsconfig.json',
      packageName: '@example/extract-error',
    }
    return yield* Effect.flip(extractReport(request))
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))

describe('extractReport on invalid entry modules', (it) => {
  it('Should_FailWithUnresolvedExport_When_EntryExportsMissingNamespace', function* ({ expect }) {
    const error = yield* errorOf("export * as Missing from 'not-installed'\n")
    yield* expect(error).toMatchObject({
      _tag: 'UnresolvedExport',
      entryPoint: 'index.ts',
      exportName: 'Missing',
      modulePath: 'not-installed',
      message:
        'Entry point "index.ts" exports "Missing" from "not-installed", but the target could not be resolved. Fix the module path or export a declared symbol.',
    })
  })

  it('Should_FailWithEntryPointNotModule_When_EntryHasNoModuleSymbol', function* ({ expect }) {
    const error = yield* errorOf('const value = 1\n')
    yield* expect(error).toMatchObject({
      _tag: 'EntryPointNotModule',
      entryPoint: 'index.ts',
      message:
        'Entry point "index.ts" is not a module. Add an export to the entry point or point entryPoint at a module file.',
    })
  })
})
