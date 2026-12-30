export type PublishedPackage = {
  readonly name: string
  readonly version: string
  readonly entry: string
}

export type MissingExportExpectation = {
  readonly typeName: string
  readonly declaration: string
}

export const MISSING_EXPORT_PACKAGES: ReadonlyMap<string, MissingExportExpectation> = new Map([
  ['@systemfsoftware/conformance-spec', { typeName: 'FailTag', declaration: 'Fail' }],
  ['@systemfsoftware/effect-atom', { typeName: 'Top$2', declaration: 'all' }],
  ['@systemfsoftware/effect-atom-react', { typeName: 'ScopedAtomSpec', declaration: 'ScopedAtom' }],
  ['@systemfsoftware/effect-gherkin-spec', { typeName: '_and', declaration: 'And' }],
  ['@systemfsoftware/effect-machine', { typeName: 'CallId', declaration: 'Call.[CallId]' }],
  ['@systemfsoftware/effect-sim-kernel', { typeName: 'HookCallbacks', declaration: 'CreateHook' }],
  ['@systemfsoftware/storybook-gherkin', { typeName: 'CaptureTag', declaration: 'Capture' }],
  ['@systemfsoftware/stryker-js', { typeName: 'mod_d_exports$6', declaration: 'AnyWorkerPluginDescriptor' }],
  ['@systemfsoftware/stryker-js-cli-contract', { typeName: 'MutantTestedWireSchema', declaration: 'RunMutantTested' }],
  ['@systemfsoftware/stryker-js-instrumenter', { typeName: 'ScriptHooks', declaration: 'FormatHooks' }],
  ['@systemfsoftware/stryker-js-plugin-interface', { typeName: 'check', declaration: 'CheckerRpcs' }],
  ['@systemfsoftware/stryker-js-plugin-runtime', { typeName: 'workerServerLayerOf', declaration: 'workerServerLayer' }],
  ['@systemfsoftware/stryker-js-typescript-checker', { typeName: 'TypeId', declaration: 'nodes' }],
])

export const MULTI_ENTRY_PACKAGES: ReadonlySet<string> = new Set([
  '@systemfsoftware/effect-machine',
  '@systemfsoftware/stryker-js',
  '@systemfsoftware/stryker-ignorer-kit',
  '@systemfsoftware/stryker-js-typescript-checker',
])

export const NEW_EXTRACTOR_ONLY_PACKAGES: ReadonlySet<string> = new Set([
  '@systemfsoftware/effect-atom',
  '@systemfsoftware/effect-atom-react',
  '@systemfsoftware/storybook-gherkin',
])

export const PUBLISHED_PACKAGES = [
  { name: '@systemfsoftware/alchemy-stack-layer', version: '0.1.8', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/conformance-spec', version: '1.1.13', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/differential-spec', version: '1.1.17', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/effect-atom', version: '8.0.3', entry: 'dist/mod.d.ts' },
  { name: '@systemfsoftware/effect-atom-react', version: '3.0.4', entry: 'dist/mod.d.ts' },
  { name: '@systemfsoftware/effect-gherkin-spec', version: '8.4.8', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/effect-machine', version: '1.0.0-beta.1', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/effect-sim-kernel', version: '2.1.7', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/effect-spec-runtime', version: '1.4.8', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/oxlint-ignorer-config', version: '0.3.0', entry: 'lib/base.d.ts' },
  { name: '@systemfsoftware/oxlint-plugin-cell-architecture', version: '7.1.6', entry: 'dist/oxlint-plugin-cell-architecture.d.ts' },
  { name: '@systemfsoftware/oxlint-plugin-dmmf-workflow', version: '8.1.5', entry: 'dist/oxlint-plugin-dmmf-workflow.d.ts' },
  { name: '@systemfsoftware/oxlint-plugin-effect-platform', version: '3.0.4', entry: 'dist/oxlint-plugin-effect-platform.d.ts' },
  { name: '@systemfsoftware/oxlint-plugin-test-discipline', version: '10.0.2', entry: 'dist/oxlint-plugin-test-discipline.d.ts' },
  { name: '@systemfsoftware/stryker-framework-interface', version: '0.0.6', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-ignorer-angular', version: '0.1.8', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-ignorer-effect-schema-declarations', version: '0.3.5', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-ignorer-in-source-vitest-block', version: '0.1.7', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-ignorer-interface', version: '0.2.1', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-ignorer-kit', version: '0.1.7', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-js', version: '23.4.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-angular', version: '0.0.6', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-js-cli-contract', version: '4.1.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-html-reporter', version: '8.1.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-instrumenter', version: '17.1.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-plugin-interface', version: '21.1.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-plugin-runtime', version: '10.0.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-svelte', version: '0.0.7', entry: 'dist/index.d.ts' },
  { name: '@systemfsoftware/stryker-js-typescript-checker', version: '10.1.0', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/stryker-js-vitest-runner', version: '10.2.2', entry: 'dist/index.d.mts' },
  { name: '@systemfsoftware/storybook-gherkin', version: '7.0.1', entry: 'dist/index.d.ts' },
] as const satisfies ReadonlyArray<PublishedPackage>
