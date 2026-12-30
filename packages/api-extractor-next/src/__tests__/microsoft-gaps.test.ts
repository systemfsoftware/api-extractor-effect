import { NodeServices } from '@effect/platform-node'
import { describe } from '@systemfsoftware/vitest'
import { Effect, FileSystem, Path, Schema } from 'effect'
import { API } from 'typescript/async'
import { extractOutputs, MissingExport, UnwritableDeclaration, type CompilerFailure } from '../mod.js'
import type { RollupFiles, RollupVariant } from '../request.schema.js'

const GAPS_ROOT = new URL('../../../../test/microsoft-gaps/', import.meta.url).pathname

type MissingExportExpectation = {
  readonly typeName: string
  readonly declaration: string
}

type GapCase = {
  readonly name: string
  readonly packageName: string
  readonly files: ReadonlyArray<string>
  readonly expectedFiles: ReadonlyArray<string>
  readonly variant: RollupVariant
  readonly omitTrimmingComments: boolean
  readonly missingExport?: MissingExportExpectation
  readonly localPackages?: ReadonlyArray<string>
  readonly exports?: Schema.JsonObject
  readonly entryPoint?: string
}

const REPORT_AND_ROLLUP = ['report.api.md', 'rollup.d.ts'] as const

const GAP_CASES: ReadonlyArray<GapCase> = [
  {
    name: 'g11-declare-var-default-name',
    packageName: 'declare-var',
    files: ['index.d.ts', 'const.d.ts', 'var.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g11-import-alias-shadow',
    packageName: 'import-alias-shadow',
    files: ['index.d.ts', 'redux.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g11-exported-import-alias',
    packageName: 'exported-import-alias',
    files: ['index.d.ts', 'foo.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g11-import-equals-external',
    packageName: 'import-equals',
    files: ['index.d.ts', 'foo.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g11-import-type-local-module',
    packageName: 'import-type-local-module',
    files: ['index.d.ts', 'lib.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g11-import-type-loses-member',
    packageName: 'import-type-member',
    files: ['index.d.ts', 'foo.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g11-typeof-import',
    packageName: 'typeof-import',
    files: ['index.d.ts', 'foo.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g2-exports-subpaths',
    packageName: 'multi-entry',
    files: ['index.d.ts', 'extra.d.ts'],
    expectedFiles: ['report.api.md', 'shared.d.ts', 'index.d.ts', 'extra.d.ts'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './extra': { types: './extra.d.ts' },
    },
  },
  {
    name: 'g2-anonymous-default-class',
    packageName: 'anonymous-default-class',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g2-anonymous-default-function',
    packageName: 'anonymous-default-function',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g2-shared-class-entries',
    packageName: 'shared-class',
    files: ['a.d.ts', 'b.d.ts', 'c.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    entryPoint: 'a.d.ts',
    exports: {
      './a': { types: './a.d.ts' },
      './b': { types: './b.d.ts' },
      './c': { types: './c.d.ts' },
    },
  },
  {
    name: 'g4-bundled-export-alias',
    packageName: 'bundled-alias',
    files: ['index.d.ts', 'package-a/index.d.ts', 'package-a/FooInternal.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
    missingExport: { typeName: 'FooExternal', declaration: 'Baz' },
    localPackages: ['package-a'],
  },
  {
    name: 'g4-global-name-suffix',
    packageName: 'global-name',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g4-namespace-global-clash',
    packageName: 'namespace-clash',
    files: ['index.d.ts', 'foo.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
    missingExport: { typeName: 'Bar', declaration: 'NS.Foo' },
  },
  {
    name: 'g5-inline-type-import',
    packageName: 'inline-type-import',
    files: ['index.d.ts', 'some-package.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g5-type-only-class-export',
    packageName: 'type-only-class',
    files: ['index.d.ts', 'some-class.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g6-internal-in-public-rollup',
    packageName: 'internal-public',
    files: ['index.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: true,
  },
  {
    name: 'g6-trimmed-member-in-public-rollup',
    packageName: 'trimmed-member',
    files: ['index.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: false,
  },
  {
    name: 'g6-namespace-internal-member-in-public-rollup',
    packageName: 'namespace-internal',
    files: ['index.d.ts', 'ns.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: false,
  },
  {
    name: 'g6-source-namespace-internal-member-in-public-rollup',
    packageName: 'source-namespace-internal',
    files: ['index.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: false,
  },
  {
    name: 'g6-package-documentation-in-rollup',
    packageName: 'package-documentation',
    files: ['index.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: false,
  },
  {
    name: 'g6-missing-release-tag-forgotten',
    packageName: 'missing-tag',
    files: ['index.d.ts', 'X.d.ts'],
    expectedFiles: ['messages.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    missingExport: { typeName: 'Y', declaration: 'X.x' },
  },
  {
    name: 'g6-synthetic-base-warning',
    packageName: 'synthetic-base',
    files: ['index.d.ts', 'foo.d.ts'],
    expectedFiles: ['report.api.md'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g7-unused-import',
    packageName: 'unused-import',
    files: ['index.d.ts', 'dep.d.ts'],
    expectedFiles: ['report.public.api.md', 'rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: true,
  },
  {
    name: 'g9-report-warning-location',
    packageName: 'report-location',
    files: ['index.d.ts', 'hidden.d.ts'],
    expectedFiles: ['report.api.md'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
]

const OPEN_GAPS: ReadonlyMap<string, string> = new Map([
  [
    'g5-inline-type-import/report.api.md',
    'G5: the report writer is unchanged in this unit and prints import type instead of import { type X }',
  ],
  [
    'g5-type-only-class-export/report.api.md',
    'G5: the report writer is unchanged in this unit and prints export type instead of the type-only comment',
  ],
  [
    'g7-unused-import/report.public.api.md',
    'G7: the report writer is unchanged in this unit and has no public report variant',
  ],
  [
    'g9-report-warning-location/report.api.md',
    'G9: the warning footer and message families are the messages and report units, not this one',
  ],
])

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true
  }
}
`

const TSCONFIG_WITH_PATHS = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true,
    "baseUrl": ".",
    "paths": {
      "package-a": ["./package-a"]
    }
  }
}
`

const packageJsonOf = (
  name: string,
  exportsValue?: Schema.JsonObject,
): Effect.Effect<string, Schema.SchemaError> =>
  Schema.encodeEffect(Schema.fromJsonString(Schema.Json))({
    name,
    version: '1.0.0',
    types: './index.d.ts',
    ...(exportsValue === undefined ? {} : { exports: exportsValue }),
  }).pipe(Effect.map((text) => `${text}\n`))

const writeProjectFile = (
  fileSystem: FileSystem.FileSystem,
  path: Path.Path,
  projectFolder: string,
  file: string,
  text: string,
) =>
  Effect.gen(function* () {
    const target = path.join(projectFolder, file)
    yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true })
    yield* fileSystem.writeFileString(target, text)
  })

const prepareProject = (gapCase: GapCase) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const sourceFolder = path.join(GAPS_ROOT, gapCase.name, 'input')
    const projectFolder = yield* fileSystem.makeTempDirectoryScoped({ prefix: `microsoft-gap-${gapCase.name}-` })
    for (const file of gapCase.files) {
      yield* writeProjectFile(
        fileSystem,
        path,
        projectFolder,
        file,
        yield* fileSystem.readFileString(path.join(sourceFolder, file)),
      )
    }
    const packageJson = yield* packageJsonOf(gapCase.packageName, gapCase.exports)
    yield* writeProjectFile(fileSystem, path, projectFolder, 'package.json', packageJson)
    yield* writeProjectFile(
      fileSystem,
      path,
      projectFolder,
      'tsconfig.json',
      gapCase.localPackages === undefined ? TSCONFIG : TSCONFIG_WITH_PATHS,
    )
    for (const localPackage of gapCase.localPackages ?? []) {
      const localPackageJson = yield* packageJsonOf(localPackage)
      yield* writeProjectFile(
        fileSystem, path, projectFolder, path.join(localPackage, 'package.json'), localPackageJson,
      )
    }
    return projectFolder
  })

type ExtractOutputsResult = {
  readonly reportText: string
  readonly rollups: Readonly<Record<RollupVariant, string>>
  readonly rollupFiles?: Readonly<Record<RollupVariant, RollupFiles>>
}

type Outcome =
  | { readonly ok: true; readonly value: ExtractOutputsResult }
  | { readonly ok: false; readonly error: CompilerFailure }

type CaseFailure = {
  readonly name: string
  readonly file: string
  readonly problem: string
}

const actualOf = (
  outcome: Extract<Outcome, { readonly ok: true }>,
  gapCase: GapCase,
  file: string,
): string | undefined => {
  if (file === 'report.api.md') return outcome.value.reportText
  if (file === 'rollup.d.ts') return outcome.value.rollups[gapCase.variant]
  const files = outcome.value.rollupFiles?.[gapCase.variant]
  if (files !== undefined) {
    if (file === files.shared.fileName) return files.shared.text
    return files.entries.find((entry) => entry.fileName === file)?.text
  }
  return undefined
}

const errorTextOf = (error: CompilerFailure): string =>
  Schema.is(UnwritableDeclaration)(error) ? `UnwritableDeclaration: ${error.message}` : error.message
const errorExpectedFailuresOf = (gapCase: GapCase, outcome: Outcome) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const expected = yield* fileSystem.readFileString(path.join(GAPS_ROOT, gapCase.name, 'expected', 'error.txt'))
    if (outcome.ok) {
      return [{ name: gapCase.name, file: 'error.txt', problem: 'expected an error, but extraction succeeded' }]
    }
    const actual = errorTextOf(outcome.error)
    const expectedText = expected.endsWith('\n') ? expected.slice(0, -1) : expected
    return actual === expectedText
      ? []
      : [{ name: gapCase.name, file: 'error.txt', problem: `error differs from expected:\n${actual}` }]
  })
const caseFailuresOf = (gapCase: GapCase, outcome: Outcome) =>
  Effect.gen(function* () {
    if (gapCase.expectedFiles.includes('error.txt')) return yield* errorExpectedFailuresOf(gapCase, outcome)
    if (gapCase.missingExport !== undefined) {
      if (outcome.ok) {
        return [{ name: gapCase.name, file: 'error', problem: 'expected MissingExport, but extraction succeeded' }]
      }
      const expected = gapCase.missingExport
      if (!Schema.is(MissingExport)(outcome.error)) {
        return [
          {
            name: gapCase.name,
            file: 'error',
            problem: `expected MissingExport, got ${outcome.error.message}`,
          },
        ]
      }
      return outcome.error.typeName === expected.typeName && outcome.error.declaration === expected.declaration
        ? []
        : [
            {
              name: gapCase.name,
              file: 'error',
              problem: `expected MissingExport ${expected.typeName} in ${expected.declaration}, got ${outcome.error.typeName} in ${outcome.error.declaration}`,
            },
          ]
    }
    if (!outcome.ok) {
      return [{ name: gapCase.name, file: 'error', problem: `unexpected failure: ${outcome.error.message}` }]
    }
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const failures: Array<CaseFailure> = []
    for (const file of gapCase.expectedFiles) {
      const expected = yield* fileSystem.readFileString(path.join(GAPS_ROOT, gapCase.name, 'expected', file))
      const actual = actualOf(outcome, gapCase, file)
      const openReason = OPEN_GAPS.get(`${gapCase.name}/${file}`)
      if (openReason !== undefined) {
        if (actual !== undefined && actual === expected) {
          failures.push({
            name: gapCase.name,
            file,
            problem: `listed open (${openReason}) but now equals expected`,
          })
        }
        continue
      }
      if (actual !== expected) {
        failures.push({
          name: gapCase.name,
          file,
          problem: actual === undefined ? 'no output was produced' : 'output differs from expected',
        })
      }
    }
    return failures
  })

const consumerTsconfig = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "skipLibCheck": false,
    "noEmit": true
  },
  "include": ["consumer.ts"]
}
`
const consumerSource = `import { Widget } from './a.js'
import { Alias } from './b.js'
declare const widget: Widget
const alias: Alias = widget
const back: Widget = alias
export { alias, back }
`
const rollupDiagnosticsOf = (folder: string) =>
  Effect.gen(function* () {
    const api = new API()
    return yield* Effect.gen(function* () {
      const parsed = yield* Effect.promise(() => api.parseConfigFile(`${folder}/tsconfig.json`))
      const program = yield* Effect.promise(() => api.createProgram(parsed.fileNames, parsed.options))
      return yield* Effect.gen(function* () {
        const groups = yield* Effect.promise(() => Promise.all([
          program.getProgramDiagnostics(),
          program.getSyntacticDiagnostics(),
          program.getSemanticDiagnostics(),
        ]))
        return groups.flatMap((diagnostics) =>
          diagnostics.map((item) => `${item.fileName ?? ''}:${item.code}:${item.text}`),
        )
      }).pipe(Effect.ensuring(Effect.promise(() => program.dispose())))
    }).pipe(Effect.ensuring(Effect.promise(() => api.close())))
  })

const sharedClassConsumerFailuresOf = (result: ExtractOutputsResult) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const rollupFiles = result.rollupFiles
    if (rollupFiles === undefined) return ['no rollup files']
    const failures: Array<string> = []
    for (const variant of ['untrimmed', 'alpha', 'beta', 'public'] as const) {
      const files = rollupFiles[variant]
      const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: `microsoft-gap-consumer-${variant}-` })
      const write = (name: string, text: string) =>
        fileSystem.writeFileString(path.join(folder, name), text)
      yield* write('package.json', '{"name":"consumer","type":"module"}\n')
      yield* write('tsconfig.json', consumerTsconfig)
      yield* write('consumer.ts', consumerSource)
      yield* write(files.shared.fileName, files.shared.text)
      for (const entry of files.entries) yield* write(entry.fileName, entry.text)
      const failuresForVariant = yield* rollupDiagnosticsOf(folder)
      if (failuresForVariant.length > 0) failures.push(`${variant}: ${failuresForVariant.join('; ')}`)
    }
    return failures
  })

const runCase = (gapCase: GapCase) =>
  Effect.gen(function* () {
    const projectFolder = yield* prepareProject(gapCase)
    const outcome = yield* extractOutputs({
      projectFolder,
      entryPoint: gapCase.entryPoint ?? 'index.d.ts',
      tsconfigFilePath: 'tsconfig.json',
      packageName: gapCase.packageName,
      omitTrimmingComments: gapCase.omitTrimmingComments,
    }).pipe(
      Effect.map((value): Outcome => ({ ok: true, value })),
      Effect.catch((error): Effect.Effect<Outcome> => Effect.succeed({ ok: false, error })),
    )
    return yield* caseFailuresOf(gapCase, outcome)
  })

describe('Microsoft API Extractor gap cases', (it) => {
  it(
    'Should_MatchExpectedOutputsOrListOpenGaps_When_ExtractingEveryGapCase',
    function* ({ expect }) {
      const failures = yield* Effect.forEach(GAP_CASES, runCase, { concurrency: 1 }).pipe(
        Effect.map((perCase) => perCase.flat()),
        Effect.scoped,
        Effect.provide(NodeServices.layer),
      )
      const expectedOpenCount = OPEN_GAPS.size
      const openSeen = GAP_CASES.flatMap((gapCase) =>
        gapCase.expectedFiles
          .map((file) => `${gapCase.name}/${file}`)
          .filter((key) => OPEN_GAPS.has(key)),
      )
      const staleOpen = Array.from(OPEN_GAPS.keys()).filter((key) => !openSeen.includes(key))
      yield* expect({ failures, openCount: openSeen.length, expectedOpenCount, staleOpen }).toEqual({
        failures: [],
        openCount: expectedOpenCount,
        expectedOpenCount,
        staleOpen: [],
      })
    },
    60_000,
  )

  it(
    'Should_TypecheckSharedClassConsumer_When_TwoEntriesShareOneClass',
    function* ({ expect }) {
      const diagnostics = yield* Effect.gen(function* () {
        const gapCase: GapCase = {
          name: 'g2-shared-class-entries',
          packageName: 'shared-class-rollups',
          files: ['a.d.ts', 'b.d.ts'],
          expectedFiles: [],
          variant: 'untrimmed',
          omitTrimmingComments: false,
          entryPoint: 'a.d.ts',
          exports: {
            './a': { types: './a.d.ts' },
            './b': { types: './b.d.ts' },
          },
        }
        const projectFolder = yield* prepareProject(gapCase)
        const result = yield* extractOutputs({
          projectFolder,
          entryPoint: 'a.d.ts',
          tsconfigFilePath: 'tsconfig.json',
          packageName: gapCase.packageName,
          omitTrimmingComments: false,
        })
        return yield* sharedClassConsumerFailuresOf(result)
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
      yield* expect(diagnostics).toEqual([])
    },
    60_000,
  )
})
