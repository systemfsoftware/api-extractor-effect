import { describe } from '@systemfsoftware/vitest'
import { Array as Arr, Option, Order, Result, Schema } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.ts'
import { judgeSurfaces } from '../judge-surfaces.workflow.ts'
import { ApiItem, ApiModel, type TypeAliasItem } from '../model/api-model.schema.ts'
import { type Signature, TypeExpr } from '../model/type-expr.schema.ts'
import { type Bump, maxBump, type Rule, type RuleCorpus, UNCLASSIFIED } from '../rules/corpus.schema.ts'
import { defaultCorpus } from '../rules/default-corpus.ts'
import { bumpOf } from '../rules/finding.schema.ts'
import { type AmbiguousRuleCorpus, CompareSurfaces, type Verdict } from '../verdict.schema.ts'
import {
  alias,
  effect,
  empty as emptyModel,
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
} from '../../tests/__fixtures__/surfaces.ts'
import { tags } from '../../tests/__fixtures__/verdict-draws.fixture.ts'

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

const KNOWN_ADDITION = command(emptyModel, withExport(emptyModel, functionItem(signature([], voidType))))

const pins = (judge: (command: CompareSurfaces) => Judged): boolean =>
  same(reasons(judge(KNOWN_ADDITION)), { bump: 'minor', reasons: ['EXPORT_ADDED'] })

const grown = (first: string, rest: ReadonlyArray<string>) => {
  const labels = [first, ...rest]
  const before = labels.map((label) => ref(`Tag${label}`))
  return { smaller: union(before), larger: union([...before, ref(`Tag${labels.join('')}+`)]) }
}

const target = (surrounding: ApiModel, item: ApiItem, locals: ReadonlyArray<TypeAliasItem> = []) =>
  rootedWith(surrounding, [item], locals)
const returning = (type: TypeExpr) => functionItem(signature([], type))
const taking = (type: TypeExpr) => functionItem(signature([parameter('self', type)], voidType))
const at = (path: string) => `.:${TARGET}/${path}`

describe('verdict on Effect channels', (it) => {
  it.prop(
    '∀m_EffectErrorReturn_⊆Widened',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const result = judge(command(target(surrounding, returning(effect(value, smaller))), target(surrounding, returning(effect(value, larger)))))
      return same(located(result), verdict('major', ['E_WIDENED', [at('signature[0]/returns/E')]]))
    },
  )

  it.prop(
    '∀e_Finding_≡MergedLocationsOnce',
    { of: [ApiModel, TypeExpr, ...tags, Schema.String, Schema.Array(Schema.String)], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest, one, others]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const names = [one, `${one}+`, ...others].map((label, index) => `fn${index}:${label}`)
      const exportsOf = (failure: TypeExpr) => {
        const signatures = [signature([], effect(value, failure))]
        return rootedWith(surrounding, names.map((name): ApiItem => ({ kind: 'function', name, signatures })))
      }
      return same(
        located(judge(command(exportsOf(smaller), exportsOf(larger)))),
        verdict('major', ['E_WIDENED', names.map((name) => `.:${name}/signature[0]/returns/E`).sort(Order.String)]),
      )
    },
  )

  it.prop(
    '∀m_EffectErrorReturn_≡TagRemoved',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const result = judge(command(target(surrounding, returning(effect(value, larger))), target(surrounding, returning(effect(value, smaller)))))
      return same(located(result), verdict('major', ['E_TAG_REMOVED', [at('signature[0]/returns/E')]]))
    },
  )

  it.prop(
    '∀m_EffectErrorInput_⊆Widened',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const result = judge(command(target(surrounding, taking(effect(value, smaller))), target(surrounding, taking(effect(value, larger)))))
      return same(located(result), verdict('minor', ['E_WIDENED_IN_INPUT', [at('signature[0]/parameter[0]/E')]]))
    },
  )

  it.prop(
    '∀m_CallbackError_⊆Widened',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const surface = (slot: TypeExpr) => target(surrounding, taking(fn(signature([parameter('event', effect(value, slot))], voidType))))
      return same(located(judge(command(surface(smaller), surface(larger)))), verdict('major', ['E_WIDENED', [at('signature[0]/parameter[0]/parameter[0]/E')]]))
    },
  )

  it.prop(
    '∀m_LocalAliasUse_⊆Widened',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const item = returning(effect(value, ref('Err')))
      const result = judge(command(target(surrounding, item, [alias('Err', smaller)]), target(surrounding, item, [alias('Err', larger)])))
      return same(located(result), verdict('major', ['E_WIDENED', [at('signature[0]/returns/E')]]))
    },
  )

  it.prop(
    '∀m_LayerOutput_≡Contravariant',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, failure, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const layer = (services: TypeExpr) => target(surrounding, returning(ref('Layer', services, failure, never)))
      return same(
        [reasons(judge(command(layer(larger), layer(smaller)))), reasons(judge(command(layer(smaller), layer(larger))))],
        [{ bump: 'major', reasons: ['LAYER_SERVICE_REMOVED'] }, { bump: 'minor', reasons: ['LAYER_SERVICE_ADDED'] }],
      )
    },
  )
})

