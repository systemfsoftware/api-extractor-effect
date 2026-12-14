import { describe } from '@systemfsoftware/vitest'
import { ApiModel, Verdict } from '@systemfsoftware/api-extractor'
import { Array as Arr, Effect, Option, Result } from 'effect'
import { decodeVerdict, effect, empty, functionItem, META, ref, rootedWith, signature, union, withEntryPoints, withExport } from '../../tests/__fixtures__/surfaces.js'

type Model = ApiModel.ApiModel
type Item = ApiModel.ApiItem

const before = withExport(empty, functionItem(signature([], effect(ref('User'), ref('NotFound')))))
const after = withExport(empty, functionItem(signature([], effect(ref('User'), union([ref('NotFound'), ref('Timeout')])))))

const entry: ApiModel.EntryPoint = { path: '.', target: { key: '.', condition: null, path: './src/mod.ts' }, items: [], locals: [] }
const entryRepeated: Model = withEntryPoints(empty, [entry, entry])
const enumOf = (...names: ReadonlyArray<string>): Item => ({
  kind: 'enum',
  name: 'Mode',
  const: false,
  members: names.map((name) => ({ name })),
  ...META,
})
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
const named = (name: string, type: ReturnType<typeof ref>): Item => ({ kind: 'function', name, signatures: [signature([], type)], ...META })

describe('The verdict cell judges two surfaces and refuses the ones it cannot', (it) => {
  it('Should_ProduceCanonicalVerdict_When_ErrorChannelWidens', function* ({ expect }) {
    const document = yield* Verdict.cell.run({ before, after })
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

  it('Should_CarryFamilyBrand_When_VerdictDecodedFromDocument', function* ({ expect }) {
    const document = yield* Verdict.cell.run({ before, after })
    const verdict = Result.getOrThrow(decodeVerdict(document))
    yield* expect(verdict).toSatisfy((value: object) => Verdict.VerdictTypeId in value, 'the verdict holds Verdict.VerdictTypeId')
  })

  for (const row of repeatedKeys) {
    it(`a surface repeating ${row.label} is refused while the distinct one is judged`, function* ({ expect }) {
      const outcome = yield* Effect.zipWith(
        Effect.flip(Verdict.cell.run({ before: row.repeated, after })),
        Verdict.cell.run({ before: row.distinct, after }),
        (repeated, document) => ({ repeated, distinct: Result.getOrThrow(decodeVerdict(document)) }),
      )
      yield* expect(outcome).toMatchObject({ repeated: { _tag: 'SurfaceRejected' }, distinct: { _tag: 'Verdict' } })
    })
  }

  it('Should_RefuseCorpus_When_TwoRulesTieOnMatch', function* ({ expect }) {
    const refusal = yield* Effect.flip(Verdict.cell.run({ before, after, corpus: ambiguous }))
    yield* expect(refusal).toMatchObject({ _tag: 'RuleCorpusRejected', ambiguities: [`two rules match ${sharedMatch}`] })
  })

  it('Should_RefuseCorpus_When_RuleTakesFallbackId', function* ({ expect }) {
    const refusal = yield* Effect.flip(Verdict.cell.run({ before, after, corpus: unclassifiedId }))
    yield* expect(refusal).toMatchObject({
      _tag: 'RuleCorpusRejected',
      ambiguities: [`rule id ${Verdict.UNCLASSIFIED.rule_id} is reserved for unclassified changes`],
    })
  })

  it('Should_JudgeMajorUnclassified_When_CorpusHasNoRuleForChange', function* ({ expect }) {
    const document = yield* Verdict.cell.run({ before, after, corpus: untypedCorpus })
    const verdict = Result.getOrThrow(decodeVerdict(document))
    yield* expect(verdict).toMatchObject({
      bump: 'major',
      findings: [{ reason_code: 'UNCLASSIFIED_CHANGE', locations: ['.:target/signature[0]/returns/E'] }],
    })
  })

  it('Should_KeepHigherBump_When_MajorAndMinorChangesTogether', function* ({ expect }) {
    const document = yield* Verdict.cell.run({
      before: rootedWith(empty, [named('f', ref('A')), named('g', ref('B'))]),
      after: rootedWith(empty, [named('g', ref('B')), named('h', ref('C'))]),
    })
    const verdict = Result.getOrThrow(decodeVerdict(document))
    yield* expect(verdict).toMatchObject({
      bump: 'major',
      findings: [{ reason_code: 'EXPORT_ADDED' }, { reason_code: 'EXPORT_REMOVED' }],
    })
  })
})
