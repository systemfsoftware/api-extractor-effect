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
    name: 'g2-exports-wildcard-error',
    packageName: 'wildcard-export',
    files: ['index.d.ts', 'w/x.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './w/*': { types: './w/*.d.ts' },
    },
  },
  {
    name: 'g2-exports-condition-conflict-error',
    packageName: 'condition-conflict',
    files: ['index.d.mts', 'index.d.cts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': {
        import: { types: './index.d.mts' },
        require: { types: './index.d.cts' },
      },
    },
  },
  {
    name: 'g2-exports-untyped-targets',
    packageName: 'untyped-targets',
    files: ['index.d.ts', 'b.js', 'data.json'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './b': './b.js',
      './data': './data.json',
      './none': null,
    },
  },
  {
    name: 'g2-js-target-entry',
    packageName: 'js-target-entry',
    files: ['index.d.ts', 'b.js', 'b.d.ts'],
    expectedFiles: ['report.api.md', 'shared.d.ts', 'index.d.ts', 'b.d.ts'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './b': './b.js',
    },
  },
  {
    name: 'g2-nested-external-star',
    packageName: 'nested-external-star',
    files: ['index.d.ts', 'inner.d.ts', 'b.d.ts', 'foo/index.d.ts'],
    expectedFiles: ['report.api.md', 'shared.d.ts', 'index.d.ts', 'b.d.ts'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './b': { types: './b.d.ts' },
    },
    localPackages: ['foo'],
  },
  {
    name: 'g2-same-name-different-types',
    packageName: 'same-name-different-types',
    files: ['index.d.ts', 'b.d.ts'],
    expectedFiles: ['report.api.md', 'shared.d.ts', 'index.d.ts', 'b.d.ts'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './b': { types: './b.d.ts' },
    },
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
  {
    name: 'g1-namespace-members',
    packageName: 'namespace-members',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-module-declaration',
    packageName: 'module-decl',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-global-augmentation',
    packageName: 'global-aug',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-renamed-reference',
    packageName: 'renamed-reference',
    files: ['index.d.ts', 'b.d.ts'],
    expectedFiles: ['report.api.md', 'shared.d.ts', 'augmentation.d.ts', 'index.d.ts', 'b.d.ts'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: { '.': { types: './index.d.ts' }, './b': { types: './b.d.ts' } },
  },
  {
    name: 'g3-two-entries',
    packageName: 'two-entries',
    files: ['index.d.ts', 'augment.d.ts', 'b.d.ts'],
    expectedFiles: [
      'report.api.md', 'shared.d.ts', 'augmentation.d.ts',
      'augmentation-2.d.ts', 'index.d.ts', 'b.d.ts',
    ],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: { '.': { types: './index.d.ts' }, './b': { types: './b.d.ts' } },
  },
  {
    name: 'g3-multi-entry-missing-export',
    packageName: 'multi-entry-missing',
    files: ['index.d.ts', 'opt.d.ts', 'b.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: { '.': { types: './index.d.ts' }, './b': { types: './b.d.ts' } },
  },
  {
    name: 'g3-owner-only-block-two-entries',
    packageName: 'owner-only-block',
    files: ['index.d.ts', 'b.d.ts'],
    expectedFiles: [
      'report.api.md', 'shared.d.ts', 'augmentation.d.ts', 'index.d.ts', 'b.d.ts',
    ],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: { '.': { types: './index.d.ts' }, './b': { types: './b.d.ts' } },
  },
  {
    name: 'g3-three-entries-two-owners',
    packageName: 'three-entries-two-owners',
    files: ['index.d.ts', 'b.d.ts', 'c.d.ts', 'augment.d.ts'],
    expectedFiles: [
      'report.api.md', 'shared.d.ts', 'augmentation.d.ts', 'augmentation-2.d.ts',
      'index.d.ts', 'b.d.ts', 'c.d.ts',
    ],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: {
      '.': { types: './index.d.ts' },
      './b': { types: './b.d.ts' },
      './c': { types: './c.d.ts' },
    },
  },
  {
    name: 'g3-same-text-different-types',
    packageName: 'same-text-different-types',
    files: ['index.d.ts', 'b.d.ts'],
    expectedFiles: [
      'report.api.md', 'shared.d.ts', 'augmentation.d.ts', 'augmentation-2.d.ts', 'index.d.ts', 'b.d.ts',
    ],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: { '.': { types: './index.d.ts' }, './b': { types: './b.d.ts' } },
  },
  {
    name: 'g3-same-text-shared-type',
    packageName: 'same-text-shared-type',
    files: ['o.d.ts', 'index.d.ts', 'b.d.ts'],
    expectedFiles: ['report.api.md', 'shared.d.ts', 'index.d.ts', 'b.d.ts'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    exports: { '.': { types: './index.d.ts' }, './b': { types: './b.d.ts' } },
  },
  {
    name: 'g3-side-effect-import',
    packageName: 'side-effect-import',
    files: ['index.d.ts', 'augment.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-block-missing-export',
    packageName: 'block-missing-export',
    files: ['index.d.ts', 'hidden.d.ts'],
    expectedFiles: [],
    variant: 'untrimmed',
    omitTrimmingComments: false,
    missingExport: { typeName: 'Hidden', declaration: 'Window.hidden' },
  },
  {
    name: 'g3-local-augmentation',
    packageName: 'local-augmentation',
    files: ['index.d.ts', 'local.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-tagged-member',
    packageName: 'tagged-member',
    files: ['index.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: true,
  },
  {
    name: 'g3-nested-namespace-exports',
    packageName: 'nested-namespace',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-default-export',
    packageName: 'default-export',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-script-ambient-module',
    packageName: 'script-ambient-module',
    files: ['index.d.ts', 'amb.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-script-bodyless-module',
    packageName: 'script-bodyless-module',
    files: ['index.d.ts', 'amb.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-script-global-interface',
    packageName: 'script-global-interface',
    files: ['index.d.ts', 'amb.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-unmatched-relative-augmentation',
    packageName: 'unmatched-relative-augmentation',
    files: ['index.d.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g3-local-augmentation-ts',
    packageName: 'local-augmentation-ts',
    files: ['index.d.ts', 'local.ts'],
    expectedFiles: ['error.txt'],
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g8-export-var',
    packageName: 'export-var',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g10-private-remarks',
    packageName: 'private-remarks',
    files: ['index.d.ts'],
    expectedFiles: REPORT_AND_ROLLUP,
    variant: 'untrimmed',
    omitTrimmingComments: false,
  },
  {
    name: 'g13-union-member-tags',
    packageName: 'union-tags',
    files: ['index.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: true,
  },
  {
    name: 'g13-export-statement-internal',
    packageName: 'export-statement',
    files: ['index.d.ts', 'secret.d.ts'],
    expectedFiles: ['rollup.d.ts'],
    variant: 'public',
    omitTrimmingComments: true,
  },
]

const OPEN_GAPS: ReadonlyMap<string, string> = new Map([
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
  [
    'g13-union-member-tags/rollup.d.ts',
    'G13: release tags on union members are not modelled, so trimming cannot drop a single member',
  ],
  [
    'g13-export-statement-internal/rollup.d.ts',
    'G13: a TSDoc release tag on an export statement is not attached to the re-exported declarations',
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
    const extra = files.extra.find((item) => item.fileName === file)
    if (extra !== undefined) return extra.text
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

const CONSUMER_VARIANTS: ReadonlyArray<RollupVariant> = ['untrimmed', 'alpha', 'beta', 'public']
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
  result.rollupFiles === undefined
    ? Effect.succeed(['no rollup files'])
    : consumerFailuresOf(result, consumerSource)
const consumerFailuresOf = (
  result: ExtractOutputsResult,
  source: string,
  extraFiles: ReadonlyArray<readonly [string, string]> = [],
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const folder = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'microsoft-gap-consumer-' })
    yield* writeProjectFile(fileSystem, path, folder, 'package.json', '{"name":"consumer","type":"module"}\n')
    for (const variant of CONSUMER_VARIANTS) {
      const variantFolder = path.join(folder, variant)
      yield* writeProjectFile(fileSystem, path, variantFolder, 'consumer.ts', source)
      yield* writeProjectFile(fileSystem, path, variantFolder, 'tsconfig.json', consumerTsconfig)
      for (const [name, text] of extraFiles) {
        yield* writeProjectFile(fileSystem, path, variantFolder, name, text)
      }
      if (result.rollupFiles === undefined) {
        yield* writeProjectFile(fileSystem, path, variantFolder, 'index.d.ts', result.rollups[variant])
      } else {
        const files = result.rollupFiles[variant]
        yield* writeProjectFile(fileSystem, path, variantFolder, files.shared.fileName, files.shared.text)
        for (const extra of files.extra) {
          yield* writeProjectFile(fileSystem, path, variantFolder, extra.fileName, extra.text)
        }
        for (const entry of files.entries) {
          yield* writeProjectFile(fileSystem, path, variantFolder, entry.fileName, entry.text)
        }
      }
    }
    return yield* Effect.forEach(CONSUMER_VARIANTS, (variant) =>
      rollupDiagnosticsOf(path.join(folder, variant)).pipe(
        Effect.map((diagnostics) => diagnostics.map((diagnostic) => `${variant}: ${diagnostic}`)),
      ), { concurrency: 1 }).pipe(Effect.map((groups) => groups.flat()))
  })

const gapCaseOf = (name: string): Effect.Effect<GapCase> => {
  const entry = GAP_CASES.find((item) => item.name === name)
  return entry === undefined ? Effect.die(`missing gap case ${name}`) : Effect.succeed(entry)
}
const extractGapCaseOf = (gapCase: GapCase) =>
  Effect.gen(function* () {
    const projectFolder = yield* prepareProject(gapCase)
    return yield* extractOutputs({
      projectFolder,
      entryPoint: gapCase.entryPoint ?? 'index.d.ts',
      tsconfigFilePath: 'tsconfig.json',
      packageName: gapCase.packageName,
      omitTrimmingComments: gapCase.omitTrimmingComments,
    })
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

type ConsumerCase = {
  readonly name: string
  readonly gapCase?: string
  readonly consumer: string
  readonly extraFiles?: ReadonlyArray<readonly [string, string]>
  readonly expectFailureText?: string
}

type ConsumerVariantView = {
  readonly variant: RollupVariant
  readonly count: number
  readonly hasExpected: boolean
}
type ConsumerView = ReadonlyArray<string> | ReadonlyArray<ConsumerVariantView>

const gapCaseNameOf = (consumerCase: ConsumerCase): string =>
  consumerCase.gapCase ?? consumerCase.name
const consumerViewOf = (
  consumerCase: ConsumerCase,
  failures: ReadonlyArray<string>,
): ConsumerView => {
  const expectedText = consumerCase.expectFailureText
  if (expectedText === undefined) return failures
  return CONSUMER_VARIANTS.map((variant) => {
    const diagnostics = failures.filter((failure) => failure.startsWith(`${variant}: `))
    return {
      variant,
      count: diagnostics.length,
      hasExpected: diagnostics.some((diagnostic) => diagnostic.includes(expectedText)),
    }
  })
}
const expectedConsumerViewOf = (consumerCase: ConsumerCase): ConsumerView =>
  consumerCase.expectFailureText === undefined
    ? []
    : CONSUMER_VARIANTS.map((variant) => ({ variant, count: 1, hasExpected: true }))

const CONSUMER_CASES: ReadonlyArray<ConsumerCase> = [
  {
    name: 'g2-same-name-different-types',
    consumer: `import type { Options as A } from './index.js'
import type { Options as B } from './b.js'
export const a: A = { a: 1 }
export const b: B = { b: 1 }
`,
  },
  {
    name: 'g2-nested-external-star',
    consumer: `import type { Ext, I } from './index.js'
import type { B } from './b.js'
export const ext: Ext = { e: 1 }
export const i: I = { i: 1 }
export const b: B = { b: 1 }
// @ts-expect-error
import type { Ext as No } from './b.js'
`,
    extraFiles: [
      ['node_modules/foo/package.json', '{"name":"foo","version":"1.0.0","types":"./index.d.ts"}\n'],
      ['node_modules/foo/index.d.ts', "export declare class Foo { private x: 1 }\nexport interface Ext { e: 1 }\n"],
    ],
  },
  {
    name: 'g2-js-target-entry',
    consumer: `import type { A } from './index.js'
import type { B } from './b.js'
export const a: A = { a: 1 }
export const b: B = { b: 1 }
`,
  },
  {
    name: 'g2-anonymous-default-function',
    consumer: `import f from './index.js'
export const a: string = f('')
export const b: number = f(1)
`,
  },
  {
    name: 'g3-module-declaration',
    consumer: `import { test } from './index.js'
export const value: string = test
`,
  },
  {
    name: 'g3-global-augmentation',
    consumer: `import type { Widget } from './index.js'
declare const windowLike: Window
const widget: Widget = windowLike.widget
export { widget }
`,
  },
  {
    name: 'g3-renamed-reference',
    consumer: `import type { Widget as Renamed } from './b.js'
declare const windowLike: Window
const widget: Renamed = windowLike.widget
export { widget }
`,
  },
  {
    name: 'g3-two-entries',
    consumer: `import type { Shared } from './index.js'
import type { Own } from './b.js'
import type { Registry } from 'ext'
declare const windowLike: Window
const shared: Shared = windowLike.shared
declare const registry: Registry
const own: Own = registry.own
export { shared, own }
`,
    extraFiles: [
      ['node_modules/ext/package.json', '{"name":"ext","version":"1.0.0","types":"index.d.ts"}\n'],
      ['node_modules/ext/index.d.ts', 'export { }\n'],
    ],
  },
  {
    name: 'g3-side-effect-import',
    consumer: `import type { Widget } from './index.js'
declare const windowLike: Window
const widget: Widget = windowLike.widget
export { widget }
`,
  },
  {
    name: 'g3-tagged-member',
    consumer: `import type { Widget } from './index.js'
export const widget: Widget = { size: 1 }
`,
  },
  {
    name: 'g3-nested-namespace-exports',
    consumer: `import './index.js'
export const q: N.Q = 1
`,
  },
  {
    name: 'g3-default-export',
    consumer: `import type { Widget } from './index.js'
export const widget: Widget = { size: 1 }
`,
  },
  {
    name: 'g3-owner-only-block-two-entries',
    consumer: `import './index.js'
declare const values: number[]
export const value: 1 = values.zz()
`,
  },
  {
    name: 'g3-owner-only-block-two-entries-nonowner',
    gapCase: 'g3-owner-only-block-two-entries',
    consumer: `import './b.js'
declare const values: number[]
export const value = values.zz()
`,
    expectFailureText: "Property 'zz' does not exist",
  },
  {
    name: 'g3-same-text-different-types-owner-index',
    gapCase: 'g3-same-text-different-types',
    consumer: `import './index.js'
declare const values: number[]
export const value: 1 = values.zz().i
`,
  },
  {
    name: 'g3-same-text-different-types-owner-b',
    gapCase: 'g3-same-text-different-types',
    consumer: `import './b.js'
declare const values: number[]
export const value: 1 = values.zz().b
`,
  },
  {
    name: 'g3-same-text-shared-type-entry-index',
    gapCase: 'g3-same-text-shared-type',
    consumer: `import './index.js'
declare const values: number[]
export const value: 1 = values.zz().i
`,
  },
  {
    name: 'g3-same-text-shared-type-entry-b',
    gapCase: 'g3-same-text-shared-type',
    consumer: `import './b.js'
declare const values: number[]
export const value: 1 = values.zz().i
`,
  },
  {
    name: 'g3-three-entries-two-owners',
    consumer: `import type { Shared, Shared as SharedB } from './index.js'
import type { Shared as SecondShared } from './b.js'
export const shared: Shared = { value: 'a' }
export const second: SecondShared = { value: 'b' }
export const sharedB: SharedB = { value: 'c' }
export const value: SharedTag = { value: 'tag' }
`,
  },
  {
    name: 'g3-three-entries-two-owners-nonowner',
    gapCase: 'g3-three-entries-two-owners',
    consumer: `import './c.js'
export const value: SharedTag = 'x'
`,
    expectFailureText: "Cannot find name 'SharedTag'",
  },
  {
    name: 'g3-three-entries-two-owners-other-owner',
    gapCase: 'g3-three-entries-two-owners',
    consumer: `import './c.js'
declare const values: number[]
export const value: 3 = values.cc()
`,
  },
  {
    name: 'g3-three-entries-two-owners-owner-without-other-set',
    gapCase: 'g3-three-entries-two-owners',
    consumer: `import './index.js'
declare const values: number[]
export const value = values.cc()
`,
    expectFailureText: "Property 'cc' does not exist",
  },
]

describe('Microsoft API Extractor gap cases', (it) => {
  it(
    'Should_ListEveryOpenGapInACaseAndCountIt_When_CheckingOpenGaps',
    function* ({ expect }) {
      const expectedOpenCount = OPEN_GAPS.size
      const openSeen = GAP_CASES.flatMap((gapCase) =>
        gapCase.expectedFiles
          .map((file) => `${gapCase.name}/${file}`)
          .filter((key) => OPEN_GAPS.has(key)),
      )
      const staleOpen = Array.from(OPEN_GAPS.keys()).filter((key) => !openSeen.includes(key))
      yield* expect({ openCount: openSeen.length, expectedOpenCount, staleOpen }).toEqual({
        openCount: expectedOpenCount,
        expectedOpenCount,
        staleOpen: [],
      })
    },
  )

  for (const gapCase of GAP_CASES) {
    it(
      `Should_MatchExpectedOutputsOrListOpenGaps_When_Extracting_${gapCase.name}`,
      function* ({ expect }) {
        const failures = yield* runCase(gapCase).pipe(
          Effect.scoped,
          Effect.provide(NodeServices.layer),
        )
        yield* expect(failures).toEqual([])
      },
      60_000,
    )
  }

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

  for (const consumerCase of CONSUMER_CASES) {
    it(
      `Should_TypecheckConsumer_When_Extracting_${consumerCase.name}`,
      function* ({ expect }) {
        const failures = yield* Effect.gen(function* () {
          const gapCase = yield* gapCaseOf(gapCaseNameOf(consumerCase))
          const result = yield* extractGapCaseOf(gapCase)
          return yield* consumerFailuresOf(result, consumerCase.consumer, consumerCase.extraFiles)
        }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
        yield* expect(consumerViewOf(consumerCase, failures)).toEqual(expectedConsumerViewOf(consumerCase))
      },
      60_000,
    )
  }
})