describe('verdict on dual APIs', (it) => {
  const dual = (value: TypeExpr, failure: TypeExpr) => {
    const mapper = parameter('f', fn(signature([parameter('a', ref('A'))], value)))
    const self = parameter('self', effect(ref('A'), failure))
    return {
      dataLast: signature([mapper], fn(signature([self], effect(value, failure)))),
      dataFirst: signature([self, mapper], effect(value, failure)),
    }
  }
  const constant = (...forms: ReadonlyArray<Signature>): ApiItem => ({
    kind: 'variable',
    name: TARGET,
    constant: true,
    type: { kind: 'object', members: forms.map((sig) => ({ kind: 'call', signature: sig })) },
  })

  it.prop(
    '∀m_DualForm_≡FormRemoved',
    { of: [ApiModel, TypeExpr, TypeExpr, Schema.Boolean], subject: judgeSurfaces },
    (judge, [surrounding, value, failure, dropDataLast]) => {
      if (!pins(judge)) return false
      const { dataLast, dataFirst } = dual(value, failure)
      const result = judge(command(target(surrounding, constant(dataLast, dataFirst)), target(surrounding, constant(dropDataLast ? dataFirst : dataLast))))
      return same(located(result), verdict('major', ['DUAL_FORM_REMOVED', [at(`call/signature[${dropDataLast ? 0 : 1}]`)]]))
    },
  )

  it.prop(
    '∀m_DualForm_≡FormAdded',
    { of: [ApiModel, TypeExpr, TypeExpr], subject: judgeSurfaces },
    (judge, [surrounding, value, failure]) => {
      if (!pins(judge)) return false
      const { dataLast, dataFirst } = dual(value, failure)
      const result = judge(command(target(surrounding, constant(dataFirst)), target(surrounding, constant(dataLast, dataFirst))))
      return same(reasons(result), { bump: 'minor', reasons: ['DUAL_FORM_ADDED'] })
    },
  )
})

describe('verdict on exports and parameters', (it) => {
  it.prop(
    '∀x_Export_≡RemovedAndAdded',
    { of: [ApiModel, ApiItem], subject: judgeSurfaces },
    (judge, [surrounding, item]) => {
      if (!pins(judge)) return false
      const empty = rootedWith(surrounding, [])
      const withTarget = target(surrounding, { ...item, name: TARGET })
      return same(
        [reasons(judge(command(withTarget, empty))), reasons(judge(command(empty, withTarget)))],
        [{ bump: 'major', reasons: ['EXPORT_REMOVED'] }, { bump: 'minor', reasons: ['EXPORT_ADDED'] }],
      )
    },
  )

  it.prop(
    '∀x_Parameter_≡AddedRequiredOrOptional',
    { of: [ApiModel, TypeExpr, Schema.Boolean], subject: judgeSurfaces },
    (judge, [surrounding, value, optional]) => {
      if (!pins(judge)) return false
      const result = judge(command(target(surrounding, returning(value)), target(surrounding, functionItem(signature([parameter('extra', value, optional)], value)))))
      return same(reasons(result), optional ? { bump: 'minor', reasons: ['OPTIONAL_PARAMETER_ADDED'] } : { bump: 'major', reasons: ['REQUIRED_PARAMETER_ADDED'] })
    },
  )

  it.prop(
    '∀x_EntryPoint_≡RemovedAndAdded',
    { of: [ApiModel], subject: judgeSurfaces },
    (judge, [model]) => {
      if (!pins(judge)) return false
      const extra = { path: `${model.entryPoints.map((entry) => entry.path).join('')}/extra`, items: [], locals: [] }
      const withExtra = { ...model, entryPoints: [...model.entryPoints, extra] }
      return same(
        [reasons(judge(command(withExtra, model))), reasons(judge(command(model, withExtra)))],
        [{ bump: 'major', reasons: ['ENTRY_POINT_REMOVED'] }, { bump: 'minor', reasons: ['ENTRY_POINT_ADDED'] }],
      )
    },
  )
})

