import { Effect, Order } from 'effect'
import { Digest } from 'effect/crypto'
import {
  type DifferenceSide,
  formatOutputDifference,
  formatRemoveKnownDifference,
  type OutputDifference,
} from './differences.js'
import type { OutputName } from './prepared.js'

export type KnownCause =
  | 'augmentation-block-printed'
  | 'better-than-microsoft'
  | 'bundler-suffix-kept'
  | 'chunk-namespace-members'
  | 'default-export-order'
  | 'effect-exemption'
  | 'forgotten-export'
  | 'function-as-variable'
  | 'inline-import-not-listed'
  | 'keyword-member-dropped'
  | 'library-diagnostic'
  | 'local-support-declaration-printed'
  | 'name-clash-not-renamed'
  | 'namespace-member-name-suffixed'
  | 'namespace-member-order'
  | 'namespace-member-synthetic-name'
  | 'namespace-member-untrimmed'
  | 'needless-rename'
  | 'reference-missing'
  | 'reference-unknown'
  | 'release-tag-message'
  | 'self-referencing-namespace-member'
  | 'star-export-lost'
  | 'type-only-export-kept'
  | 'type-only-import-kept'
  | 'unused-import-listed'

export const KNOWN_CAUSES: Record<KnownCause, { readonly sentence: string; readonly example: string }> = {
  'augmentation-block-printed': {
    sentence:
      'Our report and rollups keep declare global and declare module augmentation blocks that Microsoft API Extractor drops.',
    example: 'effect-atom declares a global ErrorConstructor augmentation in ours and omits it in Microsoft.',
  },
  'better-than-microsoft': {
    sentence:
      'Our report and rollups keep type-only star re-exports and inline names re-exported from an internal hashed chunk (./lifecycle-*.mjs), which is better for a reader than Microsoft writing export * or importing the internal chunk, and stays for good.',
    example:
      'export type * from is kept type-only in ours while Microsoft writes export *, and GitDiff is written out as a namespace in ours and imported from ./lifecycle-CDoeuWwm.mjs in Microsoft.',
  },
  'bundler-suffix-kept': {
    sentence:
      'Microsoft drops the bundler $1 suffix when the name is free, while our report and rollup keep it.',
    example: 'Effect$1.Effect in ours versus Effect.Effect in Microsoft.',
  },
  'chunk-namespace-members': {
    sentence:
      'Microsoft imports a namespace from an internal hashed chunk and prints only its re-export line, while our report expands the namespace\'s exported members.',
    example: 'GitDiff prints four members in ours and only export { GitDiff } in Microsoft.',
  },
  'default-export-order': {
    sentence: 'Our report sorts the default export before named exports, while Microsoft sorts by local name.',
    example: 'default after categories in ours versus between ignorePatterns and plugins in Microsoft.',
  },
  'effect-exemption': {
    sentence:
      'Our tool applies the R6 exemption to Effect *_base class factories and TypeId constants, where Microsoft reports or references them.',
    example: 'StepFailure_base or GherkinScopeTypeId is absent from our forgotten-export messages or doc references.',
  },
  'forgotten-export': {
    sentence:
      'Our tool misses some forgotten-export warnings and adds others at different declarations than Microsoft does.',
    example: 'NoInfer$1 is reported at dist/index.d.ts:111:22 in ours and dist/index.d.ts:117:5 in Microsoft.',
  },
  'function-as-variable': {
    sentence:
      'Our doc model emits a function-valued const as :var with a function type, while Microsoft emits a :function item.',
    example: 'fileStage:var in ours versus fileStage:function(1) in Microsoft.',
  },
  'inline-import-not-listed': {
    sentence:
      'Our report omits the import line Microsoft adds for an inline import type, and our doc model keeps the inline syntax in the excerpt.',
    example: 'import("effect/Cause").YieldableError gets an import line in Microsoft and none in ours.',
  },
  'keyword-member-dropped': {
    sentence:
      'Our report emitter drops a member named like a keyword, leaving a broken declaration.',
    example: 'Span reads S.<{ ... }> in ours where Microsoft has S.declare<{ ... }>.',
  },
  'library-diagnostic': {
    sentence:
      'Our TypeScript 7 compiler reports different diagnostics inside dependency declarations than Microsoft TypeScript 6 does.',
    example: 'TS2574 from capnweb/dist/index.d.ts differs, as do TS2307, TS2503 and TS2591 in alchemy.',
  },
  'local-support-declaration-printed': {
    sentence:
      'Our report prints non-exported base classes, helpers and their imports that an exported declaration references, while Microsoft references them without printing the supporting declarations.',
    example: 'CheckerRuntime_base, TypeScriptCompiler_base, layer and make in our report versus absent in Microsoft.',
  },
  'name-clash-not-renamed': {
    sentence:
      'When an imported or bundled name clashes with another name, Microsoft renames it with a numeric suffix while our report, rollup and doc model keep the original.',
    example: 'Node as Node_2 or namespace Plugin_2 in Microsoft versus Node or Plugin in ours.',
  },
  'namespace-member-name-suffixed': {
    sentence:
      'Our report prints the namespace member declarations beside another declaration with the same name, so the namespace list suffixes that member name; Microsoft prints only the list and keeps the short name.',
    example: 'Plugin prints Ignorer_2 as Ignorer in ours and Ignorer in Microsoft.',
  },
  'namespace-member-untrimmed': {
    sentence:
      'Microsoft leaves a release-below member in a source namespace export list in a trimmed rollup, making it public there, while our rollup removes it from the list.',
    example: 'Kernel exports internal AnyFiber, BlockedFailure and CreateHook in Microsoft rollups, while ours removes them from the list.',
  },
  'namespace-member-order': {
    sentence:
      'Microsoft omits the namespace member declarations from its report, so its item order lacks those declarations; our report prints them beside the namespace list in sorted order.',
    example: 'conformance-spec order starts local:Answer, Conformance, local:Event in ours and Conformance, warnings in Microsoft.',
  },
  'namespace-member-synthetic-name': {
    sentence:
      'Microsoft prints a namespace member under its synthetic __member_ name while our report keeps the source name or omits the declaration.',
    example: 'const __member_Service in Microsoft versus const Service in ours, and __member_Location printed only in Microsoft.',
  },
  'needless-rename': {
    sentence:
      'Microsoft renames a declaration with a numeric suffix to avoid a global name even when no printed declaration uses that global, and the renames propagate to interfaces that mention it, while our report keeps the source name.',
    example: 'Function_2, Node_2, PropertyKey_2 and PropertyDefinition_2 in stryker-ignorer-interface, and NoInfer_2 in effect-gherkin-spec.',
  },
  'reference-missing': {
    sentence:
      'Our doc model omits the canonicalReference token Microsoft emits, including local non-exported !~Name references and separate reference tokens.',
    example: 'EmptyScopeMap or _and has no canonicalReference in ours, or keeps it inside the content text.',
  },
  'reference-unknown': {
    sentence:
      'Our doc model writes !unknown or a local :var canonical reference where Microsoft resolves the package-qualified reference.',
    example: '$.excerptTokens[1].canonicalReference is !unknown in ours and effect!Effect:interface in Microsoft.',
  },
  'release-tag-message': {
    sentence:
      'Our tool reports 1 to 8 too many release-tag or undocumented messages in seven packages.',
    example: '_default in oxlint plugins and git_diff_schema_d_exports in stryker-js get extra messages.',
  },
  'self-referencing-namespace-member': {
    sentence:
      'Microsoft prints a namespace member under the namespace\'s own name, so its re-export line refers to itself, while our report writes the member\'s local name with a _2 suffix.',
    example: 'export { Workflow } inside namespace Workflow in Microsoft versus Workflow_2 as Workflow in ours.',
  },
  'star-export-lost': {
    sentence:
      'Our declaration reader does not follow the star and namespace export forms used by stryker-ignorer-interface and stryker-framework-interface, so the exports, references, messages and export * line are missing in ours.',
    example: 'stryker-ignorer-interface loses 263 exports in every output and stryker-framework-interface loses export type * from in its report.',
  },
  'type-only-export-kept': {
    sentence:
      'Our report keeps an export type clause and prints the local declarations for a merged value-and-type symbol, while Microsoft prints the value declaration as exported.',
    example: 'TSCompiler in @systemfsoftware/stryker-js-typescript-checker.',
  },
  'type-only-import-kept': {
    sentence:
      'Our report keeps a type-only import or star export as `import type` or `export type *` when every printed use is a type, while Microsoft prints a plain `import` or `export *`.',
    example: 'import type { YieldableError } from \'effect/Cause\'; in ours versus import { YieldableError } from \'effect/Cause\'; in Microsoft, and export type * from in stryker-framework-interface versus export * from.',
  },
  'unused-import-listed': {
    sentence:
      'Microsoft prints import lines for declarations the report never prints, while our report prints an import only when a printed declaration mentions it.',
    example: 'YieldableError and Schema are imported for an unprinted X_base declaration in Microsoft and absent from ours.',
  },
}

