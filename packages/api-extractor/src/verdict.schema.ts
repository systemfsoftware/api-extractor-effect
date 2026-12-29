import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Array as Arr, Cause, Result, Schema } from 'effect'
import { diffModels } from './diff/change.schema.js'
import { ApiModel } from './model/api-model.schema.js'
import { ambiguitiesOf, Bump, RuleCorpus } from './rules/corpus.schema.js'
import { bumpOf, Findings, findingsOf, orderedFindings } from './rules/finding.schema.js'

/** The verdict document's wire version. */
export const VerdictVersion: Schema.Literal<1> = Schema.Literal(1)
export type VerdictVersion = typeof VerdictVersion.Type

export const VERDICT_SCHEMA_VERSION: VerdictVersion = 1

/** The family brand every outcome of the verdict decision carries. */
export const VerdictTypeId: unique symbol = Symbol.for('@systemfsoftware/api-extractor/Verdict')

type VerdictFields = {
  readonly schemaVersion: typeof VerdictVersion
  readonly engine: Schema.String
  readonly corpusVersion: Schema.String
  readonly declarations: Schema.Struct<{ readonly before: Schema.String; readonly after: Schema.String }>
  readonly bump: typeof Bump
  readonly findings: typeof Findings
}

type VerdictStruct = Schema.TaggedStruct<'Verdict', VerdictFields>
type VerdictBrand = { readonly [VerdictTypeId]: symbol }
type VerdictValue = VerdictStruct['Type']

/** The semver bump two surfaces of one package call for, with the findings behind it. */
export interface Verdict extends VerdictValue, VerdictBrand {}

// Under isolatedDeclarations a class may neither extend an expression (TS9021) nor declare a
// computed member (TS9038), so the schema class is a typed constant and the brand sits on its prototype.
export const Verdict: Schema.Class<Verdict, VerdictStruct, VerdictBrand> = Schema.TaggedClass<Verdict, VerdictBrand>()('Verdict', {
  schemaVersion: VerdictVersion,
  engine: Schema.String,
  corpusVersion: Schema.String,
  declarations: Schema.Struct({ before: Schema.String, after: Schema.String }),
  bump: Bump,
  findings: Findings,
})
Object.defineProperty(Verdict.prototype, VerdictTypeId, { value: VerdictTypeId })

type VerdictFactsFields = {
  readonly engine: Schema.String
  readonly corpusVersion: Schema.String
  readonly declarations: Schema.Struct<{ readonly before: Schema.String; readonly after: Schema.String }>
  readonly findings: typeof Findings
  readonly ambiguities: Schema.$Array<Schema.String>
}

type VerdictFactsStruct = Schema.TaggedStruct<'VerdictFacts', VerdictFactsFields>

/** What the diff and rule matching found, before the decision chooses the verdict or its refusal. */
export type VerdictFacts = VerdictFactsStruct['Type']

export const VerdictFacts:
  & Schema.Class<VerdictFacts, VerdictFactsStruct, {}>
  & { readonly [Workflow.InstrumentationBrand]: {} } = Object.assign(
  Schema.TaggedClass<VerdictFacts>()('VerdictFacts', {
    engine: Schema.String,
    corpusVersion: Schema.String,
    declarations: Schema.Struct({ before: Schema.String, after: Schema.String }),
    findings: Findings,
    ambiguities: Schema.Array(Schema.String),
  }),
  { [Workflow.InstrumentationBrand]: {} },
)

type CorpusAmbiguityFields = {
  readonly corpusVersion: Schema.String
  readonly ambiguities: Schema.$Array<Schema.String>
}

/** The corpus a refusal names, and each way its rules fail to pick one rule per change. */
export const CorpusAmbiguities: CorpusAmbiguityFields = {
  corpusVersion: Schema.String,
  ambiguities: Schema.Array(Schema.String),
}

const ambiguityMessage = ({ corpusVersion, ambiguities }: { readonly corpusVersion: string; readonly ambiguities: ReadonlyArray<string> }): string =>
  `rule corpus ${corpusVersion} cannot pick one rule per change: ${ambiguities.join('; ')}`

const AmbiguousRuleCorpusBase: Schema.Class<AmbiguousRuleCorpus, Schema.TaggedStruct<'AmbiguousRuleCorpus', CorpusAmbiguityFields>, Cause.YieldableError> =
  Schema.TaggedError<AmbiguousRuleCorpus>()('AmbiguousRuleCorpus', CorpusAmbiguities)