describe('verdict on Effect types spelled with defaulted channels', (it) => {
  it.prop(
    '∀m_TwoArgumentEffect_≡ChannelMapping',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const out = (failure: TypeExpr) => target(surrounding, returning(ref('Effect', value, failure)))
      const input = (failure: TypeExpr) => target(surrounding, taking(ref('Effect', value, failure)))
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
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { larger } = grown(first, rest)
      const surface = (type: TypeExpr) => target(surrounding, returning(type))
      return same(
        [located(judge(command(surface(ref('Effect', value)), surface(effect(value, never))))), located(judge(command(surface(ref('Effect', value)), surface(ref('Effect', value, larger)))))],
        [verdict('none'), verdict('major', ['E_WIDENED', [at('signature[0]/returns/E')]])],
      )
    },
  )

  it.prop(
    '∀m_TwoArgumentLayer_≡ServiceRemoved',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, failure, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const layer = (services: TypeExpr) => target(surrounding, returning(ref('Layer', services, failure)))
      return same(reasons(judge(command(layer(larger), layer(smaller)))), { bump: 'major', reasons: ['LAYER_SERVICE_REMOVED'] })
    },
  )
})

describe('verdict through local type aliases', (it) => {
  const generic = (name: string, parameterName: string, defaultType: TypeExpr, type: TypeExpr): TypeAliasItem => ({
    kind: 'typeAlias',
    name,
    typeParameters: [{ name: parameterName, default: defaultType }],
    type,
  })

  it.prop(
    '∀m_ParameterDefaultAlias_≡InPlace',
    { of: [ApiModel, ...tags, Schema.Boolean], subject: judgeSurfaces },
    (judge, [surrounding, first, rest, output]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const handler = generic('Handler', 'F', ref('Err'), output ? fn(signature([], ref('F'))) : fn(signature([parameter('f', ref('F'))], voidType)))
      const direct = output ? fn(signature([], ref('Err'))) : fn(signature([parameter('f', ref('Err'))], voidType))
      const throughDefault = (err: TypeExpr) => target(surrounding, taking(ref('Handler')), [alias('Err', err), handler])
      const inPlace = (err: TypeExpr) => target(surrounding, taking(direct), [alias('Err', err)])
      const seen = located(judge(command(throughDefault(smaller), throughDefault(larger))))
      return seen.bump !== 'none' && same(seen, located(judge(command(inPlace(smaller), inPlace(larger)))))
    },
  )

  it.prop(
    '∀m_ParameterConstraintAlias_≡Changed',
    { of: [ApiModel, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const constrained = functionItem({ typeParameters: [{ name: 'T', constraint: ref('Err') }], parameters: [parameter('t', ref('T'))], returns: voidType })
      const result = judge(command(target(surrounding, constrained, [alias('Err', smaller)]), target(surrounding, constrained, [alias('Err', larger)])))
      return same(reasons(result), { bump: 'major', reasons: ['TYPE_PARAMETERS_CHANGED'] })
    },
  )
})

describe('verdict on a value and a type sharing a name', (it) => {
  const value = (type: TypeExpr): ApiItem => ({ kind: 'variable', name: TARGET, constant: true, type })
  const type = (body: TypeExpr): ApiItem => ({ kind: 'typeAlias', name: TARGET, typeParameters: [], type: body })

  it.prop(
    '∀m_NameValueTypeOrder_≡Unchanged',
    { of: [ApiModel, TypeExpr], subject: judgeSurfaces },
    (judge, [surrounding, body]) => {
      if (!pins(judge)) return false
      const pair = [value(ref('Schema', body)), type(body)]
      return same(located(judge(command(rootedWith(surrounding, [...pair].reverse()), rootedWith(surrounding, pair)))), verdict('none'))
    },
  )

  it.prop(
    '∀m_NameValueTypePair_≡ItemAlone',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, body, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const beside = value(ref('Schema', body))
      const alone = located(judge(command(rootedWith(surrounding, [type(smaller)]), rootedWith(surrounding, [type(larger)]))))
      const shared = located(judge(command(rootedWith(surrounding, [beside, type(smaller)]), rootedWith(surrounding, [type(larger), beside]))))
      return alone.bump !== 'none' && same(shared, alone)
    },
  )

  it.prop(
    '∀x_ExportKind_≡KindChanged',
    { of: [ApiModel, TypeExpr], subject: judgeSurfaces },
    (judge, [surrounding, body]) => {
      if (!pins(judge)) return false
      const result = judge(command(rootedWith(surrounding, [value(body), type(body)]), rootedWith(surrounding, [returning(body), type(body)])))
      return same(located(result), verdict('major', ['EXPORT_KIND_CHANGED', [`.:${TARGET}`]]))
    },
  )
})

