import {
  type DifferenceSide,
  formatOutputDifference,
  formatRemoveKnownDifference,
  type OutputDifference,
} from './differences.js'
import type { OutputName } from './prepared.js'

export type KnownCause =
  | 'better-than-microsoft'
  | 'bundler-suffix-kept'
  | 'default-export-order'
  | 'effect-exemption'
  | 'forgotten-export'
  | 'function-as-variable'
  | 'inline-import-not-listed'
  | 'keyword-member-dropped'
  | 'library-diagnostic'
  | 'name-clash-not-renamed'
  | 'reference-missing'
  | 'reference-unknown'
  | 'release-tag-message'
  | 'star-export-lost'

export const KNOWN_CAUSES: Record<KnownCause, { readonly sentence: string; readonly example: string }> = {
  'better-than-microsoft': {
    sentence:
      'Our report, rollups and doc model inline names re-exported from an internal hashed chunk (./lifecycle-*.mjs), which is better for a reader than Microsoft importing the internal chunk, and stays for good.',
    example: 'GitDiff is written out as a namespace in ours and imported from ./lifecycle-CDoeuWwm.mjs in Microsoft.',
  },
  'bundler-suffix-kept': {
    sentence:
      'Microsoft drops the bundler $1 suffix when the name is free, while our report and rollup keep it.',
    example: 'Effect$1.Effect in ours versus Effect.Effect in Microsoft.',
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
  'name-clash-not-renamed': {
    sentence:
      'When an imported or bundled name clashes with another name, Microsoft renames it with a numeric suffix while our report, rollup and doc model keep the original.',
    example: 'Node as Node_2 or namespace Plugin_2 in Microsoft versus Node or Plugin in ours.',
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
  'star-export-lost': {
    sentence:
      'Our declaration reader does not follow the star and namespace export forms used by stryker-ignorer-interface and stryker-framework-interface, so the exports, references, messages and export * line are missing in ours.',
    example: 'stryker-ignorer-interface loses 263 exports in every output and stryker-framework-interface loses export type * from in its report.',
  },
}

type KnownPieceDifference = {
  readonly package: string
  readonly output: OutputName
  readonly piece: string
  readonly cause: KnownCause
}

type KnownCountDifference = {
  readonly package: string
  readonly output: OutputName
  readonly piece: '*'
  readonly cause: KnownCause
  readonly count: number
}

type KnownDifference = KnownPieceDifference | KnownCountDifference

const KNOWN_DIFFERENCES: ReadonlyArray<KnownDifference> = [
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStack:interface", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!alchemyStack:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStackTag:interface", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStackTag#layer:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!Deploy:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!DurableStateRequired:class", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!EngineConfig#sidecar:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!fileStage:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!fileStage:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!FileStageInput#testFile:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!SetupLayerConfig#deploy:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!SetupLayerConfig#setup:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackDeployFailed:class", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackDestroyFailed:class", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackProgram:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackSetup:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StageUnresolved:class", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StandaloneConfig#deploy:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:16:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:26:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:36:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:44:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2307 <no declaration>", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2307 node_modules/.pnpm/alchemy@2.0.0-beta.87_@effect+platform-node@4.2.1_effect@4.2.1_redis@6.4.0_@opentelemet_c2071692be65a3727a6d899c9d19892a/node_modules/alchemy/lib/Interaction.d.ts:26:32", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 node_modules/.pnpm/alchemy@2.0.0-beta.87_@effect+platform-node@4.2.1_effect@4.2.1_redis@6.4.0_@opentelemet_c2071692be65a3727a6d899c9d19892a/node_modules/alchemy/lib/Interaction.d.ts:267:22", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 node_modules/.pnpm/alchemy@2.0.0-beta.87_@effect+platform-node@4.2.1_effect@4.2.1_redis@6.4.0_@opentelemet_c2071692be65a3727a6d899c9d19892a/node_modules/alchemy/lib/Interaction.d.ts:268:23", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 node_modules/.pnpm/alchemy@2.0.0-beta.87_@effect+platform-node@4.2.1_effect@4.2.1_redis@6.4.0_@opentelemet_c2071692be65a3727a6d899c9d19892a/node_modules/alchemy/lib/Interaction.d.ts:269:23", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 <no declaration>", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 node_modules/.pnpm/capnweb@0.12.0/node_modules/capnweb/dist/index.d.ts:63:333", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 node_modules/.pnpm/capnweb@0.12.0/node_modules/capnweb/dist/index.d.ts:63:469", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2591 node_modules/.pnpm/alchemy@2.0.0-beta.87_@effect+platform-node@4.2.1_effect@4.2.1_redis@6.4.0_@opentelemet_c2071692be65a3727a6d899c9d19892a/node_modules/alchemy/lib/Local/RpcServerSession.d.ts:23:34", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2591 node_modules/.pnpm/capnweb@0.12.0/node_modules/capnweb/dist/index.d.ts:1:90", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import { YieldableError } from 'effect/Cause';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import * as Schema from 'effect/Schema';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!differentialReport:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!DisparityFailure:class", cause: "effect-exemption" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!formatDisparity:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!formatDisparity:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!metamorphicReport:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderExit:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderExit:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderUnknown:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderUnknown:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!reportCheck:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!runDifferentialWithShrink:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!runMetamorphicWithShrink:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:9:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { Schema } from 'effect';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!And:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!AssertedPipeline:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!But:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!EffectVitestBindings:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!expandOutline:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBody:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilder:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderBoth:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderWithLayer:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderWithScenarioLayer:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureFn:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureSuiteOptions:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Gherkin:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!GherkinEffect:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!GherkinScope:type", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Given:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!LiveDeclaration:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!makeFeature:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!makeFeature:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!OutlineFn:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pairwiseFor:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PairwiseMatrix#a:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PairwiseMatrix#b:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PollOptions#interval:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PollOptions#timeout:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pollSchedule:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pollSchedule:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!renderTitle:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!resolveScenarioArgs:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioBody:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioFn:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioOptions:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioRun:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeIdentifiers:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeMap:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeServices:type", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepCheck:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepExpect:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepFailure:class", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!stringifyForTitle:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!stringifyForTitle:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Then:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!tokenizeTemplate:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!tokenizeTemplate:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!VitestTaskContext:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!VitestTaskRef:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!When:var", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:114:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:115:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:117:5", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:125:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:129:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:130:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:139:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:159:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:160:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:168:1", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:173:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:185:1", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:21:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:229:1", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:231:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:236:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:249:1", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:255:1", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:262:1", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:332:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:336:22", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:337:3", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:81:1", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "AssertedPipeline", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBody", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilder", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderBoth", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithLayer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithScenarioLayer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "Gherkin", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "GherkinEffect", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect } from 'effect';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect as Effect$1 } from 'effect';", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer } from 'effect';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer as Layer$1 } from 'effect';", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Schema } from 'effect';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect from 'effect/Effect';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect_2 from 'effect/Effect';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer from 'effect/Layer';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer_2 from 'effect/Layer';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "LiveDeclaration", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "pairwiseFor", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "PairwiseMatrix", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "resolveScenarioArgs", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioBody", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioOptions", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioRun", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "StepCheck", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "When", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!sharedLayer:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!sharedLayer:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!TestFile:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import * as Option from 'effect/Option';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import * as Option_2 from 'effect/Option';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "TestFile", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!categories:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!ignorerConfig:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!plugins:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!rules:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "report", piece: "order", cause: "default-export-order" },
  { package: "@systemfsoftware/oxlint-plugin-cell-architecture", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-cell-architecture!_default:var", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-cell-architecture", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-cell-architecture.d.ts:3:15", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-dmmf-workflow", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-dmmf-workflow!_default:var", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-dmmf-workflow", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-dmmf-workflow.d.ts:4:15", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-effect-platform!_default:var", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-effect-platform!noNodeBuiltinImports:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-effect-platform.d.ts:5:15", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-test-discipline", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-test-discipline!_default:var", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-test-discipline", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-test-discipline.d.ts:3:15", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#instrumentationHeader:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#parseScript:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#printScript:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!ScriptRegion#scriptAst:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "block 14", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "order", cause: "default-export-order" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!shouldIgnore:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!shouldIgnore:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!strykerIgnorers:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "import { Node } from '@systemfsoftware/stryker-ignorer-interface';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "import { Node as Node_2 } from '@systemfsoftware/stryker-ignorer-interface';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "shouldIgnore", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-effect-schema-declarations", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-effect-schema-declarations!strykerIgnorers:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-in-source-vitest-block", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-in-source-vitest-block!strykerIgnorers:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "*", cause: "star-export-lost", count: 257 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Function", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Ignorer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Node", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "PropertyDefinition", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Walker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "WalkVisitors", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "*", cause: "star-export-lost", count: 257 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Function", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Ignorer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Node", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "PropertyDefinition", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Walker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "WalkVisitors", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Function_2:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Function:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Ignorer#shouldIgnore:member(1)", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Node_2:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Node:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!PropertyDefinition_2:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!PropertyDefinition:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Walker:type", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!WalkVisitors#enter:member(1)", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!WalkVisitors#leave:member(1)", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "*", cause: "star-export-lost", count: 1263 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "messages", piece: "*", cause: "star-export-lost", count: 1808 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "*", cause: "star-export-lost", count: 257 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Function", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Ignorer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Node", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "PropertyDefinition", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Walker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "WalkVisitors", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "*", cause: "star-export-lost", count: 258 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Function", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Ignorer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Node", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "PropertyDefinition", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Walker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "WalkVisitors", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "*", cause: "star-export-lost", count: 257 },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Function", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Ignorer", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Node", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "PropertyDefinition", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Walker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "WalkVisitors", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!defineIgnorer:function(1)", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#ancestorIf:member(1)", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#ancestors:member", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#parentIf:member(1)", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerVisitor:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerVisitors:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerContext", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerVisitor", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerVisitors", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "import { Node } from '@systemfsoftware/stryker-ignorer-interface';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "import { Node as Node_2 } from '@systemfsoftware/stryker-ignorer-interface';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "GitDiff", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "GitDiffSchema", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "ImportClosure", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "SourceParser", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "GitDiff", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "GitDiffSchema", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "ImportClosure", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "SourceParser", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!GitDiff:namespace", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!GitDiffSchema:namespace", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!ImportClosure:namespace", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Plugin_2:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Plugin:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!SourceParser:namespace", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Worker_2:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Worker:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4227:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4336:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4427:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4501:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4227:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4336:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4427:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4501:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "GitDiff", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "GitDiffSchema", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "ImportClosure", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "SourceParser", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "GitDiff", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "GitDiffSchema", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { at as ImportClosure } from './lifecycle-CDoeuWwm.mjs';", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { dt as GitDiff } from './lifecycle-CDoeuWwm.mjs';", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { ft as GitDiffSchema } from './lifecycle-CDoeuWwm.mjs';", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { st as SourceParser } from './lifecycle-CDoeuWwm.mjs';", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ImportClosure", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Plugin", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "SourceParser", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Worker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "GitDiff", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "GitDiffSchema", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "ImportClosure", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "SourceParser", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js-angular", output: "doc-model", piece: "@systemfsoftware/stryker-js-angular!strykerFrameworks:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!Shard:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlan:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlan:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanDiffScoped:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanFullScope:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanScope:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanScope:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanUnscoped:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanVersion:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardProject:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2238:22", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2250:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2264:22", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2295:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!LineStarts:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!lineStartsOf:function(1)", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!lineStartsOf:var", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!locationOf:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Offset:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Offset:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!offsetAt:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!positionAt:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!ScriptOrigin:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!ScriptOrigin:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Span:type", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Span:var", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1368:22", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1369:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1370:22", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1377:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1378:22", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1382:1", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import * as Option from 'effect/Option';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import * as Option_2 from 'effect/Option';", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "offsetAt", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Span", cause: "keyword-member-dropped" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Plugin_2:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Plugin:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Report_2:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Report:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Plugin", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Report", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-runtime!Worker_2:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-runtime!Worker:namespace", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "report", piece: "Worker", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-svelte", output: "doc-model", piece: "@systemfsoftware/stryker-js-svelte!strykerFrameworks:var", cause: "reference-unknown" },
]

const formatCountMismatch = (difference: KnownCountDifference, actual: number): string =>
  `${difference.package} · ${difference.output} · ${difference.piece} · ours: ${actual} differences · Microsoft: ${difference.count} known`

const isCountDifference = (difference: KnownDifference): difference is KnownCountDifference => 'count' in difference

export const comparisonMismatchesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
  readonly differences: ReadonlyArray<DifferenceSide>
}): ReadonlyArray<string> => {
  const known = KNOWN_DIFFERENCES.filter(
    (entry) => entry.package === request.packageName && entry.output === request.output,
  )
  const pieceEntries = known.filter((entry): entry is KnownPieceDifference => !isCountDifference(entry))
  const countEntries = known.filter(isCountDifference)
  const knownPieces = new Set(pieceEntries.map((entry) => entry.piece))
  const matchedIndices = new Set(
    request.differences.flatMap((difference, index) => (knownPieces.has(difference.piece) ? [index] : [])),
  )
  const actualPieces = new Set(request.differences.map((difference) => difference.piece))
  const remove = pieceEntries
    .filter((entry) => !actualPieces.has(entry.piece))
    .map(formatRemoveKnownDifference)
  const remaining = request.differences.filter((_, index) => !matchedIndices.has(index))
  const wildcardCount = countEntries.find((entry) => entry.piece === '*')
  const unexpected =
    wildcardCount === undefined
      ? remaining.map((difference) =>
          formatOutputDifference({
            package: request.packageName,
            output: request.output,
            piece: difference.piece,
            ours: difference.ours,
            microsoft: difference.microsoft,
          } satisfies OutputDifference),
        )
      : []
  const countMismatches = countEntries.flatMap((entry) => {
    if (entry.piece !== '*') return []
    const actual = remaining.length
    if (actual === entry.count) return []
    return [actual === 0 ? formatRemoveKnownDifference(entry) : formatCountMismatch(entry, actual)]
  })
  return [...unexpected, ...remove, ...countMismatches]
}
