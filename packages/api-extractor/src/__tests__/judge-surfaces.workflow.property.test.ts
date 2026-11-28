import { describe } from '@systemfsoftware/vitest'
import { Array as Arr, Option, Order, Result, Schema } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.ts'
import { judgeSurfaces } from '../judge-surfaces.workflow.ts'
import { ApiItem, ApiModel } from '../model/api-model.schema.ts'
import { type Signature, TypeExpr } from '../model/type-expr.schema.ts'
import { type Bump, type Rule, type RuleCorpus, UNCLASSIFIED } from '../rules/corpus.schema.ts'
import { defaultCorpus } from '../rules/default-corpus.ts'
import { type AmbiguousRuleCorpus, CompareSurfaces, type Verdict } from '../verdict.schema.ts'
import {
  effect,
  empty,
  fn,
  functionItem,
  never,
  parameter,
  ref,
  rootedWith,
  signature,
  TARGET,
  union,
  voidType,
  withEntryPoints,
  withExport,
} from '../../tests/__fixtures__/surfaces.ts'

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

const grown = (label: string) => {
  const smaller = ref(`Tag${label}`)
  return { smaller, larger: union([smaller, ref(`Tag${label}+`)]) }
}

const surface = (item: ApiItem): ApiModel => rootedWith(empty, [item])
const returning = (type: TypeExpr) => functionItem(signature([], type))
const taking = (type: TypeExpr) => functionItem(signature([parameter('self', type)], voidType))
const at = (path: string) => `.:${TARGET}/${path}`

