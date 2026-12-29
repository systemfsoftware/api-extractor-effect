import { TSDocConfiguration } from '@microsoft/tsdoc'
import { ApiItem, ApiItemKind } from '@microsoft/api-extractor-model'
import { ApiJsonSchemaVersion, DeserializerContext } from '@microsoft/api-extractor-model/lib/model/DeserializerContext'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect, Schema } from 'effect'
import { describe, it } from '@systemfsoftware/vitest'

const modelOf = (): ApiModel.ApiModel => ({
  schemaVersion: 4,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [
    {
      path: '.',
      items: [
        {
          kind: 'class',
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
          name: 'internalValue',
          constant: true,
          releaseTag: 'internal',
          canonicalReference: 'fixture!internalValue:var',
          type: { kind: 'keyword', name: 'string' },
        },
        {
          kind: 'namespace',
          name: 'Nested',
          releaseTag: 'public',
          canonicalReference: 'fixture!Nested:namespace',
          items: [
            {
              kind: 'typeAlias',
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

const deserializeEffectOf = (text: string) => {
  const jsonObjectTextSchema = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
  return Effect.map(Schema.decodeEffect(jsonObjectTextSchema)(text), (json) =>
    ApiItem.deserialize(Object.assign({ kind: ApiItemKind.Package, canonicalReference: 'fixture!' }, json), contextOf()),
  )
}

const entryNamesOf = (pkg: ApiItem): ReadonlyArray<string> => {
  const entry = pkg.members[0]
  return entry === undefined ? [] : entry.members.map((item) => item.displayName)
}

describe('Formatting the doc model and tsdoc metadata', () => {
  it('Should_DeserialiseTheApiJsonAndListEntryPointItems_When_FormattingTheDocModel', function* ({ expect }) {
    const model = modelOf()
    const decoded = yield* deserializeEffectOf(FrontEnd.formatDocModel({ model }))
    yield* expect({ kind: decoded.kind, names: entryNamesOf(decoded) }).toEqual({
            kind: 'Package',
            names: ['internalValue', 'Nested', 'Widget'],
          })
  })

  it('Should_DropAnInternalItem_When_ReleaseTagsToTrimContainsInternal', function* ({ expect }) {
    const model = modelOf()
    const json = FrontEnd.formatDocModel({ model, releaseTagsToTrim: ['@internal'] })
    yield* expect({
            internal: json.includes('internalValue'),
            widget: json.includes('Widget'),
          }).toEqual({ internal: false, widget: true })
  })

  it('Should_NameTheToolPackageAndVersion_When_FormattingTsdocMetadata', function* ({ expect }) {
    const metadata = FrontEnd.formatTsdocMetadata()
    yield* expect({
            hasTsdocVersion: metadata.includes('0.12'),
            hasToolPackage: metadata.includes('@systemfsoftware/api-extractor'),
          }).toEqual({ hasTsdocVersion: true, hasToolPackage: true })
  })
})
