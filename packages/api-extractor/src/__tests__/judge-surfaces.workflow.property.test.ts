import { describe } from '@systemfsoftware/vitest'
import { Array as Arr, Option, Order, Result, Schema } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.js'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { ApiItem, ApiModel } from '../model/api-model.schema.js'
import { type Signature, TypeExpr } from '../model/type-expr.schema.js'
import { type Bump, type Rule, type RuleCorpus, UNCLASSIFIED } from '../rules/corpus.schema.js'
import { defaultCorpus } from '../rules/default-corpus.js'
import { type AmbiguousRuleCorpus, CompareSurfaces, type Verdict } from '../verdict.schema.js'
import {
  effect,
  empty,
  extraTags,
  fn,
  functionItem,
  never,
  parameter,
  ref,
  rooted,
  rootedWith,
  signature,
  TARGET,
  union,
  voidType,
  withExport,
} from '../../tests/__fixtures__/surfaces.js'

type Judged = Result.Result<Verdict, AmbiguousRuleCorpus>

const ENGINE = 'fixture@0.0.0'

const command = (before: ApiModel, after: ApiModel, corpus: RuleCorpus = defaultCorpus): CompareSurfaces =>
  new CompareSurfaces({ engine: ENGINE, before, after, corpus })

const located = (result: Judged) =>
  Result.isSuccess(result)
    ? { bump: result.success.bump, findings: result.success.findings.map((finding) => [finding.reason_code, finding.locations]) }
    : { refused: result.failure.ambiguities }
const reasons = (result: Judged) =>
  Result.isSuccess(result)
    ? { bump: result.success.bump, reasons: result.success.findings.map((finding) => finding.reason_code) }
    : { refused: result.failure.ambiguities }
const same = (left: Json, right: Json): boolean => canonicalJson(left) === canonicalJson(right)
const verdict = (bump: Bump, ...findings: ReadonlyArray<readonly [string, ReadonlyArray<string>]>) => ({ bump, findings })
const refused = (...ambiguities: ReadonlyArray<string>) => ({ refused: ambiguities })

const freshTag = (taken: ReadonlyArray<string>, candidate: string): string =>
  taken.includes(candidate) ? freshTag(taken, `${candidate}+`) : candidate

const freshName = (taken: ReadonlySet<string>, candidate: string): string =>
  taken.has(candidate) ? freshName(taken, `${candidate}+`) : candidate

const grown = (label: string, extraTags: ReadonlyArray<string>) => {
  const tags = [...new Set([`Tag${label}`, ...extraTags.map((extra) => `Tag${label}${extra}`)])]
  const members = tags.map((tag) => ref(tag))
  const smaller = members.length === 1 ? ref(`Tag${label}`) : union(members)
  return { smaller, larger: union([...members, ref(freshTag(tags, `Tag${label}+`))]) }
}

const surface = (item: ApiItem): ApiModel => rootedWith(empty, [item])
const returning = (type: TypeExpr) => functionItem(signature([], type))
const taking = (type: TypeExpr) => functionItem(signature([parameter('self', type)], voidType))
const at = (path: string) => `.:${TARGET}/${path}`