describe('verdict on exports sharing a name and a kind', (it) => {
  it.prop(
    '∀m_SameKindPair_≡Unchanged',
    { of: [ApiModel, TypeExpr, TypeExpr], subject: judgeSurfaces },
    (judge, [surrounding, first, second]) => {
      if (!pins(judge)) return false
      const pair = [returning(first), returning(second)]
      return same(located(judge(command(rootedWith(surrounding, pair), rootedWith(surrounding, [...pair].reverse())))), verdict('none'))
    },
  )

  it.prop(
    '∀m_SameKindPair_≡ItemAlone',
    { of: [ApiModel, TypeExpr, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, beside, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const [from, to] = [returning(effect(value, smaller)), returning(effect(value, larger))]
      const alone = located(judge(command(target(surrounding, from), target(surrounding, to))))
      const shared = located(judge(command(rootedWith(surrounding, [returning(beside), from]), rootedWith(surrounding, [to, returning(beside)]))))
      return alone.bump !== 'none' && same(shared, alone)
    },
  )
})

describe('verdict invariants', (it) => {
  it.prop('∀m_ApiModel_≡SelfUnchanged', { of: [ApiModel], subject: judgeSurfaces }, (judge, [model]) =>
    pins(judge) && same(located(judge(command(model, model))), verdict('none')))

  it.prop(
    '∀m_Verdict_≡HighestBump',
    { of: [ApiModel, ApiModel, TypeExpr], subject: judgeSurfaces },
    (judge, [before, after, value]) => {
      if (!pins(judge)) return false
      const result = judge(command(rooted(before), rooted(after)))
      const more = judge(command(rooted(before), withExport(rooted(after), returning(value))))
      return (
        Result.isSuccess(result) &&
        Result.isSuccess(more) &&
        result.success.bump === bumpOf(result.success.findings) &&
        maxBump(more.success.bump, result.success.bump) === more.success.bump
      )
    },
  )

  it.prop(
    '∀m_UnclassifiedChange_≡MajorNeverDropped',
    { of: [ApiModel, TypeExpr, ...tags], subject: judgeSurfaces },
    (judge, [surrounding, value, first, rest]) => {
      if (!pins(judge)) return false
      const { smaller, larger } = grown(first, rest)
      const partial = { ...defaultCorpus, rules: defaultCorpus.rules.filter((rule) => rule.match.kind !== 'type-changed') }
      const result = judge(command(target(surrounding, returning(effect(value, smaller))), target(surrounding, returning(effect(value, larger))), partial))
      return same(reasons(result), { bump: 'major', reasons: ['UNCLASSIFIED_CHANGE'] })
    },
  )

  const ruleIndex = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: defaultCorpus.rules.length - 1 }))
  const withRule = (extra: Rule): RuleCorpus => ({ ...defaultCorpus, rules: [...defaultCorpus.rules, extra] })

  it.prop(
    '∀c_Corpus_⊥TiedMatch',
    { of: [ruleIndex, ApiModel], subject: judgeSurfaces },
    (judge, [index, model]) =>
      pins(judge) &&
      Option.match(Arr.get(defaultCorpus.rules, index), {
        onNone: () => false,
        onSome: (rule) => {
          const match = [rule.match.kind, rule.match.position ?? '*', rule.match.channel ?? '*', rule.match.direction ?? '*'].join('|')
          return same(located(judge(command(model, model, withRule({ ...rule, rule_id: `${rule.rule_id}-copy` })))), refused(`two rules match ${match}`))
        },
      }),
  )

  it.prop(
    '∀c_Corpus_⊥TiedOverlap',
    { of: [ApiModel], subject: judgeSurfaces },
    (judge, [model]) => {
      if (!pins(judge)) return false
      const byPosition = { ...UNCLASSIFIED, rule_id: 'by-position', match: { kind: 'export-added' as const, position: 'out' as const } }
      const byChannel = { ...UNCLASSIFIED, rule_id: 'by-channel', match: { kind: 'export-added' as const, channel: 'E' } }
      const corpus = { ...defaultCorpus, rules: [...defaultCorpus.rules, byPosition, byChannel] }
      return same(located(judge(command(model, model, corpus))), refused('two rules match export-added|*|E|* and export-added|out|*|*'))
    },
  )

  it.prop(
    '∀c_Corpus_⊥RepeatedRuleId',
    { of: [ruleIndex, ApiModel], subject: judgeSurfaces },
    (judge, [index, model]) =>
      pins(judge) &&
      Option.match(Arr.get(defaultCorpus.rules, index), {
        onNone: () => false,
        onSome: (rule) => {
          const apart = { ...rule, match: { kind: 'export-added' as const, position: 'out' as const, channel: 'Q', direction: 'changed' as const } }
          return same(
            [located(judge(command(model, model, withRule({ ...apart, rule_id: rule.rule_id })))), located(judge(command(model, model, withRule({ ...apart, rule_id: UNCLASSIFIED.rule_id }))))],
            [refused(`duplicate rule id ${rule.rule_id}`), refused(`rule id ${UNCLASSIFIED.rule_id} is reserved for unclassified changes`)],
          )
        },
      }),
  )
})
