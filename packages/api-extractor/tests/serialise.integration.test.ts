import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { ApiModel, Json } from '@systemfsoftware/api-extractor'
import { Arbitrary, Effect, Layer, Result, Schema } from 'effect'
import { empty, functionItem, ref, rootedWith, signature } from './__fixtures__/surfaces.js'

type Model = ApiModel.ApiModel
type Item = ApiModel.ApiItem

const Feature = makeFeature({ it })

const value: Item = { kind: 'variable', name: 'Shared', constant: true, type: ref('A') }
const type: Item = { kind: 'typeAlias', name: 'Shared', typeParameters: [], type: ref('B') }
const first: Item = functionItem(signature([], ref('A')))
const second: Item = functionItem(signature([], ref('B')))

const bytePairs = (left: Model, right: Model) =>
  Effect.gen(function* () {
    return { left: yield* encodeBytes(left), right: yield* encodeBytes(right) }
  })

const SAMPLE_COUNT = 50
const sample = Arbitrary.sampleEffect(Arbitrary.schema(ApiModel.ApiModel), { count: SAMPLE_COUNT, seed: 20261010 })

const reversed = (model: Model): Model => ({
  ...model,
  entryPoints: [...model.entryPoints].reverse().map((entry) => ({ ...entry, items: [...entry.items].reverse() })),
})

const encodeBytes = ApiModel.serialise

const decodeBytes = Schema.decodeEffect(ApiModel.ApiModelFromJsonText)

const roundOf = (bytes: string) =>
  Effect.gen(function* () {
    const decoded = yield* decodeBytes(bytes)
    return { bytes, again: yield* encodeBytes(decoded) }
  })

const otherVersion: Schema.Json = {
  schemaVersion: 2,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [],
}

Feature('The serialised model is a canonical, versioned form of the surface')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'every generated model reads back from its canonical bytes to the same bytes',
      Gherkin.Do.pipe(
        Given('a fixed sample of generated models')('models', () => sample),
        When('each model is serialised, decoded and serialised again')('rounds', (scope) =>
          Effect.forEach(scope.models, (model) => Effect.flatMap(encodeBytes(model), roundOf)),
        ),
        Then('every second serialisation equals the first')((scope, expect) =>
          expect(scope.rounds.filter((round) => round.again !== round.bytes)).toEqual([]),
        ),
      ),
    )

    scenario(
      'every generated model serialises the same whatever order its exports arrive in',
      Gherkin.Do.pipe(
        Given('a fixed sample of generated models')('models', () => sample),
        When('each model and its reversal are serialised')('pairs', (scope) => Effect.forEach(scope.models, (model) => bytePairs(model, reversed(model)))),
        Then('every pair of byte strings is equal')((scope, expect) => expect(scope.pairs.filter((pair) => pair.left !== pair.right)).toEqual([])),
      ),
    )

    scenario(
      'two exports stored in opposite order serialise to the same bytes',
      Gherkin.Do.pipe(
        Given('two models storing the same two exports in opposite order')('models', () =>
          Effect.sync(() => ({ left: rootedWith(empty, [first, second]), right: rootedWith(empty, [second, first]) })),
        ),
        When('each model is serialised to canonical bytes')('bytes', (scope) => bytePairs(scope.models.left, scope.models.right)),
        Then('the two byte strings are equal')((scope, expect) => expect(scope.bytes.left).toBe(scope.bytes.right)),
      ),
    )

    scenario(
      'a value and a type sharing a name serialise the same in either order',
      Gherkin.Do.pipe(
        Given('a value and a type sharing a name, stored in either order')('models', () =>
          Effect.sync(() => ({ left: rootedWith(empty, [value, type]), right: rootedWith(empty, [type, value]) })),
        ),
        When('each model is serialised to canonical bytes')('bytes', (scope) => bytePairs(scope.models.left, scope.models.right)),
        Then('the two byte strings are equal')((scope, expect) => expect(scope.bytes.left).toBe(scope.bytes.right)),
      ),
    )

    scenario(
      'a JSON object written with its keys in either order gives the same canonical text',
      Gherkin.Do.pipe(
        Given('one nested object built with its keys in opposite orders')('objects', () =>
          Effect.sync(() => ({ left: { b: 1, a: { d: true, c: null } }, right: { a: { c: null, d: true }, b: 1 } })),
        ),
        When('each is written as canonical JSON')('texts', (scope) =>
          Effect.sync(() => ({ left: Json.canonicalJson(scope.objects.left), right: Json.canonicalJson(scope.objects.right) })),
        ),
        Then('both texts list the keys in code-unit order')((scope, expect) =>
          expect([scope.texts.left, scope.texts.right]).toEqual([0, 1].map(() => Result.succeed('{\n  "a": {\n    "c": null,\n    "d": true\n  },\n  "b": 1\n}\n'))),
        ),
      ),
    )

    scenario(
      'a model declaring an older schema version is refused',
      Gherkin.Do.pipe(
        Given('an encoded model declaring schema version 2')('encoded', () => Effect.succeed(otherVersion)),
        When('the model is decoded')('refusal', (scope) => Effect.flip(Schema.decodeUnknownEffect(ApiModel.ApiModel)(scope.encoded))),
        Then('the refusal names the schema version')((scope, expect) =>
          expect(scope.refusal).toSatisfy(
            (refusal: Schema.SchemaError) => refusal.message.includes('schemaVersion'),
            'the refusal names schemaVersion',
          ),
        ),
      ),
    )
  })
