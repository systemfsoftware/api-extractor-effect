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
  it('Should_VerifyEveryGeneratedModelReadsBackFromItsCanonicalBytesToTheSameBytes_When_Serialised', function* ({ expect }) {
    const s_models = yield* (sample)
    const s_rounds = yield* (Effect.forEach(s_models.map((model) => ApiModel.serialise(model)), roundOf))
    yield* (expect(s_rounds.filter((round) => round.again !== round.bytes)).toEqual([]))
  })

  it('Should_VerifyEveryGeneratedModelSerialisesTheSameWhateverOrderItsExportsArriveIn_When_Serialised', function* ({ expect }) {
    const s_models = yield* (sample)
    const s_pairs = yield* (Effect.sync(() => s_models.map((model) => bytePairs(model, reversed(model)))))
    yield* (expect(s_pairs.filter((pair) => pair.left !== pair.right)).toEqual([]))
  })

  it('Should_VerifyTwoExportsStoredInOppositeOrderSerialiseToTheSameBytes_When_Serialised', function* ({ expect }) {
    const s_models = yield* (Effect.sync(() => ({ left: rootedWith(empty, [first, second]), right: rootedWith(empty, [second, first]) })))
    const s_bytes = yield* (Effect.sync(() => bytePairs(s_models.left, s_models.right)))
    yield* (expect(s_bytes.left).toBe(s_bytes.right))
  })

  it('Should_VerifyAValueAndATypeSharingANameSerialiseTheSameInEitherOrder_When_Serialised', function* ({ expect }) {
    const s_models = yield* (Effect.sync(() => ({ left: rootedWith(empty, [value, type]), right: rootedWith(empty, [type, value]) })))
    const s_bytes = yield* (Effect.sync(() => bytePairs(s_models.left, s_models.right)))
    yield* (expect(s_bytes.left).toBe(s_bytes.right))
  })

  it('Should_VerifyAModelDeclaringAnOlderSchemaVersionIsRefused_When_Serialised', function* ({ expect }) {
    const s_encoded = yield* (Effect.succeed(otherVersion))
    const s_refusal = yield* (Effect.flip(Effect.try({ try: () => ApiModel.decode(s_encoded), catch: String })))
    yield* (expect(s_refusal).toSatisfy(
            (message: string) => message.includes('schemaVersion'),
            'the refusal names schemaVersion',
          ))
  })
})