type KnownPieceDifference = {
  readonly package: string
  readonly output: OutputName
  readonly piece: string
  readonly digest: string
  readonly cause: KnownCause
}

type KnownWildcardDifference = {
  readonly package: string
  readonly output: OutputName
  readonly piece: '*'
  readonly digest: string
  readonly cause: KnownCause
}

type KnownDifference = KnownPieceDifference | KnownWildcardDifference

const KNOWN_DIFFERENCES: ReadonlyArray<KnownDifference> = [
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStack:interface", digest: "31cee5380d64", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStackTag#layer:member", digest: "6c2bd8f0626a", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStackTag:interface", digest: "d25d94453b8a", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!Deploy:type", digest: "27568d1880bb", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!DurableStateRequired:class", digest: "c0c7624f2cb7", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!EngineConfig#sidecar:member", digest: "2bd051ef59c4", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!FileStageInput#testFile:member", digest: "f7520d063ea8", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!SetupLayerConfig#deploy:member", digest: "6b197d9e3e3e", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!SetupLayerConfig#setup:member", digest: "adf55f5208a0", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackDeployFailed:class", digest: "02b005588485", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackDestroyFailed:class", digest: "26b3e6bfa8a6", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackProgram:type", digest: "9c65ed971a53", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackSetup:type", digest: "f4054d713772", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StageUnresolved:class", digest: "b3ffef38abf6", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StandaloneConfig#deploy:member", digest: "827107d9e40f", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!alchemyStack:var", digest: "e4a30c379f13", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!fileStage:function(1)", digest: "ff02fd88ee22", cause: "function-as-variable" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!fileStage:var", digest: "9f570e5a534d", cause: "function-as-variable" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2307 <no declaration>", digest: "951874a30407", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2307 alchemy/lib/Interaction.d.ts:26:32", digest: "6f7d62565342", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 alchemy/lib/Interaction.d.ts:267:22", digest: "d79012f08189", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 alchemy/lib/Interaction.d.ts:268:23", digest: "b9df3d4c1d8f", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 alchemy/lib/Interaction.d.ts:269:23", digest: "d9cf44c0979b", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 <no declaration>", digest: "83c87c6da9e2", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 capnweb/dist/index.d.ts:63:333", digest: "505abc259b5b", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 capnweb/dist/index.d.ts:63:469", digest: "7e4868093a79", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2591 alchemy/lib/Local/RpcServerSession.d.ts:23:34", digest: "e47e6325a3b5", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2591 capnweb/dist/index.d.ts:1:90", digest: "43e55f13ddc4", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:16:1", digest: "ae2fe6292897", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:26:1", digest: "2f210a4538ed", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:36:1", digest: "c661de5bb9ce", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:44:1", digest: "6b4a5bf6cfbc", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import * as Schema from 'effect/Schema';", digest: "beb8b5050351", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!DisparityFailure:class", digest: "731ec56d08d2", cause: "effect-exemption" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!differentialReport:var", digest: "b9a3e78d722c", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!formatDisparity:function(1)", digest: "207937998270", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!formatDisparity:var", digest: "5663d1406187", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!metamorphicReport:var", digest: "8282ca9d53b7", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderExit:function(1)", digest: "c276908b59e1", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderExit:var", digest: "40386e62aa54", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderUnknown:function(1)", digest: "5d6b853bf80f", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderUnknown:var", digest: "fbade775d453", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!reportCheck:var", digest: "3ac5b02c924c", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!runDifferentialWithShrink:var", digest: "74a0a5f35b63", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!runMetamorphicWithShrink:var", digest: "2d5a47173e23", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:9:1", digest: "c665c61660de", cause: "effect-exemption" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { Schema } from 'effect';", digest: "59913032c197", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "alpha", piece: "pairwiseFor", digest: "5b784da18e33", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "beta", piece: "pairwiseFor", digest: "5b784da18e33", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!And:var", digest: "3da03b3088e4", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!AssertedPipeline:type", digest: "e1b83c76369e", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!But:var", digest: "4071ebc4b275", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!EffectVitestBindings:type", digest: "5dc41d104883", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBody:type", digest: "9e63ac2443d9", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilder:type", digest: "3046b0fc84f9", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderBoth:type", digest: "dfeabfec0197", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderWithLayer:type", digest: "1314a12a8b4e", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderWithScenarioLayer:type", digest: "7a61121c066a", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureFn:type", digest: "1d6ec73d8bca", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureSuiteOptions:type", digest: "ebbae39f893c", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Gherkin:var", digest: "cf261efbdb63", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!GherkinEffect:type", digest: "f0c8a7fc5252", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!GherkinScope:type", digest: "7f1c9e3240f3", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Given:var", digest: "4e83eb3e5289", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!LiveDeclaration:type", digest: "0bb2fb3f8221", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!OutlineFn:type", digest: "62dc51f7f627", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PairwiseMatrix#a:member", digest: "60c94a62336b", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PairwiseMatrix#b:member", digest: "d22d57fd7169", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PollOptions#interval:member", digest: "b32a78b110f0", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PollOptions#timeout:member", digest: "9b528eb97215", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioBody:type", digest: "24d9f77e1d2f", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioFn:type", digest: "d3d2a32d256c", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioOptions:type", digest: "5f6da17c2146", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioRun:type", digest: "4341db9a7b1e", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeIdentifiers:type", digest: "466441b86147", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeMap:type", digest: "66dfb5e8e1d0", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeServices:type", digest: "61a546964e9c", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepCheck:type", digest: "40fc7809e777", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepExpect:var", digest: "0d455cfc4ac5", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepFailure:class", digest: "1c2685f6f977", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Then:var", digest: "3402ee41f634", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!VitestTaskContext:type", digest: "a52f976e4c8b", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!VitestTaskRef:var", digest: "298dfabf7286", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!When:var", digest: "e01f3b361d6a", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!expandOutline:var", digest: "5464ca5513a3", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!makeFeature:function(1)", digest: "372940edf46a", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!makeFeature:var", digest: "d5e5d66db1b6", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pairwiseFor:var", digest: "5a0410df02fd", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pollSchedule:function(1)", digest: "c3c86ff51cb6", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pollSchedule:var", digest: "4968c9544a43", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!renderTitle:var", digest: "111a9863e607", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!resolveScenarioArgs:var", digest: "c41fe3399b56", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!stringifyForTitle:function(1)", digest: "ebc0b76a6396", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!stringifyForTitle:var", digest: "1c8e75ed6524", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!tokenizeTemplate:function(1)", digest: "e8e397e1b131", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!tokenizeTemplate:var", digest: "6ac2179a74d1", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "4dfa543e69d0", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "648c9a254167", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "687423d97e03", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "7b69a508e7ca", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "8d2872003715", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "d2e8855ecab8", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:114:3", digest: "1b8c8996083e", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:115:3", digest: "919eec860fcc", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:117:5", digest: "c2de808ee800", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:125:3", digest: "25b29f8db3f8", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:129:22", digest: "553c26992dac", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:130:22", digest: "e54410dcab73", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:139:22", digest: "81a78c2a3337", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:159:22", digest: "3b435155ae1e", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:160:3", digest: "19e8aa14c670", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:168:1", digest: "f5a5d91513d5", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:173:3", digest: "a5691df0c236", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:185:1", digest: "c51ec8e6e038", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:21:1", digest: "0cacf73960a0", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:229:1", digest: "92d2984a070e", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:231:3", digest: "798aaff12346", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:236:22", digest: "4ad753a9e109", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:249:1", digest: "24a2f761a8c5", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:255:1", digest: "d87abecf1531", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:262:1", digest: "dd470c00352c", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:332:22", digest: "4bb618c3e028", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:336:22", digest: "e0395bbc67cf", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:337:3", digest: "4a69c786860d", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:81:1", digest: "5b2e41973abf", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "public", piece: "pairwiseFor", digest: "5b784da18e33", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "AssertedPipeline", digest: "c66a970f7348", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBody", digest: "c38bc4349690", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilder", digest: "a7d592398953", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderBoth", digest: "06b616091da2", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithLayer", digest: "d0280bd49f75", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithScenarioLayer", digest: "01f763a4038d", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "Gherkin", digest: "add67c1eaf5a", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "GherkinEffect", digest: "7ac2cfebda79", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "LiveDeclaration", digest: "245ae6fecb59", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "PairwiseMatrix", digest: "cb9269f6b68b", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioBody", digest: "d648f09a3f38", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioOptions", digest: "55b9a6d5a3f1", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioRun", digest: "501c41cc4afd", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "StepCheck", digest: "ba90d0abee9d", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "When", digest: "83836f1a1544", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect from 'effect/Effect';", digest: "03a60f29f2f6", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect_2 from 'effect/Effect';", digest: "ef730ef3342f", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer from 'effect/Layer';", digest: "bfb885411120", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer_2 from 'effect/Layer';", digest: "3a3a6cf59066", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect as Effect$1 } from 'effect';", digest: "b5c71d88acd6", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect } from 'effect';", digest: "1f93ba9ac51b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer as Layer$1 } from 'effect';", digest: "1ec2082cfdba", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer } from 'effect';", digest: "d1cf2280e338", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Schema } from 'effect';", digest: "59913032c197", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "pairwiseFor", digest: "8568abcf25de", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "resolveScenarioArgs", digest: "a63adf93527b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "untrimmed", piece: "pairwiseFor", digest: "5b784da18e33", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!TestFile:var", digest: "f271d62ddb1c", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!sharedLayer:function(1)", digest: "d09d2433675d", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!sharedLayer:var", digest: "b96eed5e307b", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "TestFile", digest: "fdb9380e277b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import * as Option from 'effect/Option';", digest: "b4f7c95072dd", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import * as Option_2 from 'effect/Option';", digest: "8f8e9d614dd0", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!categories:var", digest: "f684a7005e9d", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!ignorerConfig:var", digest: "4840831c9046", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!plugins:var", digest: "cfecf12e7146", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!rules:var", digest: "5f5194e17864", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "report", piece: "order", digest: "7823dc95646f", cause: "default-export-order" },
  { package: "@systemfsoftware/oxlint-plugin-cell-architecture", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-cell-architecture!_default:var", digest: "ec5346ef717e", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-cell-architecture", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-cell-architecture.d.ts:3:15", digest: "800851ff3a73", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-dmmf-workflow", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-dmmf-workflow!_default:var", digest: "283b61664169", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-dmmf-workflow", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-dmmf-workflow.d.ts:4:15", digest: "777c1b30088d", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-effect-platform!_default:var", digest: "68be8003f14e", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-effect-platform!noNodeBuiltinImports:var", digest: "8204b42ad110", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-effect-platform.d.ts:5:15", digest: "b21326da3b44", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-test-discipline", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-test-discipline!_default:var", digest: "a01eb60a7f5d", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-test-discipline", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-test-discipline.d.ts:3:15", digest: "1dc7499af9d8", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "alpha", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "beta", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#instrumentationHeader:member", digest: "a9163ed6f535", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#parseScript:member", digest: "a4ca2be7776b", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#printScript:member", digest: "fc8399081b76", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!ScriptRegion#scriptAst:member", digest: "ff7d9077ab25", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "public", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "block 14", digest: "ade6580a3305", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "order", digest: "833705ead872", cause: "default-export-order" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "untrimmed", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!shouldIgnore:function(1)", digest: "585112e8c141", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!shouldIgnore:var", digest: "de312094f165", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!strykerIgnorers:var", digest: "e2d3fa021fec", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "import { Node as Node_2 } from '@systemfsoftware/stryker-ignorer-interface';", digest: "f8db5eff84e6", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "import { Node } from '@systemfsoftware/stryker-ignorer-interface';", digest: "bf0be8d4d743", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "shouldIgnore", digest: "9a21e3bc1cd0", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-effect-schema-declarations", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-effect-schema-declarations!strykerIgnorers:var", digest: "8b339268f33f", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-in-source-vitest-block", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-in-source-vitest-block!strykerIgnorers:var", digest: "6b3345abf1d8", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "*", digest: "c280c5f9c63d", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Ignorer", digest: "a208befd4378", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Walker", digest: "a863b486fbd5", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "*", digest: "c280c5f9c63d", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Ignorer", digest: "a208befd4378", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Walker", digest: "a863b486fbd5", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "*", digest: "d600463a1b5b", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Function:type", digest: "8315d26f05bf", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Function_2:type", digest: "e9b4e13a67d3", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Ignorer#shouldIgnore:member(1)", digest: "795a58aa5391", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Node:type", digest: "399b398e9a54", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Node_2:type", digest: "b259eba36b0b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!PropertyDefinition:type", digest: "176fd79878ef", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!PropertyDefinition_2:type", digest: "af83eb4ac98c", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!WalkVisitors#enter:member(1)", digest: "7c0590bba98d", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!WalkVisitors#leave:member(1)", digest: "000fd2a51a7f", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Walker:type", digest: "44a017301b5c", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "messages", piece: "*", digest: "6f29b0513804", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "*", digest: "c280c5f9c63d", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Ignorer", digest: "a208befd4378", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Walker", digest: "a863b486fbd5", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "*", digest: "1ef6b4bcbcfd", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Function", digest: "6296a1e4701a", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Ignorer", digest: "1340e37888e9", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Node", digest: "0a2c16501bbf", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "PropertyDefinition", digest: "dfdd356c8925", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "WalkVisitors", digest: "9d26c553f460", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Walker", digest: "ef3ae8090ac0", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "*", digest: "c280c5f9c63d", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Ignorer", digest: "a208befd4378", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Walker", digest: "a863b486fbd5", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#ancestorIf:member(1)", digest: "f900dfd2ec11", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#ancestors:member", digest: "24bb6b50224e", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#parentIf:member(1)", digest: "9c47270cf444", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerVisitor:type", digest: "21dc405975c8", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerVisitors:type", digest: "27736a070547", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!defineIgnorer:function(1)", digest: "35785fb9877c", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerContext", digest: "b7e4b6764c7e", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerVisitor", digest: "1a345588a280", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerVisitors", digest: "acfcf880f67c", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "import { Node as Node_2 } from '@systemfsoftware/stryker-ignorer-interface';", digest: "f8db5eff84e6", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "import { Node } from '@systemfsoftware/stryker-ignorer-interface';", digest: "bf0be8d4d743", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Plugin:namespace", digest: "1113441928ff", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Plugin_2:namespace", digest: "e7634fe4ae62", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Worker:namespace", digest: "bd5e93fae851", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Worker_2:namespace", digest: "ec8de228bd58", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Plugin", digest: "cda8ae46f498", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Worker", digest: "e59317f310f2", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-angular", output: "doc-model", piece: "@systemfsoftware/stryker-js-angular!strykerFrameworks:var", digest: "51b6300678a8", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!Shard:var", digest: "f31dd6c61290", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlan:type", digest: "c8aa168169f8", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlan:var", digest: "e83cd8c18e37", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanDiffScoped:var", digest: "426217d4fbe1", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanFullScope:var", digest: "e849fcfd6a89", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanScope:type", digest: "b00f7c5f6eb0", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanScope:var", digest: "517d56d31e23", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanUnscoped:var", digest: "a1b0b4ddf2b2", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanVersion:var", digest: "b4d67e9a22aa", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardProject:var", digest: "4015f8c412c0", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2238:22", digest: "0f5d77ee691a", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2250:1", digest: "ffb9fd83c2df", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2264:22", digest: "d65e035ed49c", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2295:1", digest: "e8d4234dc8c8", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!LineStarts:type", digest: "8256abc9801b", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Offset:type", digest: "d7bcc50ca2a4", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Offset:var", digest: "215163446e94", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!ScriptOrigin:type", digest: "557c1c5ffb1b", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!ScriptOrigin:var", digest: "8860bbe95a08", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Span:type", digest: "9ec24cec5d34", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Span:var", digest: "ef455d55fb57", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!lineStartsOf:function(1)", digest: "c47847f06d13", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!lineStartsOf:var", digest: "ad82437d57df", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!locationOf:var", digest: "d50c4198abaa", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!offsetAt:var", digest: "eedf15412442", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!positionAt:var", digest: "821bc782d068", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1368:22", digest: "54e4a07ded62", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1369:1", digest: "6be2e16bbabc", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1370:22", digest: "c432f42f0ca8", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1377:1", digest: "a9f8e8bd584e", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1378:22", digest: "d83a4c6ea18b", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1382:1", digest: "be5b1bde8e8c", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Span", digest: "8b03c01d5159", cause: "keyword-member-dropped" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import * as Option from 'effect/Option';", digest: "b4f7c95072dd", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import * as Option_2 from 'effect/Option';", digest: "8f8e9d614dd0", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "offsetAt", digest: "6e050b4f66e0", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Plugin:namespace", digest: "bb6116163d52", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Plugin_2:namespace", digest: "d59284f299b1", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Report:namespace", digest: "b26c7137118f", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Report_2:namespace", digest: "a9a87d4c6c7f", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Plugin", digest: "006cdc0ecac1", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Report", digest: "63e681a8a333", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-runtime!Worker:namespace", digest: "8ab41c02054d", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-runtime!Worker_2:namespace", digest: "73564afa66b8", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "report", piece: "Worker", digest: "f33e21408d8b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-svelte", output: "doc-model", piece: "@systemfsoftware/stryker-js-svelte!strykerFrameworks:var", digest: "7efe9966be02", cause: "reference-unknown" },
]

const DIGEST_LENGTH = 12
const textEncoder = new TextEncoder()

const stableFieldOf = (name: string, value: string): string => `${name} ${value.length}:${value}\n`

const stableDifferenceText = (difference: DifferenceSide): string =>
  `${stableFieldOf('piece', difference.piece)}${stableFieldOf('ours', difference.ours)}${stableFieldOf('microsoft', difference.microsoft)}`

const stableRemainingText = (differences: ReadonlyArray<DifferenceSide>): string =>
  differences
    .map(stableDifferenceText)
    .sort((left, right) => Order.String(left, right))
    .map((text) => `${text.length}:${text}\n`)
    .join('')

const digestOfText = (text: string): Effect.Effect<string, never, Digest.Digest> =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest
    const hex = yield* digest.digestHex(Digest.sha256, textEncoder.encode(text))
    return hex.slice(0, DIGEST_LENGTH)
  })

