import { ApiModel, Verdict } from '@systemfsoftware/api-extractor'
import { Array as Arr, Effect, Option, Result } from 'effect'
import { decodeVerdict, effect, empty, fn, functionItem, parameter, ref, rootedWith, signature, union, voidType, withEntryPoints, withExport } from './surfaces.js'
import { describe, it } from '@systemfsoftware/vitest'

type Model = ApiModel.ApiModel
type Item = ApiModel.ApiItem

const before = withExport(empty, functionItem(signature([], effect(ref('User'), ref('NotFound')))))
const after = withExport(empty, functionItem(signature([], effect(ref('User'), union([ref('NotFound'), ref('Timeout')])))))

const entry: ApiModel.EntryPoint = { path: '.', items: [], locals: [] }
const entryRepeated: Model = withEntryPoints(empty, [entry, entry])
const enumOf = (...names: ReadonlyArray<string>): Item => ({ kind: 'enum', name: 'Mode', const: false, members: names.map((name) => ({ name })) })
const enumRepeated = withExport(empty, enumOf('On', 'On'))
const enumDistinct = withExport(empty, enumOf('On', 'Off'))

const repeatedKeys: ReadonlyArray<{ readonly label: string; readonly repeated: Model; readonly distinct: Model }> = [
  { label: 'an entry-point path', repeated: entryRepeated, distinct: empty },
  { label: 'an enum member name', repeated: enumRepeated, distinct: enumDistinct },
]

const first: Verdict.Rule = Option.getOrThrow(Arr.get(Verdict.defaultCorpus.rules, 0))
const ambiguous: Verdict.RuleCorpus = {
  ...Verdict.defaultCorpus,
  rules: [...Verdict.defaultCorpus.rules, { ...first, rule_id: `${first.rule_id}-copy` }],
}
const sharedMatch = [first.match.kind, first.match.position ?? '*', first.match.channel ?? '*', first.match.direction ?? '*'].join('|')
const unclassifiedId: Verdict.RuleCorpus = {
  ...Verdict.defaultCorpus,
  rules: [...Verdict.defaultCorpus.rules, { ...Verdict.UNCLASSIFIED, match: { kind: 'export-added', position: 'out' } }],
}
const untypedCorpus: Verdict.RuleCorpus = {
  ...Verdict.defaultCorpus,
  rules: Verdict.defaultCorpus.rules.filter((rule) => rule.match.kind !== 'type-changed'),
}
const named = (name: string, type: ReturnType<typeof ref>): Item => ({ kind: 'function', name, signatures: [signature([], type)] })

type Placement = 'output' | 'input' | 'callback'
type ExpectedFinding = { readonly reason_code: string; readonly locations: ReadonlyArray<string> }
type ChannelCase = {
  readonly name: string
  readonly placement: Placement
  readonly beforeTags: ReadonlyArray<string>
  readonly afterTags: ReadonlyArray<string>
  readonly expected: { readonly bump: 'none' | 'patch' | 'minor' | 'major'; readonly findings: ReadonlyArray<ExpectedFinding> }
}

const tagSetType = (tags: ReadonlyArray<string>): ReturnType<typeof ref> =>
  tags.length === 1 ? ref(tags[0] ?? '') : union(tags.map((tag) => ref(tag)))

const surfaceAt = (placement: Placement, tags: ReadonlyArray<string>): Model => {
  const channel = effect(ref('Payload'), tagSetType(tags))
  return placement === 'output'
    ? rootedWith(empty, [functionItem(signature([], channel))])
    : placement === 'input'
      ? rootedWith(empty, [functionItem(signature([parameter('self', channel)], voidType))])
      : rootedWith(empty, [functionItem(signature([parameter('self', fn(signature([parameter('event', channel)], voidType)))], voidType))])
}