describe('verdict relations on Effect channels', (it) => {
  it.prop(
    '∀m_EffectErrorReturn_≡SwapFlipsTagRemoved',
    {
      of: [TypeExpr, Schema.String, extraTags],
      subject: judgeSurfaces,
      cover: {
        simpleReturn: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositeReturn: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
      },
    },
    (judge, [value, label, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const of = (failure: TypeExpr) => surface(returning(effect(value, failure)))
      const path = at('signature[0]/returns/E')
      return same(
        [located(judge(command(of(smaller), of(larger)))), located(judge(command(of(larger), of(smaller))))],
        [verdict('major', ['E_WIDENED', [path]]), verdict('major', ['E_TAG_REMOVED', [path]])],
      )
    },
  )

  it.prop(
    '∀m_EffectErrorInput_≡SwapFlipsNarrowed',
    {
      of: [TypeExpr, Schema.String, extraTags],
      subject: judgeSurfaces,
      cover: {
        simpleParameter: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositeParameter: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
      },
    },
    (judge, [value, label, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const of = (failure: TypeExpr) => surface(taking(effect(value, failure)))
      const path = at('signature[0]/parameter[0]/E')
      return same(
        [located(judge(command(of(smaller), of(larger)))), located(judge(command(of(larger), of(smaller))))],
        [verdict('minor', ['E_WIDENED_IN_INPUT', [path]]), verdict('major', ['E_NARROWED_IN_INPUT', [path]])],
      )
    },
  )

  it.prop(
    '∀m_CallbackError_≡SwapFlipsTagRemoved',
    {
      of: [TypeExpr, Schema.String, extraTags],
      subject: judgeSurfaces,
      cover: {
        simpleSlot: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositeSlot: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
      },
    },
    (judge, [value, label, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const of = (slot: TypeExpr) =>
        surface(taking(fn(signature([parameter('event', effect(value, slot))], voidType))))
      const path = at('signature[0]/parameter[0]/parameter[0]/E')
      return same(
        [located(judge(command(of(smaller), of(larger)))), located(judge(command(of(larger), of(smaller))))],
        [verdict('major', ['E_WIDENED', [path]]), verdict('major', ['E_TAG_REMOVED', [path]])],
      )
    },
  )

  it.prop(
    '∀m_LayerOutput_≡SwapFlipsService',
    {
      of: [TypeExpr, Schema.String, Schema.Boolean, extraTags],
      subject: judgeSurfaces,
      cover: {
        simpleServices: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositeServices: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
        explicitRequirements: [(_failure, _label, explicit) => explicit === true, 0.05],
        implicitRequirements: [(_failure, _label, explicit) => explicit === false, 0.05],
      },
    },
    (judge, [failure, label, explicitRequirements, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const of = (services: TypeExpr) =>
        surface(returning(explicitRequirements ? ref('Layer', services, failure, never) : ref('Layer', services, failure)))
      return same(
        [reasons(judge(command(of(larger), of(smaller)))), reasons(judge(command(of(smaller), of(larger))))],
        [
          { bump: 'major', reasons: ['LAYER_SERVICE_REMOVED'] },
          { bump: 'minor', reasons: ['LAYER_SERVICE_ADDED'] },
        ],
      )
    },
  )

  it.prop(
    '∀m_TwoArgumentEffect_≡ChannelMapping',
    {
      of: [TypeExpr, Schema.String, extraTags],
      subject: judgeSurfaces,
      cover: {
        simplePayload: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositePayload: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
      },
    },
    (judge, [value, label, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const out = (failure: TypeExpr) => surface(returning(ref('Effect', value, failure)))
      const input = (failure: TypeExpr) => surface(taking(ref('Effect', value, failure)))
      return same(
        [located(judge(command(out(smaller), out(larger)))), located(judge(command(input(smaller), input(larger))))],
        [
          verdict('major', ['E_WIDENED', [at('signature[0]/returns/E')]]),
          verdict('minor', ['E_WIDENED_IN_INPUT', [at('signature[0]/parameter[0]/E')]]),
        ],
      )
    },
  )

  it.prop(
    '∀m_DefaultedChannel_≡NeverDefault',
    {
      of: [TypeExpr, Schema.String, extraTags],
      subject: judgeSurfaces,
      cover: {
        simpleFailure: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositeFailure: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
      },
    },
    (judge, [value, label, extras]) => {
      const { larger } = grown(label, extras)
      const of = (type: TypeExpr) => surface(returning(type))
      return same(
        [
          located(judge(command(of(ref('Effect', value)), of(effect(value, never))))),
          located(judge(command(of(ref('Effect', value)), of(ref('Effect', value, larger))))),
        ],
        [verdict('none'), verdict('major', ['E_WIDENED', [at('signature[0]/returns/E')]])],
      )
    },
  )
})

describe('verdict relations on dual APIs', (it) => {
  const dual = (value: TypeExpr, failure: TypeExpr) => {
    const mapper = parameter('f', fn(signature([parameter('a', ref('A'))], value)))
    const self = parameter('self', effect(ref('A'), failure))
    return {
      dataLast: signature([mapper], fn(signature([self], effect(value, failure)))),
      dataFirst: signature([self, mapper], effect(value, failure)),
    }
  }
  const forms = (...signed: ReadonlyArray<Signature>): ApiItem => ({
    kind: 'variable',
    name: TARGET,
    constant: true,
    type: { kind: 'object', members: signed.map((member): { kind: 'call'; signature: Signature } => ({ kind: 'call', signature: member })) },
  })

  it.prop(
    '∀m_DualForm_≡SwapFlipsForm',
    {
      of: [TypeExpr, TypeExpr, Schema.Boolean],
      subject: judgeSurfaces,
      cover: {
        dataLastDropped: [(_value, _failure, dropDataLast) => dropDataLast === true, 0.05],
        dataFirstDropped: [(_value, _failure, dropDataLast) => dropDataLast === false, 0.05],
      },
    },
    (judge, [value, failure, dropDataLast]) => {
      const { dataLast, dataFirst } = dual(value, failure)
      const both = surface(forms(dataLast, dataFirst))
      const one = surface(forms(dropDataLast ? dataFirst : dataLast))
      return same(
        [reasons(judge(command(both, one))), reasons(judge(command(one, both)))],
        [
          { bump: 'major', reasons: ['DUAL_FORM_REMOVED'] },
          { bump: 'minor', reasons: ['DUAL_FORM_ADDED'] },
        ],
      )
    },
  )
})

describe('verdict relations on exports and parameters', (it) => {
  it.prop(
    '∀x_Export_≡SwapFlipsExport',
    {
      of: [ApiItem],
      subject: judgeSurfaces,
      cover: {
        functionItem: [(item) => Schema.is(ApiItem)(item) && item.kind === 'function', 0.05],
        otherItem: [(item) => Schema.is(ApiItem)(item) && item.kind !== 'function', 0.05],
      },
    },
    (judge, [item]) => {
      const withTarget = surface({ ...item, name: TARGET })
      return same(
        [reasons(judge(command(withTarget, empty))), reasons(judge(command(empty, withTarget)))],
        [
          { bump: 'major', reasons: ['EXPORT_REMOVED'] },
          { bump: 'minor', reasons: ['EXPORT_ADDED'] },
        ],
      )
    },
  )

  it.prop(
    '∀x_Parameter_≡AddedRequiredOrOptional',
    {
      of: [TypeExpr, Schema.Boolean],
      subject: judgeSurfaces,
      cover: {
        requiredParameter: [(_value, optional) => optional === false, 0.05],
        optionalParameter: [(_value, optional) => optional === true, 0.05],
      },
    },
    (judge, [value, optional]) =>
      same(
        reasons(
          judge(
            command(
              surface(returning(value)),
              surface(functionItem(signature([parameter('extra', value, optional)], value))),
            ),
          ),
        ),
        optional ? { bump: 'minor', reasons: ['OPTIONAL_PARAMETER_ADDED'] } : { bump: 'major', reasons: ['REQUIRED_PARAMETER_ADDED'] },
      ),
  )

  it.prop(
    '∀x_EntryPoint_≡SwapFlipsEntryPoint',
    {
      of: [ApiModel],
      subject: judgeSurfaces,
      cover: {
        emptyModel: [(model) => Schema.is(ApiModel)(model) && model.entryPoints.length === 0, 0.05],
        populatedModel: [(model) => Schema.is(ApiModel)(model) && model.entryPoints.length > 0, 0.05],
      },
    },
    (judge, [model]) => {
      const extra = { path: `${model.entryPoints.map((entry) => entry.path).join('')}/extra`, items: [], locals: [] }
      const withExtra = { ...model, entryPoints: [...model.entryPoints, extra] }
      return same(
        [reasons(judge(command(withExtra, model))), reasons(judge(command(model, withExtra)))],
        [
          { bump: 'major', reasons: ['ENTRY_POINT_REMOVED'] },
          { bump: 'minor', reasons: ['ENTRY_POINT_ADDED'] },
        ],
      )
    },
  )
})

describe('verdict relations through local type aliases', (it) => {
  const generic = (name: string, parameterName: string, defaultType: TypeExpr, type: TypeExpr) => ({
    kind: 'typeAlias' as const,
    name,
    typeParameters: [{ name: parameterName, default: defaultType }],
    type,
  })

  it.prop(
    '∀m_LocalAlias_≡SameAsInlined',
    {
      of: [TypeExpr, Schema.String, extraTags],
      subject: judgeSurfaces,
      cover: {
        simpleAlias: [(value) => Schema.is(TypeExpr)(value) && (value.kind === 'keyword' || value.kind === 'literal' || value.kind === 'text' || value.kind === 'reference'), 0.05],
        compositeAlias: [(value) => Schema.is(TypeExpr)(value) && value.kind !== 'keyword' && value.kind !== 'literal' && value.kind !== 'text' && value.kind !== 'reference', 0.05],
      },
    },
    (judge, [value, label, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const of = (failure: TypeExpr) =>
        rootedWith(empty, [returning(effect(value, ref('Err')))], [{ kind: 'typeAlias', name: 'Err', typeParameters: [], type: failure }])
      const expanded = (failure: TypeExpr) => surface(returning(effect(value, failure)))
      const path = at('signature[0]/returns/E')
      return same(
        [
          located(judge(command(of(smaller), of(larger)))),
          located(judge(command(of(larger), of(smaller)))),
          located(judge(command(expanded(smaller), expanded(larger)))),
        ],
        [
          verdict('major', ['E_WIDENED', [path]]),
          verdict('major', ['E_TAG_REMOVED', [path]]),
          verdict('major', ['E_WIDENED', [path]]),
        ],
      )
    },
  )

  it.prop(
    '∀m_ParameterDefaultAlias_≡SameAsInlined',
    {
      of: [Schema.String, Schema.Boolean, extraTags],
      subject: judgeSurfaces,
      cover: {
        outputAlias: [(_label, output) => output === true, 0.05],
        inputAlias: [(_label, output) => output === false, 0.05],
      },
    },
    (judge, [label, output, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const handler = generic('Handler', 'F', ref('Err'), output ? fn(signature([], ref('F'))) : fn(signature([parameter('f', ref('F'))], voidType)))
      const direct = output ? fn(signature([], ref('Err'))) : fn(signature([parameter('f', ref('Err'))], voidType))
      const throughDefault = (err: TypeExpr) =>
        rootedWith(empty, [taking(ref('Handler'))], [{ kind: 'typeAlias', name: 'Err', typeParameters: [], type: err }, handler])
      const inlined = (err: TypeExpr) =>
        rootedWith(empty, [taking(direct)], [{ kind: 'typeAlias', name: 'Err', typeParameters: [], type: err }])
      const path = at(`signature[0]/parameter[0]/${output ? 'returns' : 'parameter[0]'}`)
      const widened = output ? verdict('minor', ['TYPE_WIDENED_IN_INPUT', [path]]) : verdict('major', ['TYPE_WIDENED_IN_OUTPUT', [path]])
      const narrowed = output ? verdict('major', ['TYPE_NARROWED_IN_INPUT', [path]]) : verdict('minor', ['TYPE_NARROWED_IN_OUTPUT', [path]])
      return same(
        [
          located(judge(command(throughDefault(smaller), throughDefault(larger)))),
          located(judge(command(inlined(smaller), inlined(larger)))),
          located(judge(command(inlined(larger), inlined(smaller)))),
        ],
        [widened, widened, narrowed],
      )
    },
  )
})

describe('verdict relations on the model', (it) => {
  const NEIGHBOUR = 'neighbour'
  const rootItems = (model: ApiModel): ReadonlyArray<ApiItem> =>
    model.entryPoints
      .filter((entry) => entry.path === '.')
      .flatMap((entry) => [...entry.items])
      .filter((item) => item.name !== TARGET && item.name !== NEIGHBOUR)

  it.prop(
    '∀e_Finding_≡MergedLocations',
    {
      of: [TypeExpr, Schema.String, Schema.String, Schema.Array(Schema.String), extraTags],
      subject: judgeSurfaces,
      cover: {
        singleExport: [(_value, _label, _one, others) => Array.isArray(others) && others.length === 0, 0.05],
        manyExports: [(_value, _label, _one, others) => Array.isArray(others) && others.length > 0, 0.05],
      },
    },
    (judge, [value, label, one, others, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const names = [one, `${one}+`, ...others].map((label, index) => `fn${index}:${label}`)
      const exportsOf = (failure: TypeExpr) => {
        const signed = [signature([], effect(value, failure))]
        return rootedWith(empty, names.map((name): ApiItem => ({ kind: 'function', name, signatures: signed })))
      }
      return same(
        located(judge(command(exportsOf(smaller), exportsOf(larger)))),
        verdict('major', ['E_WIDENED', names.map((name) => `.:${name}/signature[0]/returns/E`).sort(Order.String)]),
      )
    },
  )

  it.prop(
    '∀m_ApiModel_≡IdentityThenAddition',
    {
      of: [ApiModel, Schema.String],
      subject: judgeSurfaces,
      cover: {
        emptyModel: [(model) => Schema.is(ApiModel)(model) && model.entryPoints.length === 0, 0.05],
        populatedModel: [(model) => Schema.is(ApiModel)(model) && model.entryPoints.length > 0, 0.05],
        namedExport: [(_model, name) => typeof name === 'string' && name.length > 0, 0.05],
      },
    },
    (judge, [model, name]) => {
      const base = rooted(model)
      const taken = new Set(base.entryPoints.flatMap((entry) => entry.items.map((item) => item.name)))
      const added = freshName(taken, name)
      return (
        same(located(judge(command(model, model))), verdict('none')) &&
        same(
          located(judge(command(base, withExport(base, { ...returning(voidType), name: added })))),
          verdict('minor', ['EXPORT_ADDED', [`.:${added}`]]),
        )
      )
    },
  )

  it.prop(
    '∀m_SurroundingModel_≡VerdictOnTargetUnchanged',
    {
      of: [ApiModel, Schema.String, Schema.Boolean, ApiItem, extraTags],
      subject: judgeSurfaces,
      cover: {
        withNeighbour: [(_model, _label, includeNeighbour) => includeNeighbour === true, 0.05],
        withoutNeighbour: [(_model, _label, includeNeighbour) => includeNeighbour === false, 0.05],
        functionNeighbour: [(_model, _label, _includeNeighbour, neighbour) => Schema.is(ApiItem)(neighbour) && neighbour.kind === 'function', 0.05],
        otherNeighbour: [(_model, _label, _includeNeighbour, neighbour) => Schema.is(ApiItem)(neighbour) && neighbour.kind !== 'function', 0.05],
      },
    },
    (judge, [model, label, includeNeighbour, neighbour, extras]) => {
      const { smaller, larger } = grown(label, extras)
      const path = at('signature[0]/returns/E')
      const item = (failure: TypeExpr) => returning(effect(ref('Schema'), failure))
      const alone = (failure: TypeExpr) => rootedWith(empty, [item(failure)])
      const surrounded = (failure: TypeExpr) =>
        rootedWith(model, [...rootItems(model), ...(includeNeighbour ? [{ ...neighbour, name: NEIGHBOUR }] : []), item(failure)])
      return (
        same(
          [
            located(judge(command(alone(smaller), alone(larger)))),
            located(judge(command(alone(larger), alone(smaller)))),
          ],
          [verdict('major', ['E_WIDENED', [path]]), verdict('major', ['E_TAG_REMOVED', [path]])],
        ) && same(located(judge(command(surrounded(smaller), surrounded(larger)))), located(judge(command(alone(smaller), alone(larger)))))
      )
    },
  )
})

describe('verdict relations on a refused corpus', (it) => {
  const ruleIndex = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: defaultCorpus.rules.length - 1 }))
  const withRules = (extra: ReadonlyArray<Rule>): RuleCorpus => ({ ...defaultCorpus, rules: [...defaultCorpus.rules, ...extra] })
  const matchOf = (rule: Rule) =>
    [rule.match.kind, rule.match.position ?? '*', rule.match.channel ?? '*', rule.match.direction ?? '*'].join('|')

  it.prop(
    '∀c_Corpus_⊥TiedMatch',
    {
      of: [ruleIndex],
      subject: judgeSurfaces,
      cover: {
        ruleWithDirection: [(index) => typeof index === 'number' && defaultCorpus.rules[index]?.match.direction !== undefined, 0.05],
        ruleWithoutDirection: [(index) => typeof index === 'number' && defaultCorpus.rules[index]?.match.direction === undefined, 0.05],
      },
    },
    (judge, [index]) =>
      Option.match(Arr.get(defaultCorpus.rules, index), {
        onNone: () => false,
        onSome: (rule) =>
          same(
            located(judge(command(empty, empty, withRules([{ ...rule, rule_id: `${rule.rule_id}-copy` }])))),
            refused(`two rules match ${matchOf(rule)}`),
          ),
      }),
  )

  it.prop(
    '∀c_Corpus_⊥TiedOverlap',
    {
      of: [Schema.Literals(['in', 'out', 'both']), Schema.Literals(['A', 'E', 'R', 'ROut', 'RIn'])],
      subject: judgeSurfaces,
      cover: {
        eChannel: [(_position: string, channel: string) => channel === 'E', 0.05],
        otherChannel: [(_position: string, channel: string) => channel !== 'E', 0.05],
      },
    },
    (judge, [position, channel]) => {
      const [first, second] = [`export-added|*|${channel}|*`, `export-added|${position}|*|*`].sort(Order.String)
      return same(
        located(
          judge(
            command(
              empty,
              empty,
              withRules([
                { ...UNCLASSIFIED, rule_id: 'by-position', match: { kind: 'export-added', position } },
                { ...UNCLASSIFIED, rule_id: 'by-channel', match: { kind: 'export-added', channel } },
              ]),
            ),
          ),
        ),
        refused(`two rules match ${first} and ${second}`),
      )
    },
  )

  it.prop(
    '∀c_Corpus_⊥RepeatedRuleId',
    {
      of: [ruleIndex],
      subject: judgeSurfaces,
      cover: {
        ruleWithDirection: [(index) => typeof index === 'number' && defaultCorpus.rules[index]?.match.direction !== undefined, 0.05],
        ruleWithoutDirection: [(index) => typeof index === 'number' && defaultCorpus.rules[index]?.match.direction === undefined, 0.05],
      },
    },
    (judge, [index]) =>
      Option.match(Arr.get(defaultCorpus.rules, index), {
        onNone: () => false,
        onSome: (rule) => {
          const apart: Rule = { ...rule, match: { kind: 'export-added', position: 'out', channel: 'Q', direction: 'changed' } }
          return same(located(judge(command(empty, empty, withRules([apart]))),), refused(`duplicate rule id ${rule.rule_id}`))
        },
      }),
  )
})