const quotedTextOf = (value: string): string =>
  `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`

const formatReplacementEntry = (entry: {
  readonly package: string
  readonly output: OutputName
  readonly piece: string
  readonly digest: string
  readonly cause: KnownCause | undefined
}): string =>
  `entry: { package: ${quotedTextOf(entry.package)}, output: ${quotedTextOf(entry.output)}, piece: ${quotedTextOf(entry.piece)}, digest: ${quotedTextOf(entry.digest)}, cause: ${quotedTextOf(entry.cause ?? '<cause>')} },`

const formatDifferenceLine = (request: {
  readonly packageName: string
  readonly output: OutputName
}, difference: DifferenceSide): string =>
  formatOutputDifference({
    package: request.packageName,
    output: request.output,
    piece: difference.piece,
    ours: difference.ours,
    microsoft: difference.microsoft,
  } satisfies OutputDifference)

const replacementLineFor = (request: {
  readonly packageName: string
  readonly output: OutputName
}, difference: DifferenceSide, digest: string, cause: KnownCause | undefined): string =>
  formatReplacementEntry({
    package: request.packageName,
    output: request.output,
    piece: difference.piece,
    digest,
    cause,
  })

const isWildcardDifference = (entry: KnownDifference): entry is KnownWildcardDifference => entry.piece === '*'

