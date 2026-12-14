import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { TSDocConfiguration } from '@microsoft/tsdoc'
import { ApiItem, ApiItemKind } from '@microsoft/api-extractor-model'
import { ApiJsonSchemaVersion, DeserializerContext } from '@microsoft/api-extractor-model/lib/model/DeserializerContext'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect, Layer, Schema } from 'effect'
import { jsonObjectTextSchema } from './__fixtures__/json-object.fixture.js'

const Feature = makeFeature({ it })

const modelOf = (): ApiModel.ApiModel => ({
  schemaVersion: 5,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0', exports: [], imports: [] },
  anchorBase: 'package',
  messages: [],
  coverage: { complete: true, reasons: [] },
  entryPoints: [
    {
      path: '.',
      target: { key: '.', condition: null, path: 'index.d.ts' },
      items: [
        {
          kind: 'class',
          anchor: null,
          stability: null,
          name: 'Widget',
          abstract: false,
          releaseTag: 'public',
          canonicalReference: 'fixture!Widget:class',
          docs: { summary: ['A documented class.'], remarks: [], params: [], returns: [], deprecated: [] },
          typeParameters: [],
          extends: [],
          implements: [],
          members: [
            {
              kind: 'method',
              name: 'add',
              optional: false,
              releaseTag: 'none',
              canonicalReference: 'fixture!Widget#add:member',
              signatures: [
                {
                  typeParameters: [],
                  parameters: [{ name: 'amount', type: { kind: 'keyword', name: 'number' }, optional: false, rest: false }],
                  returns: { kind: 'keyword', name: 'number' },
                },
              ],
            },
          ],
        },
        {
          kind: 'variable',
          anchor: null,
          stability: null,
          name: 'internalValue',
          constant: true,
          releaseTag: 'internal',
          canonicalReference: 'fixture!internalValue:var',
          type: { kind: 'keyword', name: 'string' },
        },
        {
          kind: 'namespace',
          anchor: null,
          stability: null,
          name: 'Nested',
          releaseTag: 'public',
          canonicalReference: 'fixture!Nested:namespace',
          items: [
            {
              kind: 'typeAlias',
              anchor: null,
              stability: null,
              name: 'Alias',
              releaseTag: 'public',
              canonicalReference: 'fixture!Nested.Alias:type',
              typeParameters: [],
              type: { kind: 'keyword', name: 'string' },
            },
          ],
        },
      ],
      locals: [],
    },
  ],
})

const contextOf = (): DeserializerContext =>
  new DeserializerContext({
    apiJsonFilename: 'fixture.api.json',
    toolPackage: '@systemfsoftware/api-extractor',
    toolVersion: '0.2.0',
    versionToDeserialize: ApiJsonSchemaVersion.LATEST,
    tsdocConfiguration: new TSDocConfiguration(),
  })

const deserializeEffectOf = (text: string) =>
  Effect.map(Schema.decodeEffect(jsonObjectTextSchema)(text), (json) =>
    ApiItem.deserialize(Object.assign({ kind: ApiItemKind.Package, canonicalReference: 'fixture!' }, json), contextOf()),
  )

const entryNamesOf = (pkg: ApiItem): ReadonlyArray<string> => {
  const entry = pkg.members[0]
  return entry === undefined ? [] : entry.members.map((item) => item.displayName)
}

Feature('Formatting the doc model and tsdoc metadata')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'the .api.json deserializes in the model library and lists the entry point items',
      Gherkin.Do.pipe(
        Given('a package model with a class, an internal value and a namespace')('model', () => Effect.succeed(modelOf())),
        When('the doc model is formatted and deserialized')('decoded', (scope) =>
          deserializeEffectOf(FrontEnd.formatDocModel({ model: scope.model })),
        ),
        Then('the package kind and the entry point item names come back')((scope, expect) =>
          expect({ kind: scope.decoded.kind, names: entryNamesOf(scope.decoded) }).toEqual({
            kind: 'Package',
            names: ['internalValue', 'Nested', 'Widget'],
          })),
      ),
    )

    scenario(
      'releaseTagsToTrim drops an internal item',
      Gherkin.Do.pipe(
        Given('a package model with an internal value')('model', () => Effect.succeed(modelOf())),
        When('the doc model is formatted trimming @internal')('json', (scope) =>
          Effect.sync(() => FrontEnd.formatDocModel({ model: scope.model, releaseTagsToTrim: ['@internal'] })),
        ),
        Then('the internal value is absent and the public class is present')((scope, expect) =>
          expect({
            internal: scope.json.includes('internalValue'),
            widget: scope.json.includes('Widget'),
          }).toEqual({ internal: false, widget: true })),
      ),
    )

    scenario(
      'the tsdoc metadata names the tool package and its version',
      Gherkin.Do.pipe(
        Given('the engine run')('nothing', () => Effect.void),
        When('the metadata is formatted')('metadata', () => Effect.sync(() => FrontEnd.formatTsdocMetadata())),
        Then('it carries the tsdoc version and the tool package')((scope, expect) =>
          expect({
            hasTsdocVersion: scope.metadata.includes('0.12'),
            hasToolPackage: scope.metadata.includes('@systemfsoftware/api-extractor'),
          }).toEqual({ hasTsdocVersion: true, hasToolPackage: true })),
      ),
    )
  })