describe('verdict relations on Effect channels', (it) => {
  it.prop(
    '∀m_EffectErrorReturn_≡SwapFlipsTagRemoved',
    {
      of: [TypeExpr, Schema.String],
      subject: judgeSurfaces,
      cover: {
        unionReturn: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'union', 0.05],
        referenceReturn: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'reference', 0.05],
      },
    },
    (judge, [value, label]) => {
      const { smaller, larger } = grown(label)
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
      of: [TypeExpr, Schema.String],
      subject: judgeSurfaces,
      cover: {
        unionParameter: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'union', 0.05],
        referenceParameter: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'reference', 0.05],
      },
    },
    (judge, [value, label]) => {
      const { smaller, larger } = grown(label)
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
      of: [TypeExpr, Schema.String],
      subject: judgeSurfaces,
      cover: {
        unionSlot: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'union', 0.05],
        referenceSlot: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'reference', 0.05],
      },
    },
    (judge, [value, label]) => {
      const { smaller, larger } = grown(label)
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
      of: [TypeExpr, Schema.String, Schema.Boolean],
      subject: judgeSurfaces,
      cover: {
        unionServices: [(value: TypeExpr | string | boolean) => typeof value !== 'string' && typeof value !== 'boolean' && value.kind === 'union', 0.05],
        explicitRequirements: [(_services: TypeExpr | string | boolean, _label: TypeExpr | string | boolean, explicit: TypeExpr | string | boolean) => explicit === true, 0.05],
        implicitRequirements: [(_services: TypeExpr | string | boolean, _label: TypeExpr | string | boolean, explicit: TypeExpr | string | boolean) => explicit === false, 0.05],
      },
    },
    (judge, [failure, label, explicitRequirements]) => {
      const { smaller, larger } = grown(label)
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
      of: [TypeExpr, Schema.String],
      subject: judgeSurfaces,
      cover: {
        unionPayload: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'union', 0.05],
        referencePayload: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'reference', 0.05],
      },
    },
    (judge, [value, label]) => {
      const { smaller, larger } = grown(label)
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
      of: [TypeExpr, Schema.String],
      subject: judgeSurfaces,
      cover: {
        unionFailure: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'union', 0.05],
        referenceFailure: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'reference', 0.05],
      },
    },
    (judge, [value, label]) => {
      const { larger } = grown(label)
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
        referenceValue: [(value: TypeExpr | boolean) => typeof value !== 'boolean' && value.kind === 'reference', 0.05],
        functionValue: [(value: TypeExpr | boolean) => typeof value !== 'boolean' && value.kind === 'function', 0.05],
        dataLastDropped: [(_value: TypeExpr | boolean, _failure: TypeExpr | boolean, dropDataLast: TypeExpr | boolean) => dropDataLast === true, 0.05],
        dataFirstDropped: [(_value: TypeExpr | boolean, _failure: TypeExpr | boolean, dropDataLast: TypeExpr | boolean) => dropDataLast === false, 0.05],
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
        functionExport: [(item: ApiItem) => item.kind === 'function', 0.05],
        typeExport: [(item: ApiItem) => item.kind === 'interface' || item.kind === 'typeAlias', 0.05],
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
        referenceValue: [(value: TypeExpr | boolean) => typeof value !== 'boolean' && value.kind === 'reference', 0.05],
        requiredAddition: [(_value: TypeExpr | boolean, optional: TypeExpr | boolean) => optional === false, 0.05],
        optionalAddition: [(_value: TypeExpr | boolean, optional: TypeExpr | boolean) => optional === true, 0.05],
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
      of: [Schema.String],
      subject: judgeSurfaces,
      cover: {
        emptyPath: [(label: string) => label.length === 0, 0.05],
        namedPath: [(label: string) => label.length > 0, 0.05],
      },
    },
    (judge, [label]) => {
      const withExtra = withEntryPoints(empty, [...empty.entryPoints, { path: `./${label}`, items: [], locals: [] }])
      return same(
        [reasons(judge(command(withExtra, empty))), reasons(judge(command(empty, withExtra)))],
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
      of: [TypeExpr, Schema.String],
      subject: judgeSurfaces,
      cover: {
        unionAlias: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'union', 0.05],
        referenceAlias: [(value: TypeExpr | string) => typeof value !== 'string' && value.kind === 'reference', 0.05],
      },
    },
    (judge, [value, label]) => {
      const { smaller, larger } = grown(label)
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
      of: [Schema.String, Schema.Boolean],
      subject: judgeSurfaces,
      cover: {
        emptyAlias: [(label: string | boolean) => label === '', 0.05],
        outputPosition: [(_label: string | boolean, output: string | boolean) => output === true, 0.05],
        inputPosition: [(_label: string | boolean, output: string | boolean) => output === false, 0.05],
      },
    },
    (judge, [label, output]) => {
      const { smaller, larger } = grown(label)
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
  it.prop(
    '∀e_Finding_≡MergedLocations',
    {
      of: [TypeExpr, Schema.String, Schema.String, Schema.Array(Schema.String)],
      subject: judgeSurfaces,
      cover: {
        unionReturn: [(value: TypeExpr | string | ReadonlyArray<string>) => typeof value === 'object' && 'kind' in value && value.kind === 'union', 0.05],
        referenceReturn: [(value: TypeExpr | string | ReadonlyArray<string>) => typeof value === 'object' && 'kind' in value && value.kind === 'reference', 0.05],
        namedCallee: [(_value: TypeExpr | string | ReadonlyArray<string>, _label: TypeExpr | string | ReadonlyArray<string>, one: TypeExpr | string | ReadonlyArray<string>) => typeof one === 'string' && one.length > 0, 0.05],
      },
    },
    (judge, [value, label, one, others]) => {
      const { smaller, larger } = grown(label)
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
        emptySurface: [(value: ApiModel | string) => typeof value !== 'string' && value.entryPoints.every((entry) => entry.items.length === 0), 0.05],
        populatedSurface: [(value: ApiModel | string) => typeof value !== 'string' && value.entryPoints.some((entry) => entry.items.length > 0), 0.05],
        namedExport: [(_model: ApiModel | string, name: ApiModel | string) => typeof name === 'string' && name.length > 0, 0.05],
      },
    },
    (judge, [model, name]) =>
      same(located(judge(command(model, model))), verdict('none')) &&
      same(
        located(judge(command(empty, withExport(empty, { ...returning(voidType), name })))),
        verdict('minor', ['EXPORT_ADDED', [`.:${name}`]]),
      ),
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
        earlyRule: [(index: number) => index < 10, 0.05],
        lateRule: [(index: number) => index >= 10, 0.05],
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
        earlyRule: [(index: number) => index < 10, 0.05],
        lateRule: [(index: number) => index >= 10, 0.05],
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