const knownFor = (
  known: ReadonlyArray<KnownDifference>,
  packageName: string,
  output: OutputName,
): ReadonlyArray<KnownDifference> =>
  known.filter((entry) => entry.package === packageName && entry.output === output)

const mismatchesForPieces = (
  request: { readonly packageName: string; readonly output: OutputName },
  differences: ReadonlyArray<DifferenceSide>,
  pieceEntries: ReadonlyArray<KnownPieceDifference>,
): Effect.Effect<{ readonly lines: Array<string>; readonly remaining: Array<DifferenceSide> }, never, Digest.Digest> =>
  Effect.gen(function* () {
    const lines: Array<string> = []
    const remaining: Array<DifferenceSide> = []
    const unusedEntries = [...pieceEntries]
    for (const difference of differences) {
      const digest = yield* digestOfText(stableDifferenceText(difference))
      const matchIndex = unusedEntries.findIndex(
        (candidate) => candidate.piece === difference.piece && candidate.digest === digest,
      )
      if (matchIndex >= 0) {
        unusedEntries.splice(matchIndex, 1)
        continue
      }
      const known = pieceEntries.find((candidate) => candidate.piece === difference.piece)
      if (known === undefined) {
        remaining.push(difference)
        continue
      }
      lines.push(
        formatDifferenceLine(request, difference),
        replacementLineFor(request, difference, digest, known.cause),
      )
    }
    for (const entry of unusedEntries) lines.push(formatRemoveKnownDifference(entry))
    return { lines, remaining }
  })

