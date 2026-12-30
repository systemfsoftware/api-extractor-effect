import { NodeServices } from '@effect/platform-node'
import { Extractor } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Path } from 'effect'
import { jsonText } from './__fixtures__/json-text.js'

const Feature = makeFeature({ it })

const services = NodeServices.layer
const layer = Layer.merge(services, Extractor.extractionInputLayer.pipe(Layer.provide(services)))

const packageOf = (files: Record<string, string>) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'extraction-input-' })
    yield* Effect.forEach(
      Object.entries(files),
      ([file, text]) =>
        Effect.gen(function* () {
          const target = path.join(root, file)
          yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true })
          yield* fileSystem.writeFileString(target, text)
        }),
      { discard: true },
    )
    return root
  })

const loadOf = (folder: string) => Effect.flatMap(Extractor.ExtractionInput, (input) => input.load({ folder, configFile: undefined }))

const manifest = jsonText({
  name: '@scope/thing',
  version: '1.2.3',
  exports: {
    '.': { '@systemfsoftware/source': './src/index.ts' },
    './other': { '@systemfsoftware/source': './src/other.ts' },
  },
})

const TSCONFIG = jsonText({ compilerOptions: { declaration: true, outDir: 'dist' } })

const withBase = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'dist/index.d.ts': 'export declare const value: number;\n',
  'api-extractor-base.json': jsonText({
    mainEntryPointFilePath: './dist/index.d.ts',
    dtsRollup: { enabled: true },
    apiReport: { enabled: false, reportFileName: 'base-report' },
  }),
  'api-extractor.json': jsonText({ extends: './api-extractor-base.json', apiReport: { enabled: true } }),
})

const scopedName = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'dist/index.d.ts': 'export declare const value: number;\n',
  'api-extractor.json': jsonText({ mainEntryPointFilePath: './dist/index.d.ts', apiReport: { enabled: true } }),
})

const unknownKey = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'dist/index.d.ts': 'export declare const value: number;\n',
  'api-extractor.json': jsonText({ mainEntryPointFilePath: './dist/index.d.ts', bundlePackages: [] }),
})

const cycled = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'dist/index.d.ts': 'export declare const value: number;\n',
  'api-extractor-base.json': jsonText({ extends: './api-extractor.json' }),
  'api-extractor.json': jsonText({ extends: './api-extractor-base.json', mainEntryPointFilePath: './dist/index.d.ts' }),
})

const withCustomTag = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'dist/index.d.ts': 'export declare const value: number;\n',
  'tsdoc.json': jsonText({ tagDefinitions: [{ tagName: '@category', syntaxKind: 'modifier' }] }),
  'api-extractor.json': jsonText({ mainEntryPointFilePath: './dist/index.d.ts' }),
})

const withOptions = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'dist/index.d.ts': 'export declare const value: number;\n',
  'api-extractor.json': jsonText({
    mainEntryPointFilePath: './dist/index.d.ts',
    compiler: { skipLibCheck: true },
    testMode: true,
    docModel: { enabled: true },
  }),
})

const withTrimUnusedImports = (value: boolean) =>
  packageOf({
    'package.json': manifest,
    'tsconfig.json': TSCONFIG,
    'dist/index.d.ts': 'export declare const value: number;\n',
    'api-extractor.json': jsonText({ mainEntryPointFilePath: './dist/index.d.ts', trimUnusedImports: value }),
  })

const withoutConfig = packageOf({
  'package.json': manifest,
  'tsconfig.json': TSCONFIG,
  'src/index.ts': 'export const value: number = 1\n',
  'src/other.ts': 'export const other: number = 2\n',
})

const specFields = (spec: Extractor.ExtractionSpec) => ({
  apiReport: { enabled: spec.apiReport.enabled, variants: spec.apiReport.variants },
  dtsRollup: spec.dtsRollup.enabled,
  entryPoints: spec.source.entryPoints,
})

