import { describe } from '@systemfsoftware/vitest'
import { buildModel } from '../build-model.js'
import type { ExtractionFacts } from '../model.js'

const facts: ExtractionFacts = {
  packageName: '@example/small',
  entryPoint: 'index.d.ts',
  entryExports: [{ exportName: 'Example', entityId: 'local:1' }],
  starExportedExternalModulePaths: [],
  typeReferenceDirectives: [],
  libReferenceDirectives: [],
  hasPackageDocumentation: false,
  globalNames: ['Error'],
  entities: [
    {
      id: 'local:1',
      kind: 'local',
      localName: 'Example',
      exportNames: ['Example'],
      references: [],
      declarations: [
        {
          id: 'decl:1',
          kind: 'interface',
          localName: 'Example',
          private: false,
          comment: '/** A small documented interface. */',
          content: [
            { kind: 'text', text: 'interface ' },
            { kind: 'ref', targetId: 'local:1', originalName: 'Example' },
            { kind: 'text', text: ' ' },
            { kind: 'brace', text: '{' },
            { kind: 'text', text: '\n    ' },
            {
              kind: 'child',
              sortable: true,
              synopsis: true,
              separator: '\n',
              declaration: {
                id: 'decl:2',
                kind: 'property',
                localName: 'value',
                private: false,
                content: [{ kind: 'text', text: 'value: string;' }],
              },
            },
            { kind: 'brace', text: '}' },
          ],
        },
      ],
    },
  ],
}

describe('buildModel on one small declaration state', (it) => {
  it('Should_BuildTheDocumentedPublicEntity_When_FactsHaveOneInterface', function* ({ expect }) {
    const model = buildModel(facts)
    const entity = model.entities[0]
    yield* expect(entity?.nameForEmit).toBe('Example')
    yield* expect(entity?.shouldInlineExport).toBe(true)
    yield* expect(entity?.consumable).toBe(true)
    yield* expect(entity?.declarations[0]?.doc.documented).toBe(true)
    yield* expect(entity?.declarations[0]?.doc.effectiveReleaseTag).toBe('public')
  })
})