const mismatchesForRemaining = (
  request: { readonly packageName: string; readonly output: OutputName },
  remaining: ReadonlyArray<DifferenceSide>,
  wildcard: KnownWildcardDifference | undefined,
): Effect.Effect<ReadonlyArray<string>, never, Digest.Digest> =>
  Effect.gen(function* () {
    if (wildcard === undefined) {
      const lines: Array<string> = []
      for (const difference of remaining) {
        const digest = yield* digestOfText(stableDifferenceText(difference))
        lines.push(formatDifferenceLine(request, difference), replacementLineFor(request, difference, digest, undefined))
      }
      return lines
    }
    if (remaining.length === 0) return [formatRemoveKnownDifference(wildcard)]
    const digest = yield* digestOfText(stableRemainingText(remaining))
    if (digest === wildcard.digest) return []
    const differences = remaining.map((difference) => formatDifferenceLine(request, difference))
    return [
      ...differences,
      formatReplacementEntry({
        package: request.packageName,
        output: request.output,
        piece: wildcard.piece,
        digest,
        cause: wildcard.cause,
      }),
    ]
  })

const comparisonMismatchesAgainst = (
  request: {
    readonly packageName: string
    readonly output: OutputName
    readonly differences: ReadonlyArray<DifferenceSide>
  },
  knownDifferences: ReadonlyArray<KnownDifference>,
): Effect.Effect<ReadonlyArray<string>, never, Digest.Digest> =>
  Effect.gen(function* () {
    const known = knownFor(knownDifferences, request.packageName, request.output)
    const pieceEntries = known.filter((entry): entry is KnownPieceDifference => !isWildcardDifference(entry))
    const wildcard = known.find(isWildcardDifference)
    const pieceResult = yield* mismatchesForPieces(request, request.differences, pieceEntries)
    const remainingLines = yield* mismatchesForRemaining(request, pieceResult.remaining, wildcard)
    return [...pieceResult.lines, ...remainingLines]
  })