/** A corpus whose rules do not pick one rule per change: two rules share a match, or a rule id repeats. */
export class AmbiguousRuleCorpus extends AmbiguousRuleCorpusBase {
  override get message(): string {
    return ambiguityMessage(this)
  }
}

const SurfaceRejectedBase: Schema.Class<SurfaceRejected, Schema.TaggedStruct<'SurfaceRejected', { readonly issue: Schema.String }>, Cause.YieldableError> =
  Schema.TaggedError<SurfaceRejected>()('SurfaceRejected', { issue: Schema.String })

/** A surface or corpus that does not decode against its schema. */
export class SurfaceRejected extends SurfaceRejectedBase {
  override get message(): string {
    return `a surface or the corpus does not decode: ${this.issue}`
  }
}

const RuleCorpusRejectedBase: Schema.Class<RuleCorpusRejected, Schema.TaggedStruct<'RuleCorpusRejected', CorpusAmbiguityFields>, Cause.YieldableError> =
  Schema.TaggedError<RuleCorpusRejected>()('RuleCorpusRejected', CorpusAmbiguities)

/** A corpus whose rules cannot pick one rule per change, refused by the verdict cell. */
export class RuleCorpusRejected extends RuleCorpusRejectedBase {
  override get message(): string {
    return ambiguityMessage(this)
  }
}

type CompareSurfacesFields = {
  readonly engine: Schema.String
  readonly before: typeof ApiModel
  readonly after: typeof ApiModel
  readonly corpus: typeof RuleCorpus
}

type CompareSurfacesStruct = Schema.TaggedStruct<'CompareSurfaces', CompareSurfacesFields>

/**
 * Judge the change from one surface of a package to the next against a rule
 * corpus. `engine` is the `<package>@<version>` the verdict is stamped with.
 */
export type CompareSurfaces = CompareSurfacesStruct['Type']

// The surfaces and corpus are documents, not span attributes, so the instrumentation map is empty;
// the verdict cell's span names the operation.
export const CompareSurfaces:
  & Schema.Class<CompareSurfaces, CompareSurfacesStruct, {}>
  & { readonly [Workflow.InstrumentationBrand]: {} } = Object.assign(
    Schema.TaggedClass<CompareSurfaces>()('CompareSurfaces', {
      engine: Schema.String,
      before: ApiModel,
      after: ApiModel,
      corpus: RuleCorpus,
    }),
    { [Workflow.InstrumentationBrand]: {} },
  )

/** The diff and rule matching for two surfaces: the verdict decision's command. */
export const verdictFacts = (surfaces: CompareSurfaces): VerdictFacts => {
  const ambiguities = ambiguitiesOf(surfaces.corpus)
  return {
    _tag: 'VerdictFacts',
    engine: surfaces.engine,
    corpusVersion: surfaces.corpus.corpusVersion,
    declarations: {
      before: surfaces.before.producer.declarations,
      after: surfaces.after.producer.declarations,
    },
    findings: Arr.match(ambiguities, {
      onEmpty: () => findingsOf(surfaces.corpus, diffModels(surfaces.before, surfaces.after, surfaces.corpus.channelTypes)),
      onNonEmpty: (): Findings => [],
    }),
    ambiguities,
  }
}

/** Decides the verdict from the surface facts: ordered findings, a bump, or a refusal naming ambiguities. */
export const decideVerdict = ({
  engine,
  corpusVersion,
  declarations,
  findings,
  ambiguities,
}: VerdictFacts): Result.Result<Verdict, AmbiguousRuleCorpus> => {
  const ordered = orderedFindings(findings)
  return Arr.match(ambiguities, {
    onEmpty: () => Result.succeed(
      new Verdict({
        schemaVersion: VERDICT_SCHEMA_VERSION,
        engine,
        corpusVersion,
        declarations,
        bump: bumpOf(ordered),
        findings: ordered,
      }),
    ),
    onNonEmpty: (nonEmpty: ReadonlyArray<string>) => Result.fail(new AmbiguousRuleCorpus({ corpusVersion, ambiguities: nonEmpty })),
  })
}

/** Judges two surfaces against their corpus by preparing the facts and applying the decision. */
export const judge = (surfaces: CompareSurfaces): Result.Result<Verdict, AmbiguousRuleCorpus> =>
  decideVerdict(verdictFacts(surfaces))
