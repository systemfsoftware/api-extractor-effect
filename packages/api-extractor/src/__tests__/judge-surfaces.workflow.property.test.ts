import { describe } from '@systemfsoftware/vitest'
import { Order, Result, Schema } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.js'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { ApiModel, type ApiItem } from '../model/api-model.schema.js'
import { TypeExpr } from '../model/type-expr.schema.js'
import { type Bump } from '../rules/corpus.schema.js'
import { defaultCorpus } from '../rules/default-corpus.js'
import { type AmbiguousRuleCorpus, CompareSurfaces, type Verdict } from '../verdict.schema.js'
import {
  effect,
  empty,
  fn,
  functionItem,
  META,
  never,
  parameter,
  type Placement,
  ref,
  type Relation,
  rootedWith,
  signature,
  tagDraw,
  TARGET,
  union,
  voidType,
} from '../../tests/__fixtures__/surfaces.js'

type Judged = Result.Result<Verdict, AmbiguousRuleCorpus>

const ENGINE = 'fixture@0.0.0'

const command = (before: ApiModel, after: ApiModel): CompareSurfaces =>
  new CompareSurfaces({ engine: ENGINE, before, after, corpus: defaultCorpus })

const located = (result: Judged) =>
  Result.isSuccess(result)
    ? { bump: result.success.bump, findings: result.success.findings.map((finding) => [finding.reason_code, finding.locations]) }
    : { refused: result.failure.ambiguities }

const same = (left: Json, right: Json): boolean => canonicalJson(left) === canonicalJson(right)
const verdict = (bump: Bump, ...findings: ReadonlyArray<readonly [string, ReadonlyArray<string>]>) => ({ bump, findings })

const surface = (item: ApiItem): ApiModel => rootedWith(empty, [item])
const returning = (type: TypeExpr) => functionItem(signature([], type))
const taking = (type: TypeExpr) => functionItem(signature([parameter('self', type)], voidType))
const at = (path: string) => `.:${TARGET}/${path}`

const dedupe = (values: ReadonlyArray<string>): ReadonlyArray<string> => [...new Set(values)]

const halves = (values: ReadonlyArray<string>): readonly [ReadonlyArray<string>, ReadonlyArray<string>] => [
  values.filter((_, index) => index % 2 === 0),
  values.filter((_, index) => index % 2 === 1),
]

const tagSets = (
  relation: Relation,
  sharedRaw: ReadonlyArray<string>,
  extraRaw: ReadonlyArray<string>,
): readonly [ReadonlyArray<string>, ReadonlyArray<string>] => {
  const shared = dedupe(sharedRaw)
  const extra = dedupe(extraRaw)
  const [left, right] = halves(extra)
  switch (relation) {
    case 'equal':
      return [shared, shared]
    case 'superset':
      return [shared, dedupe([...shared, ...extra])]
    case 'subset':
      return [dedupe([...shared, ...extra]), shared]
    case 'incomparable':
      return [dedupe([...shared, ...left]), dedupe([...shared, ...right])]
  }
}

const subsetOf = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean =>
  left.every((tag) => right.includes(tag))

const relationOf = (before: ReadonlyArray<string>, after: ReadonlyArray<string>): Relation =>
  subsetOf(before, after) && subsetOf(after, before)
    ? 'equal'
    : subsetOf(before, after)
      ? 'superset'
      : subsetOf(after, before)
        ? 'subset'
        : 'incomparable'

const POSITION_OF: Readonly<Record<Placement, 'in' | 'out'>> = { output: 'out', input: 'in', callback: 'out' }

const LOCATION_OF: Readonly<Record<Placement, string>> = {
  output: at('signature[0]/returns/E'),
  input: at('signature[0]/parameter[0]/E'),
  callback: at('signature[0]/parameter[0]/parameter[0]/E'),
}

const CONTRACT_ROWS_CORPUS_V1: Readonly<
  Record<Exclude<Relation, 'equal'>, Readonly<Record<'in' | 'out', readonly [Bump, string]>>>
> = {
  superset: { out: ['major', 'E_WIDENED'], in: ['minor', 'E_WIDENED_IN_INPUT'] },
  subset: { out: ['major', 'E_TAG_REMOVED'], in: ['major', 'E_NARROWED_IN_INPUT'] },
  incomparable: { out: ['major', 'TYPE_CHANGED'], in: ['major', 'TYPE_CHANGED'] },
}

