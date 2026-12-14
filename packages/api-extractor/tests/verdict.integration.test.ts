import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { ApiModel, Verdict } from '@systemfsoftware/api-extractor'
import { Array as Arr, Effect, Layer, Option, Result } from 'effect'
import { decodeVerdict, effect, empty, functionItem, META, ref, rootedWith, signature, union, withEntryPoints, withExport } from './__fixtures__/surfaces.js'

type Model = ApiModel.ApiModel
type Item = ApiModel.ApiItem

const Feature = makeFeature({ it })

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

Feature('The verdict cell judges two surfaces and refuses the ones it cannot')
  .withLayer(Layer.empty)
  .body(({ scenario, scenarioOutline }) => {
    scenario(
      'a widened error channel produces a canonical verdict document',
      Gherkin.Do.pipe(
        Given('two surfaces whose returned error channel gains a tag')('surfaces', () => Effect.sync(() => ({ before, after }))),
        When('the verdict cell judges them')('document', (scope) => Verdict.cell.run(scope.surfaces)),
        Then('the document is canonical JSON naming the widened error')((scope, expect) =>
          expect({
            terminated: scope.document.endsWith('}\n'),
            body: Result.getOrThrow(decodeVerdict(scope.document)),
          }).toMatchObject({
            terminated: true,
            body: {
              _tag: 'Verdict',
              bump: 'major',
              findings: [{ reason_code: 'E_WIDENED', locations: ['.:target/signature[0]/returns/E'] }],
            },
          }),
        ),
      ),
    )

    scenario(
      'a verdict decoded from the document carries the family brand',
      Gherkin.Do.pipe(
        Given('two surfaces whose returned error channel gains a tag')('surfaces', () => Effect.sync(() => ({ before, after }))),
        When('the verdict cell judges them and the document is decoded')('verdict', (scope) =>
          Effect.map(Verdict.cell.run(scope.surfaces), (document) => Result.getOrThrow(decodeVerdict(document)))),
        Then('the decoded verdict holds `Verdict.VerdictTypeId`')((scope, expect) =>
          expect(scope.verdict).toSatisfy((verdict: object) => Verdict.VerdictTypeId in verdict, 'the verdict holds Verdict.VerdictTypeId')),
      ),
    )

    scenarioOutline(
      'a surface repeating <label> is refused while the distinct one is judged',
      repeatedKeys,
      (row) =>
        Gherkin.Do.pipe(
          Given('a surface repeating a key and one keeping it distinct')('row', () => Effect.sync(() => row)),
          When('the verdict cell judges each in turn')('outcome', (scope) =>
            Effect.zipWith(
              Effect.flip(Verdict.cell.run({ before: scope.row.repeated, after })),
              Verdict.cell.run({ before: scope.row.distinct, after }),
              (repeated, document) => ({
                repeated,
                distinct: Result.getOrThrow(decodeVerdict(document)),
              }),
            ),
          ),
          Then('the repeated surface is refused and the distinct one is judged')((scope, expect) =>
            expect(scope.outcome).toMatchObject({ repeated: { _tag: 'SurfaceRejected' }, distinct: { _tag: 'Verdict' } }),
          ),
        ),
    )

    scenario(
      'a corpus whose rules tie on one change is refused naming the shared match',
      Gherkin.Do.pipe(
        Given('a corpus carrying a second rule matching the first')('surfaces', () => Effect.sync(() => ({ before, after }))),
        When('the verdict cell judges the surfaces against it')('refusal', (scope) =>
          Effect.flip(Verdict.cell.run({ before: scope.surfaces.before, after: scope.surfaces.after, corpus: ambiguous })),
        ),
        Then('the corpus is refused naming the tie')((scope, expect) =>
          expect(scope.refusal).toMatchObject({ _tag: 'RuleCorpusRejected', ambiguities: [`two rules match ${sharedMatch}`] }),
        ),
      ),
    )

    scenario(
      'a corpus rule taking the fallback id is refused',
      Gherkin.Do.pipe(
        Given('a corpus carrying a rule with the unclassified id')('surfaces', () => Effect.sync(() => ({ before, after, corpus: unclassifiedId }))),
        When('the verdict cell judges the surfaces against it')('refusal', (scope) =>
          Effect.flip(Verdict.cell.run({ before: scope.surfaces.before, after: scope.surfaces.after, corpus: scope.surfaces.corpus })),
        ),
        Then('the corpus is refused naming the reserved id')((scope, expect) =>
          expect(scope.refusal).toMatchObject({
            _tag: 'RuleCorpusRejected',
            ambiguities: [`rule id ${Verdict.UNCLASSIFIED.rule_id} is reserved for unclassified changes`],
          }),
        ),
      ),
    )

    scenario(
      'a change the corpus has no rule for is major and named unclassified',
      Gherkin.Do.pipe(
        Given('a corpus without its type-changed rules and two surfaces whose returned error channel gains a tag')('surfaces', () =>
          Effect.sync(() => ({ before, after, corpus: untypedCorpus })),
        ),
        When('the verdict cell judges them')('verdict', (scope) =>
          Effect.map(Verdict.cell.run(scope.surfaces), (document) => Result.getOrThrow(decodeVerdict(document)))),
        Then('the verdict is a major unclassified change at the widened channel')((scope, expect) =>
          expect(scope.verdict).toMatchObject({
            bump: 'major',
            findings: [{ reason_code: 'UNCLASSIFIED_CHANGE', locations: ['.:target/signature[0]/returns/E'] }],
          }),
        ),
      ),
    )

    scenario(
      'a major change and a minor change together keep the higher bump',
      Gherkin.Do.pipe(
        Given('one surface dropping an export while gaining another')('surfaces', () =>
          Effect.sync(() => ({
            before: rootedWith(empty, [named('f', ref('A')), named('g', ref('B'))]),
            after: rootedWith(empty, [named('g', ref('B')), named('h', ref('C'))]),
          })),
        ),
        When('the verdict cell judges them')('verdict', (scope) =>
          Effect.map(Verdict.cell.run(scope.surfaces), (document) => Result.getOrThrow(decodeVerdict(document)))),
        Then('the verdict keeps the major bump and reports both changes')((scope, expect) =>
          expect(scope.verdict).toMatchObject({
            bump: 'major',
            findings: [{ reason_code: 'EXPORT_ADDED' }, { reason_code: 'EXPORT_REMOVED' }],
          }),
        ),
      ),
    )
  })
