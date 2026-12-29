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
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStack:interface", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!alchemyStack:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStackTag:interface", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!AlchemyStackTag#layer:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!Deploy:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!DurableStateRequired:class", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!EngineConfig#sidecar:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!fileStage:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!fileStage:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!FileStageInput#testFile:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!SetupLayerConfig#deploy:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!SetupLayerConfig#setup:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackDeployFailed:class", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackDestroyFailed:class", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackProgram:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StackSetup:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StageUnresolved:class", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "doc-model", piece: "@systemfsoftware/alchemy-stack-layer!StandaloneConfig#deploy:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:16:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:26:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:36:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:44:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2307 <no declaration>", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2307 alchemy/lib/Interaction.d.ts:26:32", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 alchemy/lib/Interaction.d.ts:267:22", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 alchemy/lib/Interaction.d.ts:268:23", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2503 alchemy/lib/Interaction.d.ts:269:23", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 <no declaration>", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 capnweb/dist/index.d.ts:63:333", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2574 capnweb/dist/index.d.ts:63:469", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2591 alchemy/lib/Local/RpcServerSession.d.ts:23:34", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "messages", piece: "message TS2591 capnweb/dist/index.d.ts:1:90", digest: "", cause: "library-diagnostic" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import * as Schema from 'effect/Schema';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!differentialReport:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!DisparityFailure:class", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!formatDisparity:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!formatDisparity:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!metamorphicReport:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderExit:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderExit:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderUnknown:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!renderUnknown:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!reportCheck:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!runDifferentialWithShrink:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "doc-model", piece: "@systemfsoftware/differential-spec!runMetamorphicWithShrink:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/differential-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:9:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { Schema } from 'effect';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!And:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!AssertedPipeline:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!But:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!EffectVitestBindings:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!expandOutline:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBody:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilder:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderBoth:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderWithLayer:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureBuilderWithScenarioLayer:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureFn:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!FeatureSuiteOptions:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Gherkin:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!GherkinEffect:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!GherkinScope:type", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Given:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!LiveDeclaration:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!makeFeature:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!makeFeature:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!OutlineFn:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pairwiseFor:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PairwiseMatrix#a:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PairwiseMatrix#b:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PollOptions#interval:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!PollOptions#timeout:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pollSchedule:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!pollSchedule:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!renderTitle:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!resolveScenarioArgs:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioBody:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioFn:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioOptions:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScenarioRun:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeIdentifiers:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeMap:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!ScopeServices:type", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepCheck:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepExpect:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!StepFailure:class", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!stringifyForTitle:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!stringifyForTitle:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!Then:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!tokenizeTemplate:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!tokenizeTemplate:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!VitestTaskContext:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!VitestTaskRef:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "doc-model", piece: "@systemfsoftware/effect-gherkin-spec!When:var", digest: "", cause: "reference-missing" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:111:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:114:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:115:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:117:5", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:125:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:129:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:130:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:139:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:159:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:160:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:168:1", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:173:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:185:1", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:21:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:229:1", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:231:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:236:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:249:1", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:255:1", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:262:1", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:332:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:336:22", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:337:3", digest: "", cause: "forgotten-export" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "messages", piece: "message ae-forgotten-export dist/index.d.ts:81:1", digest: "", cause: "effect-exemption" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "AssertedPipeline", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBody", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilder", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderBoth", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithLayer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "FeatureBuilderWithScenarioLayer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "Gherkin", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "GherkinEffect", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect } from 'effect';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Effect as Effect$1 } from 'effect';", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer } from 'effect';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Layer as Layer$1 } from 'effect';", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { Schema } from 'effect';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect from 'effect/Effect';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Effect_2 from 'effect/Effect';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer from 'effect/Layer';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import * as Layer_2 from 'effect/Layer';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "LiveDeclaration", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "pairwiseFor", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "PairwiseMatrix", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "resolveScenarioArgs", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioBody", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioOptions", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "ScenarioRun", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "StepCheck", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "When", digest: "", cause: "bundler-suffix-kept" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "alpha", piece: "pairwiseFor", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "beta", piece: "pairwiseFor", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "public", piece: "pairwiseFor", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "untrimmed", piece: "pairwiseFor", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!sharedLayer:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!sharedLayer:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "doc-model", piece: "@systemfsoftware/effect-spec-runtime!TestFile:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import * as Option from 'effect/Option';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "import * as Option_2 from 'effect/Option';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "TestFile", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!categories:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!ignorerConfig:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!plugins:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "doc-model", piece: "@systemfsoftware/oxlint-ignorer-config!rules:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-ignorer-config", output: "report", piece: "order", digest: "", cause: "default-export-order" },
  { package: "@systemfsoftware/oxlint-plugin-cell-architecture", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-cell-architecture!_default:var", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-cell-architecture", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-cell-architecture.d.ts:3:15", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-dmmf-workflow", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-dmmf-workflow!_default:var", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-dmmf-workflow", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-dmmf-workflow.d.ts:4:15", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-effect-platform!_default:var", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-effect-platform!noNodeBuiltinImports:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/oxlint-plugin-effect-platform", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-effect-platform.d.ts:5:15", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/oxlint-plugin-test-discipline", output: "doc-model", piece: "@systemfsoftware/oxlint-plugin-test-discipline!_default:var", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/oxlint-plugin-test-discipline", output: "messages", piece: "message ae-missing-release-tag dist/oxlint-plugin-test-discipline.d.ts:3:15", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#instrumentationHeader:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#parseScript:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!FrameworkContext#printScript:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "doc-model", piece: "@systemfsoftware/stryker-framework-interface!ScriptRegion#scriptAst:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "block 14", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-framework-interface", output: "report", piece: "order", digest: "", cause: "default-export-order" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!shouldIgnore:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!shouldIgnore:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-angular!strykerIgnorers:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "import { Node } from '@systemfsoftware/stryker-ignorer-interface';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "import { Node as Node_2 } from '@systemfsoftware/stryker-ignorer-interface';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-angular", output: "report", piece: "shouldIgnore", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-effect-schema-declarations", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-effect-schema-declarations!strykerIgnorers:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-in-source-vitest-block", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-in-source-vitest-block!strykerIgnorers:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Ignorer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "Walker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "alpha", piece: "WalkVisitors", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Ignorer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "Walker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "beta", piece: "WalkVisitors", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Function_2:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Function:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Ignorer#shouldIgnore:member(1)", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Node_2:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Node:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!PropertyDefinition_2:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!PropertyDefinition:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!Walker:type", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!WalkVisitors#enter:member(1)", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-interface!WalkVisitors#leave:member(1)", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "doc-model", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "messages", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Ignorer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "Walker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "public", piece: "WalkVisitors", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Function", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Ignorer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Node", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "PropertyDefinition", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "Walker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "report", piece: "WalkVisitors", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "*", digest: "", cause: "star-export-lost" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Ignorer", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "Walker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-interface", output: "untrimmed", piece: "WalkVisitors", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!defineIgnorer:function(1)", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#ancestorIf:member(1)", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#ancestors:member", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerContext#parentIf:member(1)", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerVisitor:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "doc-model", piece: "@systemfsoftware/stryker-ignorer-kit!IgnorerVisitors:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerContext", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerVisitor", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "IgnorerVisitors", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "import { Node } from '@systemfsoftware/stryker-ignorer-interface';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-ignorer-kit", output: "report", piece: "import { Node as Node_2 } from '@systemfsoftware/stryker-ignorer-interface';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "GitDiff", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "GitDiffSchema", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "ImportClosure", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "alpha", piece: "SourceParser", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "GitDiff", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "GitDiffSchema", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "ImportClosure", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "beta", piece: "SourceParser", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!GitDiff:namespace", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!GitDiffSchema:namespace", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!ImportClosure:namespace", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Plugin_2:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Plugin:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!SourceParser:namespace", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Worker_2:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "doc-model", piece: "@systemfsoftware/stryker-js!Worker:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4227:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4336:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4427:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-missing-release-tag dist/lifecycle-CDoeuWwm.d.mts:4501:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4227:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4336:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4427:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "messages", piece: "message ae-undocumented dist/lifecycle-CDoeuWwm.d.mts:4501:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "GitDiff", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "GitDiffSchema", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "ImportClosure", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "public", piece: "SourceParser", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "GitDiff", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "GitDiffSchema", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { at as ImportClosure } from './lifecycle-CDoeuWwm.mjs';", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { dt as GitDiff } from './lifecycle-CDoeuWwm.mjs';", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { ft as GitDiffSchema } from './lifecycle-CDoeuWwm.mjs';", digest: "", cause: "inline-import-not-listed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "import { st as SourceParser } from './lifecycle-CDoeuWwm.mjs';", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "ImportClosure", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Plugin", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "SourceParser", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "Worker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "GitDiff", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "GitDiffSchema", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "ImportClosure", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js", output: "untrimmed", piece: "SourceParser", digest: "", cause: "better-than-microsoft" },
  { package: "@systemfsoftware/stryker-js-angular", output: "doc-model", piece: "@systemfsoftware/stryker-js-angular!strykerFrameworks:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!Shard:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlan:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlan:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanDiffScoped:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanFullScope:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanScope:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanScope:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanUnscoped:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardPlanVersion:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "doc-model", piece: "@systemfsoftware/stryker-js-cli-contract!ShardProject:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2238:22", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2250:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2264:22", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-cli-contract", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:2295:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!LineStarts:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!lineStartsOf:function(1)", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!lineStartsOf:var", digest: "", cause: "function-as-variable" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!locationOf:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Offset:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Offset:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!offsetAt:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!positionAt:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!ScriptOrigin:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!ScriptOrigin:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Span:type", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "doc-model", piece: "@systemfsoftware/stryker-js-instrumenter!Span:var", digest: "", cause: "reference-unknown" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1368:22", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1369:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1370:22", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1377:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1378:22", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "messages", piece: "message ae-missing-release-tag dist/index.d.mts:1382:1", digest: "", cause: "release-tag-message" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import * as Option from 'effect/Option';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "import * as Option_2 from 'effect/Option';", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "offsetAt", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "Span", digest: "", cause: "keyword-member-dropped" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Plugin_2:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Plugin:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Report_2:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-interface!Report:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Plugin", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-interface", output: "report", piece: "Report", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-runtime!Worker_2:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "doc-model", piece: "@systemfsoftware/stryker-js-plugin-runtime!Worker:namespace", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-plugin-runtime", output: "report", piece: "Worker", digest: "", cause: "name-clash-not-renamed" },
  { package: "@systemfsoftware/stryker-js-svelte", output: "doc-model", piece: "@systemfsoftware/stryker-js-svelte!strykerFrameworks:var", digest: "", cause: "reference-unknown" },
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

const knownFor = (packageName: string, output: OutputName): ReadonlyArray<KnownDifference> =>
  KNOWN_DIFFERENCES.filter((entry) => entry.package === packageName && entry.output === output)

const mismatchesForPieces = (
  request: { readonly packageName: string; readonly output: OutputName },
  differences: ReadonlyArray<DifferenceSide>,
  pieceEntries: ReadonlyArray<KnownPieceDifference>,
): Effect.Effect<{ readonly lines: Array<string>; readonly remaining: Array<DifferenceSide> }, never, Digest.Digest> =>
  Effect.gen(function* () {
    const lines = pieceEntries
      .filter((entry) => !differences.some((difference) => difference.piece === entry.piece))
      .map((entry) => formatRemoveKnownDifference(entry))
    const remaining: Array<DifferenceSide> = []
    for (const difference of differences) {
      const entry = pieceEntries.find((candidate) => candidate.piece === difference.piece)
      if (entry === undefined) {
        remaining.push(difference)
        continue
      }
      const digest = yield* digestOfText(stableDifferenceText(difference))
      if (digest === entry.digest) continue
      lines.push(formatDifferenceLine(request, difference), replacementLineFor(request, difference, digest, entry.cause))
    }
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

export const comparisonMismatchesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
  readonly differences: ReadonlyArray<DifferenceSide>
}): Effect.Effect<ReadonlyArray<string>, never, Digest.Digest> =>
  Effect.gen(function* () {
    const known = knownFor(request.packageName, request.output)
    const pieceEntries = known.filter((entry): entry is KnownPieceDifference => !isWildcardDifference(entry))
    const wildcard = known.find(isWildcardDifference)
    const pieceResult = yield* mismatchesForPieces(request, request.differences, pieceEntries)
    const remainingLines = yield* mismatchesForRemaining(request, pieceResult.remaining, wildcard)
    return [...pieceResult.lines, ...remainingLines]
  })
