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
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-atom", output: "report", piece: "Atom", digest: "a658de85cc0c", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import { YieldableError } from 'effect/Cause';", digest: "f6eddaa53455", cause: "unused-import-listed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "pairwiseFor", digest: "8568abcf25de", cause: "needless-rename" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Machine", digest: "e9214b56a45e", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/effect-machine", output: "report", piece: "Workflow", digest: "6db3cbe06923", cause: "self-referencing-namespace-member" },
  { package: "@systemfsoftware/effect-spec-runtime", output: "report", piece: "SpanRecorder", digest: "4b926d290730", cause: "self-referencing-namespace-member" },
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
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "local:DurableStateRequired_base", digest: "4eff40c605aa", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "local:StackDeployFailed_base", digest: "770c72b3bb1d", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "local:StackDestroyFailed_base", digest: "05092aa057d2", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "local:StageUnresolved_base", digest: "554ec579bcd1", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/alchemy-stack-layer", output: "report", piece: "order", digest: "95439b0196c2", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "local:DisparityFailure_base", digest: "bc941146e65e", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/differential-spec", output: "report", piece: "order", digest: "b0d31a1c494f", cause: "namespace-member-order" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "import type { YieldableError } from 'effect/Cause';", digest: "bf4b21e88aac", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "local:StepFailure_base", digest: "b834aab11a63", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/effect-gherkin-spec", output: "report", piece: "order", digest: "7efa9809bd0b", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/stryker-js", output: "report", piece: "order", digest: "ef41ff7310c8", cause: "namespace-member-order" },
  { package: "@systemfsoftware/stryker-js-instrumenter", output: "report", piece: "order", digest: "a5d7912c310e", cause: "namespace-member-order" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:BackgroundNotGiven_base", digest: "c52863c077e7", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:CaptureDecodeFailed_base", digest: "7ddd73e00adb", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:DuplicateCapture_base", digest: "4c2542db2ca2", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:EmptyScenario_base", digest: "38f57155ad32", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:ForeignWitness_base", digest: "a783808dbe89", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:GivenAfterAction_base", digest: "85725fa6d397", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:GivenContinuation_base", digest: "4813af0ed8c2", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:ManifestTagMissing_base", digest: "10d0c7a3d64a", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:MissingThen_base", digest: "3b7324146ab2", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:OutlineDuplicateRowName_base", digest: "3692dc6a45be", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:OutlineEmpty_base", digest: "6326faf88247", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:OutlineInconsistentKeys_base", digest: "bcf8d1bc2752", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:OutlineMissingCapture_base", digest: "96d4410dc14c", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:UnresolvedCapture_base", digest: "574f608d53c0", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "local:WhenAfterThen_base", digest: "8e22ae6d6ad5", cause: "local-support-declaration-printed" },
  { package: "@systemfsoftware/storybook-gherkin", output: "report", piece: "order", digest: "6ef7f8c9c256", cause: "local-support-declaration-printed" },
]

export const nextComparisonMismatchesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
  readonly differences: ReadonlyArray<DifferenceSide>
}): Effect.Effect<ReadonlyArray<string>, never, Digest.Digest> =>
  comparisonMismatchesAgainst(request, NEXT_KNOWN_DIFFERENCES)
