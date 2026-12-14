import { describe } from '@systemfsoftware/vitest'
import { TSDocConfiguration } from '@microsoft/tsdoc'
import { ApiItem, ApiItemKind } from '@microsoft/api-extractor-model'
import { ApiJsonSchemaVersion, DeserializerContext } from '@microsoft/api-extractor-model/lib/model/DeserializerContext'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect, Schema } from 'effect'
import { jsonObjectTextSchema } from '../../tests/__fixtures__/json-object.fixture.js'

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

describe('Formatting the doc model and tsdoc metadata', (it) => {
  it('Should_ListEntryPointItems_When_DocModelDeserialised', function* ({ expect }) {
    const decoded = yield* deserializeEffectOf(FrontEnd.formatDocModel({ model: modelOf() }))
    yield* expect({ kind: decoded.kind, names: entryNamesOf(decoded) }).toEqual({
      kind: 'Package',
      names: ['internalValue', 'Nested', 'Widget'],
    })
  })

  it('Should_DropInternalItem_When_ReleaseTagsToTrimInternal', function* ({ expect }) {
    const json = yield* Effect.sync(() => FrontEnd.formatDocModel({ model: modelOf(), releaseTagsToTrim: ['@internal'] }))
    yield* expect({
      internal: json.includes('internalValue'),
      widget: json.includes('Widget'),
    }).toEqual({ internal: false, widget: true })
  })

  it('Should_NameToolPackageAndVersion_When_TsdocMetadataFormatted', function* ({ expect }) {
    const metadata = yield* Effect.sync(() => FrontEnd.formatTsdocMetadata())
    yield* expect({
      hasTsdocVersion: metadata.includes('0.12'),
      hasToolPackage: metadata.includes('@systemfsoftware/api-extractor'),
    }).toEqual({ hasTsdocVersion: true, hasToolPackage: true })
  })
})