Feature('An api-extractor.json decodes into the run’s extraction spec from real files')
  .withLayer(layer)
  .live('reads each package fixture through the extraction input service')
  .body(({ scenario }) => {
    scenario(
      'a config extending a base inherits its settings and overrides one of them',
      Gherkin.Do.pipe(
        Given('a config whose base enables the rollup and its child enables the report')('folder', () => withBase),
        When('the extractor input is loaded')('spec', (scope) => loadOf(scope.folder)),
        Then('the report is enabled, the rollup is inherited, and the base report file name is kept')((scope, expect) =>
          expect(specFields(scope.spec)).toEqual({
            apiReport: { enabled: true, variants: [{ kind: 'complete', fileName: 'base-report.api.md' }] },
            dtsRollup: true,
            entryPoints: [{ exportPath: '.', sourceFile: 'dist/index.d.ts' }],
          })
        ),
      ),
    )

    scenario(
      'the <unscopedPackageName> token expands from a scoped package name',
      Gherkin.Do.pipe(
        Given('a package named `@scope/thing` whose report name is not set')('folder', () => scopedName),
        When('the extractor input is loaded')('spec', (scope) => loadOf(scope.folder)),
        Then('the report file is named after the unscoped package name')((scope, expect) =>
          expect(scope.spec.apiReport.variants).toEqual([{ kind: 'complete', fileName: 'thing.api.md' }])
        ),
      ),
    )

    scenario(
      'an unknown top-level key is refused, naming the key',
      Gherkin.Do.pipe(
        Given('a config with the misspelled `bundlePackages`')('folder', () => unknownKey),
        When('the extractor input is loaded')('refusal', (scope) => Effect.flip(loadOf(scope.folder))),
        Then('it is refused and the message names the key')((scope, expect) =>
          expect({ tag: scope.refusal._tag, namesKey: scope.refusal.message.includes('bundlePackages') }).toEqual({ tag: 'ConfigRejected', namesKey: true })
        ),
      ),
    )

    scenario(
      'trimUnusedImports false is accepted and true is refused, naming the setting',
      Gherkin.Do.pipe(
        Given('two configs, one with trimUnusedImports false and one with true')('folders', () =>
          Effect.all({ accepted: withTrimUnusedImports(false), refused: withTrimUnusedImports(true) })),
        When('the extractor input is loaded for each')('outcome', (scope) =>
          Effect.gen(function* () {
            const spec = yield* loadOf(scope.folders.accepted)
            const refusal = yield* Effect.flip(loadOf(scope.folders.refused))
            return { spec, refusal }
          })),
        Then('false loads and true is refused with a message naming the setting and saying this version does not support it')((scope, expect) =>
          expect({
            apiReportEnabled: scope.outcome.spec.apiReport.enabled,
            refusal: {
              tag: scope.outcome.refusal._tag,
              namesSetting: scope.outcome.refusal.message.includes('trimUnusedImports'),
              saysUnsupported: scope.outcome.refusal.message.includes('this version does not support'),
            },
          }).toEqual({
            apiReportEnabled: false,
            refusal: { tag: 'ConfigRejected', namesSetting: true, saysUnsupported: true },
          })),
      ),
    )

    scenario(
      'a cycle in the extends chain is refused, naming both files',
      Gherkin.Do.pipe(
        Given('a config that extends its base, which extends it back')('folder', () => cycled),
        When('the extractor input is loaded')('refusal', (scope) => Effect.flip(loadOf(scope.folder))),
        Then('it is refused and the message names both config files')((scope, expect) =>
          expect({
            tag: scope.refusal._tag,
            namesBase: scope.refusal.message.includes('api-extractor-base.json'),
            namesConfig: scope.refusal.message.includes('api-extractor.json'),
            saysCycle: scope.refusal.message.includes('cycle'),
          }).toEqual({ tag: 'ConfigRejected', namesBase: true, namesConfig: true, saysCycle: true })
        ),
      ),
    )

    scenario(
      'a tsdoc.json defining @category makes that tag known to the run',
      Gherkin.Do.pipe(
        Given('a package whose tsdoc.json defines the `@category` modifier tag')('folder', () => withCustomTag),
        When('the extractor input is loaded')('spec', (scope) => loadOf(scope.folder)),
        Then('the run’s TSDoc configuration holds the tag')((scope, expect) =>
          expect(scope.spec.tsdocConfiguration.tryGetTagDefinition('@category')?.tagName).toEqual('@category')
        ),
      ),
    )

    scenario(
      'compiler.skipLibCheck and testMode reach the extraction spec',
      Gherkin.Do.pipe(
        Given('a config setting compiler.skipLibCheck true and testMode true')('folder', () => withOptions),
        When('the extractor input is loaded')('spec', (scope) => loadOf(scope.folder)),
        Then('the source carries skipLibCheck and the spec carries testMode')((scope, expect) =>
          expect({ skipLibCheck: scope.spec.source.skipLibCheck, testMode: scope.spec.testMode }).toEqual({ skipLibCheck: true, testMode: true })
        ),
      ),
    )

    scenario(
      'a package with no api-extractor.json keeps exports mode, one entry per subpath export',
      Gherkin.Do.pipe(
        Given('a package exporting `.` and `./other` through the source condition, without a config')('folder', () => withoutConfig),
        When('the extractor input is loaded')('spec', (scope) => loadOf(scope.folder)),
        Then('every subpath export is an entry point and no output is enabled')((scope, expect) =>
          expect(specFields(scope.spec)).toEqual({
            apiReport: { enabled: false, variants: [{ kind: 'complete', fileName: 'thing.api.md' }] },
            dtsRollup: false,
            entryPoints: [
              { exportPath: '.', sourceFile: 'src/index.ts' },
              { exportPath: './other', sourceFile: 'src/other.ts' },
            ],
          })
        ),
      ),
    )
  })
