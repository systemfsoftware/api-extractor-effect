import { ApiModel, Verdict } from '@systemfsoftware/api-extractor'
import { Array as Arr, Effect, Option, Result } from 'effect'
import {
  decodeVerdict,
  effect,
  empty,
  fn,
  functionItem,
  never,
  parameter,
  ref,
  rootedWith,
  signature,
  union,
  voidType,
  withEntryPoints,
  withExport,
} from './surfaces.js'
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

const repeatedKeys: ReadonlyArray<{ readonly name: string; readonly repeated: Model; readonly distinct: Model }> = [
  { name: 'Should_RefuseRepeatedEntryPointPath_When_SamePathAppearsTwice', repeated: entryRepeated, distinct: empty },
  { name: 'Should_RefuseRepeatedEnumMember_When_SameMemberAppearsTwice', repeated: enumRepeated, distinct: enumDistinct },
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
  tags.length === 0 ? never : tags.length === 1 ? ref(tags[0] ?? '') : union(tags.map((tag) => ref(tag)))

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
    name: 'Should_KeepReturnTagsUnchanged_When_SameTagsAreReordered',
    placement: 'output',
    beforeTags: ['A', 'B'],
    afterTags: ['B', 'A'],
    expected: equalExpected,
  },
  {
    name: 'Should_KeepParameterTagsUnchanged_When_SameTagsAreReordered',
    placement: 'input',
    beforeTags: ['A', 'B'],
    afterTags: ['B', 'A'],
    expected: equalExpected,
  },
  {
    name: 'Should_KeepCallbackTagsUnchanged_When_SameTagsAreReordered',
    placement: 'callback',
    beforeTags: ['A', 'B'],
    afterTags: ['B', 'A'],
    expected: equalExpected,
  },
  {
    name: 'Should_RequireMinorBump_When_InputErrorWidens',
    placement: 'input',
    beforeTags: ['A'],
    afterTags: ['A', 'B'],
    expected: {
      bump: 'minor',
      findings: [{ reason_code: 'E_WIDENED_IN_INPUT', locations: ['.:target/signature[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_RequireMajorBump_When_CallbackErrorWidens',
    placement: 'callback',
    beforeTags: ['A'],
    afterTags: ['A', 'B'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_WIDENED', locations: ['.:target/signature[0]/parameter[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_ReportRemovedTag_When_OutputErrorNarrows',
    placement: 'output',
    beforeTags: ['A', 'B'],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_TAG_REMOVED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
  {
    name: 'Should_RequireMajorBump_When_InputErrorNarrows',
    placement: 'input',
    beforeTags: ['A', 'B'],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_NARROWED_IN_INPUT', locations: ['.:target/signature[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_ReportRemovedTag_When_CallbackErrorNarrows',
    placement: 'callback',
    beforeTags: ['A', 'B'],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_TAG_REMOVED', locations: ['.:target/signature[0]/parameter[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_ReportTypeChanged_When_OutputErrorTagsAreIncomparable',
    placement: 'output',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'C'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
  {
    name: 'Should_ReportTypeChanged_When_InputErrorTagsAreIncomparable',
    placement: 'input',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'C'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_ReportTypeChanged_When_CallbackErrorTagsAreIncomparable',
    placement: 'callback',
    beforeTags: ['A', 'B'],
    afterTags: ['A', 'C'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/parameter[0]/parameter[0]/E'] }],
    },
  },
  {
    name: 'Should_WidenOutputErrorFromNever_When_FirstTagIsAdded',
    placement: 'output',
    beforeTags: [],
    afterTags: ['A'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_WIDENED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
  {
    name: 'Should_NarrowOutputErrorToNever_When_OnlyTagIsRemoved',
    placement: 'output',
    beforeTags: ['A'],
    afterTags: [],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'E_TAG_REMOVED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
  {
    name: 'Should_ReportTypeChanged_When_ThreeTagSetsShareOneTag',
    placement: 'output',
    beforeTags: ['A', 'B', 'C'],
    afterTags: ['A', 'D', 'E'],
    expected: {
      bump: 'major',
      findings: [{ reason_code: 'TYPE_CHANGED', locations: ['.:target/signature[0]/returns/E'] }],
    },
  },
]

describe('The verdict cell judges two surfaces and refuses the ones it cannot', () => {
  it('Should_ProduceCanonicalVerdictDocument_When_OutputErrorGainsATag', function* ({ expect }) {
    const surfaces = { before, after }
    const document = yield* Verdict.cell.run(surfaces)
    yield* expect({
      terminated: document.endsWith('}\n'),
      body: Result.getOrThrow(decodeVerdict(document)),
    }).toMatchObject({
      terminated: true,
      body: {
        _tag: 'Verdict',
        bump: 'major',
        findings: [{ reason_code: 'E_WIDENED', locations: ['.:target/signature[0]/returns/E'] }],
      },
    })
  })

  it('Should_CarryVerdictFamilyBrand_When_DocumentIsDecoded', function* ({ expect }) {
    const surfaces = { before, after }
    const verdict = yield* Effect.map(Verdict.cell.run(surfaces), (document) => Result.getOrThrow(decodeVerdict(document)))
    yield* expect(verdict).toSatisfy(
      (decoded: object) => Verdict.VerdictTypeId in decoded,
      'the verdict holds Verdict.VerdictTypeId',
    )
  })

  it('Should_RefuseCorpusNamingSharedMatch_When_TwoRulesTieOnOneChange', function* ({ expect }) {
    const refusal = yield* Effect.flip(Verdict.cell.run({ before, after, corpus: ambiguous }))
    yield* expect(refusal).toMatchObject({ _tag: 'RuleCorpusRejected', ambiguities: [`two rules match ${sharedMatch}`] })
  })

  it('Should_RefuseCorpus_When_RuleUsesTheUnclassifiedId', function* ({ expect }) {
    const refusal = yield* Effect.flip(Verdict.cell.run({ before, after, corpus: unclassifiedId }))
    yield* expect(refusal).toMatchObject({
      _tag: 'RuleCorpusRejected',
      ambiguities: [`rule id ${Verdict.UNCLASSIFIED.rule_id} is reserved for unclassified changes`],
    })
  })

  it('Should_ReportMajorUnclassifiedChange_When_NoRuleMatches', function* ({ expect }) {
    const surfaces = { before, after, corpus: untypedCorpus }
    const verdict = yield* Effect.map(Verdict.cell.run(surfaces), (document) => Result.getOrThrow(decodeVerdict(document)))
    yield* expect(verdict).toMatchObject({
      bump: 'major',
      findings: [{ reason_code: 'UNCLASSIFIED_CHANGE', locations: ['.:target/signature[0]/returns/E'] }],
    })
  })

  it('Should_KeepHigherBump_When_MajorAndMinorChangesCombine', function* ({ expect }) {
    const surfaces = {
      before: rootedWith(empty, [named('f', ref('A')), named('g', ref('B'))]),
      after: rootedWith(empty, [named('g', ref('B')), named('h', ref('C'))]),
    }
    const verdict = yield* Effect.map(Verdict.cell.run(surfaces), (document) => Result.getOrThrow(decodeVerdict(document)))
    yield* expect(verdict).toMatchObject({
      bump: 'major',
      findings: [{ reason_code: 'EXPORT_ADDED' }, { reason_code: 'EXPORT_REMOVED' }],
    })
  })

  it.each(repeatedKeys)('$name', function* (row, { expect }) {
    const repeated = yield* Effect.flip(Verdict.cell.run({ before: row.repeated, after }))
    const document = yield* Verdict.cell.run({ before: row.distinct, after })
    const distinct = Result.getOrThrow(decodeVerdict(document))
    yield* expect({ repeated, distinct }).toMatchObject({
      repeated: { _tag: 'SurfaceRejected' },
      distinct: { _tag: 'Verdict' },
    })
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