const NEXT_KNOWN_DIFFERENCES: ReadonlyArray<KnownDifference> = [
  { package: "@systemfsoftware/stryker-framework-interface", output: "untrimmed", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "alpha", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "beta", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "public", piece: "* from @systemfsoftware/stryker-ignorer-interface", digest: "2451026b5ed4", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "WalkVisitors", digest: "db87d505dcb7", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Walker", digest: "a863b486fbd5", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Walker", digest: "a863b486fbd5", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Walker", digest: "a863b486fbd5", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Walker", digest: "a863b486fbd5", cause: "needless-rename" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import * as Schema from 'effect/Schema';", digest: "beb8b5050351", cause: "unused-import-listed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { Schema } from 'effect';", digest: "59913032c197", cause: "unused-import-listed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "Atom", digest: "a658de85cc0c", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Schema } from 'effect';", digest: "59913032c197", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "pairwiseFor", digest: "8568abcf25de", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Machine", digest: "e9214b56a45e", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Workflow", digest: "6db3cbe06923", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "SpanRecorder", digest: "4b926d290730", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "block 14", digest: "1fd0eddc62e0", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "AccessorProperty$1", digest: "49e30bb6e931", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "AssignmentTargetPropertyProperty", digest: "4ba3af4a2557", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "BindingProperty$1", digest: "a1a51d270140", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Function", digest: "6296a1e4701a", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Ignorer", digest: "1340e37888e9", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "MethodDefinition$1", digest: "43b5daf72804", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Node", digest: "0a2c16501bbf", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "ObjectMethodProperty", digest: "6cf8b102e0f1", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "ObjectProperty$1", digest: "62b398e9e625", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "PropertyDefinition", digest: "dfdd356c8925", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "PropertyDefinition$1", digest: "cb0511e43519", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "PropertyKey", digest: "ce9e3cce10fb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "TSMethodSignature$1", digest: "55c9d8745994", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "TSPropertySignature$1", digest: "1dc963a55723", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "WalkVisitors", digest: "9d26c553f460", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Walker", digest: "ef3ae8090ac0", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "GitDiff", digest: "7fa04342e169", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "SourceParser", digest: "5feca6bfd352", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "report", piece: "OutputMode", digest: "3d8a756756c6", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "report", piece: "RunEvent", digest: "a3df770acc86", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "report", piece: "StockCatalog", digest: "bacfd7b53993", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "ErrorText", digest: "e59d808292e5", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Mutator", digest: "20c0b0d81e37", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Checker", digest: "6c33f66bb642", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Evaluator", digest: "6a1e6c37093b", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Mutant", digest: "952482cc2c20", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "TestRunner", digest: "acf5bd9b0e03", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "TypeQuery", digest: "ae7e333b6cbf", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/conformance-spec", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/effect-atom-react", output: "report", piece: "import type { FunctionComponentElement } from 'react';", digest: "27bd5fda815b", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/effect-atom-react", output: "report", piece: "import type { ProviderProps } from 'react';", digest: "ce5a5db8b8f3", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "order", digest: "3a90dc59de79", cause: "namespace-member-order" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "order", digest: "8c6fbbea42a4", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { Brand } from 'effect/Brand';", digest: "08868403dcd5", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { FileSystem } from 'effect/FileSystem';", digest: "81c934e51711", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { JsonSchema } from 'effect/JsonSchema';", digest: "4710b3e4ced9", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { McpServerClient } from 'effect/ai/McpSchema';", digest: "6e256a8b9a13", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { Path } from 'effect/Path';", digest: "4491cecb6b54", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { Scope } from 'effect/Scope';", digest: "d2f2a76c6590", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { Unify } from 'effect/Unify';", digest: "cd88ae405968", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { Union } from 'effect/Schema';", digest: "fa3306bd43d1", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "report", piece: "import type { Brand } from 'effect/Brand';", digest: "08868403dcd5", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "report", piece: "import type { Unify } from 'effect/Unify';", digest: "cd88ae405968", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js-html-reporter", output: "report", piece: "order", digest: "e53170c476ef", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "type-only-import-kept" },
  { package: "@systemfsoftware/effect-atom", output: "untrimmed", piece: "RegistryImpl", digest: "b944c5e6bf86", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-atom", output: "alpha", piece: "RegistryImpl", digest: "b944c5e6bf86", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-atom", output: "beta", piece: "RegistryImpl", digest: "b944c5e6bf86", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-atom", output: "public", piece: "RegistryImpl", digest: "b944c5e6bf86", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "untrimmed", piece: "pairwiseFor", digest: "5b784da18e33", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "alpha", piece: "pairwiseFor", digest: "5b784da18e33", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "beta", piece: "pairwiseFor", digest: "5b784da18e33", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "public", piece: "pairwiseFor", digest: "5b784da18e33", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "AccessorProperty$1", digest: "a51486da0c24", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "AssignmentTargetPropertyProperty", digest: "76aa87e035cb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "BindingProperty$1", digest: "e630ae382de2", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "Ignorer", digest: "a208befd4378", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "MethodDefinition$1", digest: "cae1493d9e50", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "Mutable", digest: "c972630c12e0", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "Mutable", digest: "c972630c12e0", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "Mutable", digest: "c972630c12e0", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "Mutable", digest: "c972630c12e0", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "Mutant$1", digest: "91371e41c377", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "Mutant$1", digest: "91371e41c377", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "Mutant$1", digest: "91371e41c377", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "Mutant$1", digest: "91371e41c377", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "ObjectMethodProperty", digest: "a9d112c7542c", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "ObjectProperty$1", digest: "601387f8c1dd", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "PropertyDefinition$1", digest: "7370fea93f4d", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "TSMethodSignature$1", digest: "41b86c16916f", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "untrimmed", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "alpha", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "beta", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "public", piece: "TSPropertySignature$1", digest: "16bfbeab1524", cause: "needless-rename" },
  { package: "@systemfsoftware/conformance-spec", output: "report", piece: "order", digest: "c87f388008e3", cause: "namespace-member-order" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "local:ErrorConstructor", digest: "d7381a838f8d", cause: "augmentation-block-printed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "order", digest: "86b696d9bb6e", cause: "namespace-member-order" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "import * as Pipeable_2 from 'effect/Pipeable';", digest: "bbbb84f62ebc", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "import { Context as Context_2 } from 'effect';", digest: "64218622702a", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "import { Equal as Equal_2 } from 'effect/Equal';", digest: "b2b326f63fcb", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "import { Pipeable } from 'effect/Pipeable';", digest: "d9664b44b40d", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "import { Schema } from 'effect';", digest: "59913032c197", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "NodeImpl", digest: "633d84515827", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "NodePhase", digest: "83f99d07b5b1", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "RegistryImpl", digest: "708059cdac23", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "WriteContextImpl", digest: "e2396b916aa3", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-atom-react", output: "report", piece: "order", digest: "f9f25e740987", cause: "namespace-member-order" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "NoInfer", digest: "1e7e9d1fba2a", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "order", digest: "6ad21e658445", cause: "namespace-member-order" },
  { package: "@systemfsoftware/effect-sim-kernel", output: "report", piece: "order", digest: "ba1607d925a4", cause: "namespace-member-order" },
  { package: "@systemfsoftware/effect-sim-kernel", output: "alpha", piece: "Kernel", digest: "1ed671797c00", cause: "namespace-member-untrimmed" },
  { package: "@systemfsoftware/effect-sim-kernel", output: "beta", piece: "Kernel", digest: "1ed671797c00", cause: "namespace-member-untrimmed" },
  { package: "@systemfsoftware/effect-sim-kernel", output: "public", piece: "Kernel", digest: "1ed671797c00", cause: "namespace-member-untrimmed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Plugin", digest: "37470b33e61b", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "order", digest: "71909916e87e", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import * as Effect from 'effect/Effect';", digest: "a0c03fb84739", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { Brand } from 'effect/Brand';", digest: "52bef60ef2db", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { Unify } from 'effect/Unify';", digest: "a663d41474db", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "AstTransformer", digest: "0b9b42426ae7", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "CheckerService", digest: "3d938ecefb70", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "EmptyDirectoryShape", digest: "078fba00c2bc", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "FramedDrain", digest: "da592359c1a3", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "MutationReportingService", digest: "329f0074e0fc", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ParserContext", digest: "c6c1ee27beac", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "PhaseClockShape", digest: "c7d6631b9410", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ProjectFilesShape", digest: "97a7d565b4b0", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ReporterFactory", digest: "3d655858c0a9", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ReporterOutputShape", digest: "246b60b9e65a", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "RunEventDrainShape", digest: "b391020138a1", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ScriptHooks", digest: "56ab6a9e578a", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "TestRunnerService", digest: "d66d5bd69ba6", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "WorkerReports", digest: "8bf43887fcaa", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "WorkerReportsShape", digest: "b94794049efe", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "disableTypeChecks", digest: "db5ccf6cddff", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "instrument", digest: "be051433ba58", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports", digest: "b17c9934ecaa", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports$1$1", digest: "475d3aa45d45", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports$2", digest: "4edbb81f53f3", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports$2_2", digest: "191f880f5950", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports$4", digest: "f0ac0e3d343e", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports$5", digest: "aba3908d2830", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "mod_d_exports$6", digest: "d07f587a6dd0", cause: "namespace-member-name-suffixed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "local:Location", digest: "b229069a3a21", cause: "namespace-member-synthetic-name" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "report", piece: "order", digest: "bd0e0a770506", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "order", digest: "69217d58c471", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "AccessorProperty$1", digest: "49e30bb6e931", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "AssignmentTargetPropertyProperty", digest: "4ba3af4a2557", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "BindingProperty$1", digest: "a1a51d270140", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Ignorer", digest: "1340e37888e9", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "MethodDefinition$1", digest: "43b5daf72804", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Mutable", digest: "9283c56e9a69", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Mutant$1", digest: "a603ac462b12", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Node", digest: "0a2c16501bbf", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "ObjectMethodProperty", digest: "6cf8b102e0f1", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "ObjectProperty$1", digest: "62b398e9e625", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "PropertyDefinition$1", digest: "cb0511e43519", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "PropertyKey", digest: "ce9e3cce10fb", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "TSMethodSignature$1", digest: "55c9d8745994", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "TSPropertySignature$1", digest: "1dc963a55723", cause: "needless-rename" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "order", digest: "44b1ae32e16d", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "import * as Option_2 from 'effect/Option';", digest: "8f8e9d614dd0", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "report", piece: "order", digest: "22e024f1a12c", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "import * as Layer from 'effect/Layer';", digest: "bfb885411120", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "TSCompiler", digest: "425e24082ed1", cause: "type-only-export-kept" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "local:CheckerRuntime_base", digest: "e903ce3db265", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "local:TSCompiler", digest: "8d4979fa6ee6", cause: "type-only-export-kept" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "local:TypeScriptCompiler_base", digest: "0ea8a819a205", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "local:layer", digest: "6bfcc144bc90", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "local:make", digest: "d65b154fb975", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js-typescript-checker", output: "report", piece: "order", digest: "0b605d3aaf53", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "local:Ignorer_2", digest: "02b0925c2270", cause: "namespace-member-synthetic-name" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect from 'effect/Effect';", digest: "03a60f29f2f6", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect_2 from 'effect/Effect';", digest: "ef730ef3342f", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer from 'effect/Layer';", digest: "bfb885411120", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer_2 from 'effect/Layer';", digest: "3a3a6cf59066", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect as Effect$1 } from 'effect';", digest: "b5c71d88acd6", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect } from 'effect';", digest: "1f93ba9ac51b", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer as Layer$1 } from 'effect';", digest: "1ec2082cfdba", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer } from 'effect';", digest: "d1cf2280e338", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "AssertedPipeline", digest: "c66a970f7348", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "BackgroundEffect", digest: "b2a4f194b0c0", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBody", digest: "c38bc4349690", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilder", digest: "a7d592398953", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderBoth", digest: "06b616091da2", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithLayer", digest: "d0280bd49f75", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithScenarioLayer", digest: "01f763a4038d", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "Gherkin", digest: "add67c1eaf5a", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "GherkinEffect", digest: "7ac2cfebda79", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "LiveDeclaration", digest: "245ae6fecb59", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "OutlineCallable", digest: "2b8a5ce04962", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "OutlineOptions", digest: "3d012a07aa0b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "PairwiseMatrix", digest: "cb9269f6b68b", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioBody", digest: "d648f09a3f38", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioCallable", digest: "831832205103", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioOptions", digest: "55b9a6d5a3f1", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioRun", digest: "501c41cc4afd", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScopeIdentifiers$1", digest: "62a53d7f50f7", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScopeMap$1", digest: "f48a7806d016", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScopeServices$1", digest: "95281b57fad9", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "StepCheck", digest: "ba90d0abee9d", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "When", digest: "83836f1a1544", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "_given", digest: "ac4b8ae16ccc", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "resolveScenarioArgs", digest: "a63adf93527b", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "import { Effect } from 'effect';", digest: "1f93ba9ac51b", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "import { Schema } from 'effect';", digest: "59913032c197", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "AnyWorkflow", digest: "cec9f5587f36", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "CallPartsGuard", digest: "0fd32a0178b0", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Method", digest: "f15f01455d85", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Run", digest: "a3557ff85128", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "TaggedSchema", digest: "934a76d38828", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Wait", digest: "aa8e880c61b0", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Work", digest: "6994680b31a7", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "WorkflowTypes", digest: "92f65dd0a840", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "untrimmed", piece: "BadAttributeKeys", digest: "efaed66c9729", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "alpha", piece: "BadAttributeKeys", digest: "efaed66c9729", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "beta", piece: "BadAttributeKeys", digest: "efaed66c9729", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "public", piece: "BadAttributeKeys", digest: "efaed66c9729", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "untrimmed", piece: "BadLabelledFields", digest: "a096d43fc8ea", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "alpha", piece: "BadLabelledFields", digest: "a096d43fc8ea", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "beta", piece: "BadLabelledFields", digest: "a096d43fc8ea", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "public", piece: "BadLabelledFields", digest: "a096d43fc8ea", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "untrimmed", piece: "BadOutcomeFields", digest: "6b823899e2d4", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "alpha", piece: "BadOutcomeFields", digest: "6b823899e2d4", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "beta", piece: "BadOutcomeFields", digest: "6b823899e2d4", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "public", piece: "BadOutcomeFields", digest: "6b823899e2d4", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "untrimmed", piece: "OutcomeFieldsGuard", digest: "baee57392734", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "alpha", piece: "OutcomeFieldsGuard", digest: "baee57392734", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "beta", piece: "OutcomeFieldsGuard", digest: "baee57392734", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "public", piece: "OutcomeFieldsGuard", digest: "baee57392734", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "untrimmed", piece: "OutcomeVariants", digest: "a2e62528a7a8", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "alpha", piece: "OutcomeVariants", digest: "a2e62528a7a8", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "beta", piece: "OutcomeVariants", digest: "a2e62528a7a8", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "public", piece: "OutcomeVariants", digest: "a2e62528a7a8", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "untrimmed", piece: "SchemaFieldNames", digest: "6f06b8c85024", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "alpha", piece: "SchemaFieldNames", digest: "6f06b8c85024", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "beta", piece: "SchemaFieldNames", digest: "6f06b8c85024", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-machine", output: "public", piece: "SchemaFieldNames", digest: "6f06b8c85024", cause: "bundler-suffix-kept" },
]

export const comparisonMismatchesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
  readonly differences: ReadonlyArray<DifferenceSide>
}): Effect.Effect<ReadonlyArray<string>, never, Digest.Digest> =>
  comparisonMismatchesAgainst(request, KNOWN_DIFFERENCES)

export const nextComparisonMismatchesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
  readonly differences: ReadonlyArray<DifferenceSide>
}): Effect.Effect<ReadonlyArray<string>, never, Digest.Digest> =>
  comparisonMismatchesAgainst(request, NEXT_KNOWN_DIFFERENCES)