const equalExpected: ChannelCase['expected'] = { bump: 'none', findings: [] }
const channelCases: ReadonlyArray<ChannelCase> = [
  {
    name: 'Should_VerifyAnEqualErrorTagSetInAReturnTypeIsUnchanged_When_Judged',
    placement: 'output',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'B'],
    expected: equalExpected,
  },
  {
    name: 'Should_VerifyAnEqualErrorTagSetInAParameterIsUnchanged_When_Judged',
    placement: 'input',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'B'],
    expected: equalExpected,
  },
  {
    name: 'Should_VerifyAnEqualErrorTagSetInACallbackIsUnchanged_When_Judged',
    placement: 'callback',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'B'],
    expected: equalExpected,
  },
  {
    name: 'Should_VerifyAWidenedErrorTagSetInAParameterIsMinorE_WIDENED_IN_INPUT_When_Judged',
    placement: 'input',
    beforeTags: ['A'],
    afterTags: ['A', 'B'],
    expected: {
      bump: 'minor',
      findings: [{ reason_code: 'E_WIDENED_IN_INPUT', locations: ['.:target/signature[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_VerifyAWidenedErrorTagSetInACallbackIsMajorE_WIDENED_When_Judged',
    placement: 'callback',
    beforeTags: ['A'],
    afterTags: ['A', 'B'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_WIDENED', locations: ['.:target/signature[0]/parameter[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_VerifyANarrowedErrorTagSetInAReturnTypeIsMajorE_TAG_REMOVED_When_Judged',
    placement: 'output',
    beforeTags: ['A', 'B'],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_TAG_REMOVED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
  {
    name: 'Should_VerifyANarrowedErrorTagSetInAParameterIsMajorE_NARROWED_IN_INPUT_When_Judged',
    placement: 'input',
    beforeTags: ['A', 'B'],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_NARROWED_IN_INPUT', locations: ['.:target/signature[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_VerifyANarrowedErrorTagSetInACallbackIsMajorE_TAG_REMOVED_When_Judged',
    placement: 'callback',
    beforeTags: ['A', 'B'],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_TAG_REMOVED', locations: ['.:target/signature[0]/parameter[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_VerifyAnIncomparableErrorTagSetInAReturnTypeIsMajorTypeChanged_When_Judged',
    placement: 'output',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'C'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
  {
    name: 'Should_VerifyAnIncomparableErrorTagSetInAParameterIsMajorTypeChanged_When_Judged',
    placement: 'input',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'C'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_VerifyAnIncomparableErrorTagSetInACallbackIsMajorTypeChanged_When_Judged',
    placement: 'callback',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'C'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/parameter[0]/parameter[0]/E'] }],
    },
  },
]

describe('The verdict cell judges two surfaces and refuses the ones it cannot', () => {
  it('Should_VerifyAWidenedErrorChannelProducesACanonicalVerdictDocument_When_Judged', function* ({ expect }) {
    const s_surfaces = yield* (Effect.sync(() => ({ before, after })))
    const s_document = yield* (Verdict.cell.run(s_surfaces))
    yield* (expect({
            terminated: s_document.endsWith('}\n'),
            body: Result.getOrThrow(decodeVerdict(s_document)),
          }).toMatchObject({
            terminated: true,
            body: {
              _tag: 'Verdict',
              bump: 'major',
              findings: [{ reason_code: 'E_WIDENED', locations: ['.:target/signature[0]/returns/E'] }],
            },
          }))
  })

  it('Should_VerifyAVerdictDecodedFromTheDocumentCarriesTheFamilyBrand_When_Judged', function* ({ expect }) {
    const s_surfaces = yield* (Effect.sync(() => ({ before, after })))
    const s_verdict = yield* (Effect.map(Verdict.cell.run(s_surfaces), (document) => Result.getOrThrow(decodeVerdict(document))))
    yield* (expect(s_verdict).toSatisfy((verdict: object) => Verdict.VerdictTypeId in verdict, 'the verdict holds Verdict.VerdictTypeId'))
  })

  it('Should_VerifyACorpusWhoseRulesTieOnOneChangeIsRefusedNamingTheSharedMatch_When_Judged', function* ({ expect }) {
    const s_surfaces = yield* (Effect.sync(() => ({ before, after })))
    const s_refusal = yield* (Effect.flip(Verdict.cell.run({ before: s_surfaces.before, after: s_surfaces.after, corpus: ambiguous })))
    yield* (expect(s_refusal).toMatchObject({ _tag: 'RuleCorpusRejected', ambiguities: [`two rules match ${sharedMatch}`] }))
  })

  it('Should_VerifyACorpusRuleTakingTheFallbackIdIsRefused_When_Judged', function* ({ expect }) {
    const s_surfaces = yield* (Effect.sync(() => ({ before, after, corpus: unclassifiedId })))
    const s_refusal = yield* (Effect.flip(Verdict.cell.run({ before: s_surfaces.before, after: s_surfaces.after, corpus: s_surfaces.corpus })))
    yield* (expect(s_refusal).toMatchObject({
            _tag: 'RuleCorpusRejected',
            ambiguities: [`rule id ${Verdict.UNCLASSIFIED.rule_id} is reserved for unclassified changes`],
          }))
  })

  it('Should_VerifyAChangeTheCorpusHasNoRuleForIsMajorAndNamedUnclassified_When_Judged', function* ({ expect }) {
    const s_surfaces = yield* (Effect.sync(() => ({ before, after, corpus: untypedCorpus })))
    const s_verdict = yield* (Effect.map(Verdict.cell.run(s_surfaces), (document) => Result.getOrThrow(decodeVerdict(document))))
    yield* (expect(s_verdict).toMatchObject({
            bump: 'major',
            findings: [{ reason_code: 'UNCLASSIFIED_CHANGE', locations: ['.:target/signature[0]/returns/E'] }],
          }))
  })

  it('Should_VerifyAMajorChangeAndAMinorChangeTogetherKeepTheHigherBump_When_Judged', function* ({ expect }) {
    const s_surfaces = yield* (Effect.sync(() => ({
            before: rootedWith(empty, [named('f', ref('A')), named('g', ref('B'))]),
            after: rootedWith(empty, [named('g', ref('B')), named('h', ref('C'))]),
          })))
    const s_verdict = yield* (Effect.map(Verdict.cell.run(s_surfaces), (document) => Result.getOrThrow(decodeVerdict(document))))
    yield* (expect(s_verdict).toMatchObject({
            bump: 'major',
            findings: [{ reason_code: 'EXPORT_ADDED' }, { reason_code: 'EXPORT_REMOVED' }],
          }))
  })

  it.each(repeatedKeys)('$label', function* (row, { expect }) {
    const repeated = yield* Effect.flip(Verdict.cell.run({ before: row.repeated, after }))
    const document = yield* Verdict.cell.run({ before: row.distinct, after })
    const distinct = Result.getOrThrow(decodeVerdict(document))
    yield* expect({ repeated, distinct }).toMatchObject({ repeated: { _tag: 'SurfaceRejected' }, distinct: { _tag: 'Verdict' } })
  })

  it.each(channelCases)('$name', function* (row, { expect }) {
    const document = yield* Verdict.cell.run({
      before: surfaceAt(row.placement, row.beforeTags),
      after: surfaceAt(row.placement, row.afterTags),
    })
    const verdict = Result.getOrThrow(decodeVerdict(document))
    yield* expect(verdict).toMatchObject(row.expected)
  })
})
