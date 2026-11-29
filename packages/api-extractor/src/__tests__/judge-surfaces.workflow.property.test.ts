import { describe } from '@systemfsoftware/vitest'
import { Result, Schema } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.js'
import { judgeSurfaces } from '../judge-surfaces.workflow.js'
import { ApiItem, ApiModel, type EntryPoint } from '../model/api-model.schema.js'
import type { TypeExpr } from '../model/type-expr.schema.js'
import { type Bump } from '../rules/corpus.schema.js'
import { defaultCorpus } from '../rules/default-corpus.js'
import { type AmbiguousRuleCorpus, CompareSurfaces, type Verdict } from '../verdict.schema.js'
import {
  effect,
  empty,
  fn,
  functionItem,
  never,
  parameter,
  type Placement,
  ref,
  type Relation,
  rootedWith,
  signature,
  swapDirection,
  tagDraw,
  tagPair,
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

const relationOfPair = (pair: Readonly<[Relation, ReadonlyArray<string>, ReadonlyArray<string>]>): Relation =>
  relationOf(...tagSets(pair[0], pair[1], pair[2]))

const NEIGHBOUR = 'neighbour'
const rootItems = (model: ApiModel): ReadonlyArray<ApiItem> =>
  model.entryPoints
    .filter((entry) => entry.path === '.')
    .flatMap((entry) => [...entry.items])
    .filter((item) => item.name !== TARGET && item.name !== NEIGHBOUR)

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
})

describe('verdict relations on exports, entry points and models', (it) => {
  it.prop(
    '∀x_Export_≡SwapFlipsExport',
    {
      of: [ApiItem, swapDirection],
      subject: judgeSurfaces,
      cover: {
        removed: [(_item, direction) => direction === 'removed', 0.4],
        added: [(_item, direction) => direction === 'added', 0.4],
      },
    },
    (judge, [item, direction]) => {
      const withTarget = surface({ ...item, name: TARGET })
      const [before, after] = direction === 'removed' ? [withTarget, empty] : [empty, withTarget]
      const expected =
        direction === 'removed'
          ? verdict('major', ['EXPORT_REMOVED', [`.:${TARGET}`]])
          : verdict('minor', ['EXPORT_ADDED', [`.:${TARGET}`]])
      return same(located(judge(command(before, after))), expected)
    },
  )

  it.prop(
    '∀m_EntryPoint_≡SwapFlipsEntryPoint',
    {
      of: [ApiModel, swapDirection],
      subject: judgeSurfaces,
      cover: {
        removed: [(_model, direction) => direction === 'removed', 0.4],
        added: [(_model, direction) => direction === 'added', 0.4],
      },
    },
    (judge, [model, direction]) => {
      const added: EntryPoint = {
        path: `${model.entryPoints.map((entry) => entry.path).join('')}/extra`,
        items: [],
        locals: [],
      }
      const withExtra: ApiModel = { ...model, entryPoints: [...model.entryPoints, added] }
      const [before, after] = direction === 'removed' ? [withExtra, model] : [model, withExtra]
      const expected =
        direction === 'removed'
          ? verdict('major', ['ENTRY_POINT_REMOVED', [added.path]])
          : verdict('minor', ['ENTRY_POINT_ADDED', [added.path]])
      return same(located(judge(command(before, after))), expected)
    },
  )

  it.prop(
    '∀m_SurroundingModel_≡VerdictOnTargetUnchanged',
    {
      of: [Schema.Tuple([ApiModel, Schema.Boolean, ApiItem, tagPair])],
      subject: judgeSurfaces,
      cover: {
        superset: [([, , , pair]) => relationOfPair(pair) === 'superset', 0.05],
        subset: [([, , , pair]) => relationOfPair(pair) === 'subset', 0.05],
        equal: [([, , , pair]) => relationOfPair(pair) === 'equal', 0.05],
        incomparable: [([, , , pair]) => relationOfPair(pair) === 'incomparable', 0.05],
      },
    },
    (judge, [[model, includeNeighbour, neighbour, pair]]) => {
      const [relation, shared, extra] = pair
      const [before, after] = tagSets(relation, shared, extra)
      const [beforeType, afterType] = pairTypes(relation, before, after)
      const target = (failure: TypeExpr) => returning(effect(ref('Schema'), failure))
      const surrounded = (failure: TypeExpr) =>
        rootedWith(model, [
          ...rootItems(model),
          ...(includeNeighbour ? [{ ...neighbour, name: NEIGHBOUR }] : []),
          target(failure),
        ])
      return same(
        located(judge(command(surrounded(beforeType), surrounded(afterType)))),
        expectedOf(relationOf(before, after), 'output'),
      )
    },
  )
})