const expectedOf = (relation: Relation, placement: Placement) => {
  if (relation === 'equal') return verdict('none')
  const [bump, reason] = CONTRACT_ROWS_CORPUS_V1[relation][POSITION_OF[placement]]
  return verdict(bump, [reason, [LOCATION_OF[placement]]] as const)
}

const tagSetType = (tags: ReadonlyArray<string>): TypeExpr =>
  tags.length === 0 ? never : union(tags.map((tag) => ref(tag)))

const pairTypes = (
  relation: Relation,
  before: ReadonlyArray<string>,
  after: ReadonlyArray<string>,
): readonly [TypeExpr, TypeExpr] =>
  relation === 'equal'
    ? [tagSetType(before), tagSetType([...after].reverse())]
    : [tagSetType(before), tagSetType(after)]

const targetOn = (placement: Placement, failure: TypeExpr): ApiModel => {
  const channel = effect(ref('Payload'), failure)
  return placement === 'output'
    ? surface(returning(channel))
    : placement === 'input'
      ? surface(taking(channel))
      : surface(taking(fn(signature([parameter('event', channel)], voidType))))
}

const relationOfDraw = (draw: Readonly<[Relation, ReadonlyArray<string>, ReadonlyArray<string>, Placement]>): Relation =>
  relationOf(...tagSets(draw[0], draw[1], draw[2]))

const grownPair = (labels: ReadonlyArray<string>) => {
  const before = labels.map((label) => ref(`Tag${label}`))
  return { smaller: union(before), larger: union([...before, ref(`Tag${labels.join('')}+`)]) }
}

const mergedLocations = (names: ReadonlyArray<string>): ReadonlyArray<string> =>
  names.map((name) => `.:${name}/signature[0]/returns/E`).sort(Order.String)

const mergedNames = (one: string, others: ReadonlyArray<string>): ReadonlyArray<string> =>
  [one, `${one}+`, ...others].map((label, index) => `fn${index}:${label}`)

const mergedExportsOf = (surrounding: ApiModel, names: ReadonlyArray<string>, value: TypeExpr, failure: TypeExpr): ApiModel => {
  const signatures = [signature([], effect(value, failure))]
  return rootedWith(surrounding, names.map((name): ApiItem => ({ kind: 'function', name, signatures, ...META })))
}

describe('verdict relations on error-channel tag sets', (it) => {
  it.prop(
    '∀e_TagSetPair_≡ContractRow',
    {
      of: [tagDraw],
      subject: judgeSurfaces,
      cover: {
        superset: [(draw) => relationOfDraw(draw) === 'superset', 0.05],
        subset: [(draw) => relationOfDraw(draw) === 'subset', 0.05],
        equal: [(draw) => relationOfDraw(draw) === 'equal', 0.05],
        incomparable: [(draw) => relationOfDraw(draw) === 'incomparable', 0.05],
        output: [(draw) => draw[3] === 'output', 0.05],
        input: [(draw) => draw[3] === 'input', 0.05],
        callback: [(draw) => draw[3] === 'callback', 0.05],
      },
    },
    (judge, [draw]) => {
      const [relation, shared, extra, placement] = draw
      const [before, after] = tagSets(relation, shared, extra)
      const [beforeType, afterType] = pairTypes(relation, before, after)
      return same(
        located(judge(command(targetOn(placement, beforeType), targetOn(placement, afterType)))),
        expectedOf(relationOf(before, after), placement),
      )
    },
  )
  it.prop(
    '∀e_Finding_≡MergedLocationsOnce',
    {
      of: [ApiModel, TypeExpr, Schema.String, Schema.Array(Schema.String), Schema.String, Schema.Array(Schema.String)],
      subject: judgeSurfaces,
      cover: { manyNames: [(draw) => draw[5].length > 0, 0.05] },
    },
    (judge, [surrounding, value, first, rest, one, others]) => {
      const { smaller, larger } = grownPair([first, ...rest])
      const names = mergedNames(one, others)
      return same(
        located(judge(command(mergedExportsOf(surrounding, names, value, smaller), mergedExportsOf(surrounding, names, value, larger)))),
        verdict('major', ['E_WIDENED', mergedLocations(names)]),
      )
    },
  )
})
