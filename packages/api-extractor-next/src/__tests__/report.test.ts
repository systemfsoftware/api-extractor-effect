import { describe } from '@systemfsoftware/vitest'
import { buildModel } from '../build-model.js'
import type { ExtractionFacts } from '../model.js'
import { formatApiReport } from '../report.js'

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
            { kind: 'ref', entityId: 'local:1', originalName: 'Example' },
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

const witnessFacts: ExtractionFacts = {
  packageName: '@example/witness',
  entryPoint: 'index.d.ts',
  entryExports: [{ exportName: 'Witness', entityId: 'local:1' }],
  starExportedExternalModulePaths: [],
  typeReferenceDirectives: [],
  libReferenceDirectives: [],
  hasPackageDocumentation: false,
  globalNames: ['Error'],
  entities: [
    {
      id: 'local:1',
      kind: 'local',
      localName: 'Witness',
      exportNames: ['Witness'],
      references: [],
      declarations: [
        {
          id: 'decl:interface',
          kind: 'interface',
          localName: 'Witness',
          private: false,
          content: [
            { kind: 'text', text: 'interface ' },
            { kind: 'ref', entityId: 'local:1', originalName: 'Witness' },
            { kind: 'text', text: ' ' },
            { kind: 'brace', text: '{' },
            { kind: 'text', text: '\n    ' },
            {
              kind: 'child',
              sortable: true,
              synopsis: false,
              separator: '\n',
              declaration: {
                id: 'decl:property',
                kind: 'property',
                localName: '[witnessTag]',
                private: false,
                content: [{ kind: 'text', text: 'readonly [witnessTag]: string;' }],
              },
            },
            { kind: 'brace', text: '}' },
          ],
        },
        {
          id: 'decl:const',
          kind: 'variable',
          localName: 'Witness',
          private: false,
          content: [
            { kind: 'text', text: 'const ' },
            { kind: 'ref', entityId: 'local:1', originalName: 'Witness' },
            { kind: 'text', text: ': { begin: string; };' },
          ],
        },
      ],
    },
  ],
}

const globalFunctionFacts = (globalNames: ReadonlyArray<string>): ExtractionFacts => ({
  packageName: '@example/globals',
  entryPoint: 'index.d.ts',
  entryExports: [
    { exportName: 'Function', entityId: 'local:1' },
    { exportName: 'UsesBuiltin', entityId: 'local:2' },
  ],
  starExportedExternalModulePaths: [],
  typeReferenceDirectives: [],
  libReferenceDirectives: [],
  hasPackageDocumentation: false,
  globalNames,
  entities: [
    {
      id: 'local:1',
      kind: 'local',
      localName: 'Function',
      exportNames: ['Function'],
      references: [],
      declarations: [
        {
          id: 'decl:function',
          kind: 'typeAlias',
          localName: 'Function',
          private: false,
          content: [
            { kind: 'text', text: 'type ' },
            { kind: 'ref', entityId: 'local:1', originalName: 'Function' },
            { kind: 'text', text: ' = string;' },
          ],
        },
      ],
    },
    {
      id: 'local:2',
      kind: 'local',
      localName: 'UsesBuiltin',
      exportNames: ['UsesBuiltin'],
      references: [],
      declarations: [
        {
          id: 'decl:uses',
          kind: 'typeAlias',
          localName: 'UsesBuiltin',
          private: false,
          content: [{ kind: 'text', text: 'type UsesBuiltin = Function;' }],
        },
      ],
    },
  ],
})

describe('formatApiReport on one small declaration state', (it) => {
  it('Should_RenderTheWholeReport_When_ModelHasOneInterface', function* ({ expect }) {
    const report = formatApiReport(buildModel(facts))
    yield* expect(report).toBe(
      [
        '## API Report File for "@example/small"',
        '',
        '> Do not edit this file. It is a report generated by [API Extractor](https://api-extractor.com/).',
        '',
        '```ts',
        '',
        '// @public',
        'export interface Example {',
        '    // (undocumented)',
        '    value: string;',
        '}',
        '',
        '// (No @packageDocumentation comment for this package)',
        '',
        '```',
        '',
      ].join('\n'),
    )
  })
})

describe('formatApiReport on repeated and global names', (it) => {
  it('Should_RenderInterfaceAndConst_When_OneSymbolHasBoth', function* ({ expect }) {
    const report = formatApiReport(buildModel(witnessFacts))
    const interfaceIndex = report.indexOf('export interface Witness')
    const constIndex = report.indexOf('export const Witness')
    yield* expect({
      hasInterface: interfaceIndex >= 0,
      hasConst: constIndex >= 0,
      interfaceBeforeConst: interfaceIndex >= 0 && constIndex > interfaceIndex,
    }).toEqual({ hasInterface: true, hasConst: true, interfaceBeforeConst: true })
  })

  it('Should_RenameExportedFunction_When_ReportRefersToGlobalFunction', function* ({ expect }) {
    const report = formatApiReport(buildModel(globalFunctionFacts(['Function'])))
    yield* expect({
      declaration: report.includes('type Function_2 = string;'),
      exportLine: report.includes('export { Function_2 as Function }'),
      globalUse: report.includes('type UsesBuiltin = Function;'),
    }).toEqual({ declaration: true, exportLine: true, globalUse: true })
  })

  it('Should_KeepExportedFunction_When_ReportDoesNotReferToGlobalFunction', function* ({ expect }) {
    const report = formatApiReport(buildModel(globalFunctionFacts([])))
    yield* expect({
      declaration: report.includes('export type Function = string;'),
      renamed: report.includes('Function_2'),
      globalUse: report.includes('type UsesBuiltin = Function;'),
    }).toEqual({ declaration: true, renamed: false, globalUse: true })
  })
})
