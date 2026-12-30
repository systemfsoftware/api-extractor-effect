import { NodeServices } from '@effect/platform-node'
import { describe } from '@systemfsoftware/vitest'
import { Effect, FileSystem, Path } from 'effect'
import type { CompilerFailure } from '../errors.schema.js'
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

const writeProjectFile = (
  fileSystem: FileSystem.FileSystem, path: Path.Path, projectFolder: string, file: string, text: string,
) =>
  Effect.gen(function* () {
    const target = path.join(projectFolder, file)
    yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true })
    yield* fileSystem.writeFileString(target, text)
  })

const requestOf = (
  entryText: string, files: ReadonlyArray<readonly [string, string]> = [],
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const projectFolder = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'api-extractor-next-' })
    const projectFiles: ReadonlyArray<readonly [string, string]> = [
      ['tsconfig.json', tsconfig], ['index.ts', entryText], ...files,
    ]
    yield* Effect.forEach(projectFiles, ([file, text]) => writeProjectFile(fileSystem, path, projectFolder, file, text))
    return {
      projectFolder,
      entryPoint: 'index.ts',
      tsconfigFilePath: 'tsconfig.json',
      packageName: '@example/extract-error',
    } satisfies ExtractReportRequest
  })

const reportOf = (entryText: string, files?: ReadonlyArray<readonly [string, string]>) =>
  requestOf(entryText, files).pipe(
    Effect.flatMap((request) => extractReport(request)),
    Effect.map((result) => result.reportText),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

const errorOf = (entryText: string, files?: ReadonlyArray<readonly [string, string]>) =>
  requestOf(entryText, files).pipe(
    Effect.flatMap((request) => Effect.flip(extractReport(request))),
    Effect.map((error): CompilerFailure => error),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

const externalPackageFiles: ReadonlyArray<readonly [string, string]> = [
  ['node_modules/external-pkg/package.json', '{"name":"external-pkg","version":"1.0.0","types":"index.d.ts"}'],
  ['node_modules/external-pkg/index.d.ts', 'export interface ExternalThing { readonly value: string }\n'],
]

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

  it('Should_PrintExternalStarExport_When_EntryStarExportsExternalModule', function* ({ expect }) {
    const reportText = yield* reportOf("export type * from 'external-pkg'\n", externalPackageFiles)
    yield* expect({ starLine: reportText.includes('export * from "external-pkg";') }).toEqual({ starLine: true })
  })

  it('Should_FailWithUnresolvedExport_When_EntryHasExternalStarAndMissingNamespaceExport', function* ({ expect }) {
    const error = yield* errorOf(
      "export type * from 'external-pkg'\nexport * as Missing from 'not-installed'\n",
      externalPackageFiles,
    )
    yield* expect(error).toMatchObject({
      _tag: 'UnresolvedExport',
      entryPoint: 'index.ts',
      exportName: 'Missing',
      modulePath: 'not-installed',
      message:
        'Entry point "index.ts" exports "Missing" from "not-installed", but the target could not be resolved. Fix the module path or export a declared symbol.',
    })
  })
})
