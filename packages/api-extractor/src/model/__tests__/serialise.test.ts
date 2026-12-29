import { ApiModel } from '@systemfsoftware/api-extractor'
import { Arbitrary, Effect, Schema } from 'effect'
import { empty, functionItem, ref, rootedWith, signature } from '../../__tests__/surfaces.js'
import { describe, it } from '@systemfsoftware/vitest'

type Model = ApiModel.ApiModel
type Item = ApiModel.ApiItem

const value: Item = { kind: 'variable', name: 'Shared', constant: true, type: ref('A') }
const type: Item = { kind: 'typeAlias', name: 'Shared', typeParameters: [], type: ref('B') }
const first: Item = functionItem(signature([], ref('A')))
const second: Item = functionItem(signature([], ref('B')))

const bytePairs = (left: Model, right: Model) => ({ left: ApiModel.serialise(left), right: ApiModel.serialise(right) })

const SAMPLE_COUNT = 50
const sample = Arbitrary.sampleEffect(Arbitrary.schema(ApiModel.ApiModel), { count: SAMPLE_COUNT, seed: 20261010 })

const reversed = (model: Model): Model => ({
  ...model,
  entryPoints: [...model.entryPoints].reverse().map((entry) => ({ ...entry, items: [...entry.items].reverse() })),
})

const decodeBytes = Schema.decodeEffect(Schema.fromJsonString(ApiModel.ApiModel))

const roundOf = (bytes: string) => Effect.map(decodeBytes(bytes), (decoded) => ({ bytes, again: ApiModel.serialise(decoded) }))

const otherVersion: Schema.Json = {
  schemaVersion: 2,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [],
}

describe('The serialised model is a canonical, versioned form of the surface', () => {
  it('Should_RoundTripEveryGeneratedModelThroughItsCanonicalBytes_When_Serialised', function* ({ expect }) {
    const models = yield* sample
    const rounds = yield* Effect.forEach(models.map((model) => ApiModel.serialise(model)), roundOf)
    yield* expect(rounds.filter((round) => round.again !== round.bytes)).toEqual([])
  })

  it('Should_SerialiseEveryGeneratedModelIdenticallyRegardlessOfExportOrder_When_Serialised', function* ({ expect }) {
    const models = yield* sample
    const pairs = models.map((model) => bytePairs(model, reversed(model)))
    yield* expect(pairs.filter((pair) => pair.left !== pair.right)).toEqual([])
  })

  it('Should_SerialiseTwoExportsStoredInOppositeOrderToTheSameBytes_When_Serialised', function* ({ expect }) {
    const models = { left: rootedWith(empty, [first, second]), right: rootedWith(empty, [second, first]) }
    const bytes = bytePairs(models.left, models.right)
    yield* expect(bytes.left).toBe(bytes.right)
  })

  it('Should_SerialiseAValueAndATypeWithTheSameNameInEitherOrderToTheSameBytes_When_Serialised', function* ({ expect }) {
    const models = { left: rootedWith(empty, [value, type]), right: rootedWith(empty, [type, value]) }
    const bytes = bytePairs(models.left, models.right)
    yield* expect(bytes.left).toBe(bytes.right)
  })

  it('Should_RefuseAModelDeclaringAnOlderSchemaVersion_When_Serialised', function* ({ expect }) {
    const encoded = otherVersion
    const refusal = yield* Effect.flip(Effect.try({ try: () => ApiModel.decode(encoded), catch: String }))
    yield* expect(refusal).toSatisfy(
      (message: string) => message.includes('schemaVersion'),
      'the refusal names schemaVersion',
    )
  })
})
