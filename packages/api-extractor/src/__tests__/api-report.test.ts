import { describe } from '@systemfsoftware/vitest'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'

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
          name: 'Foo',
          abstract: false,
          releaseTag: 'public',
          canonicalReference: 'fixture!Foo:class',
          typeParameters: [],
          extends: [],
          implements: [],
          members: [
            {
              kind: 'method',
              name: 'm',
              optional: false,
              canonicalReference: 'fixture!Foo#m:member',
              releaseTag: 'none',
              signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'void' } }],
            },
          ],
        },
        {
          kind: 'function',
          anchor: null,
          stability: null,
          name: 'beta',
          releaseTag: 'beta',
          canonicalReference: 'fixture!beta:function(1)',
          signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'void' } }],
        },
        {
          kind: 'variable',
          anchor: null,
          stability: null,
          name: 'x',
          constant: true,
          releaseTag: 'public',
          canonicalReference: 'fixture!x:var',
          docs: { summary: ['A number.'], remarks: [], params: [], returns: [], deprecated: [] },
          type: { kind: 'keyword', name: 'number' },
        },
      ],
      locals: [
        {
          kind: 'typeAlias',
          anchor: null,
          stability: null,
          name: 'Hidden',
          releaseTag: 'none',
          typeParameters: [],
          type: { kind: 'keyword', name: 'string' },
        },
      ],
    },
  ],
})

const membersModelOf = (): ApiModel.ApiModel => ({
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
          name: 'Ordered',
          abstract: false,
          releaseTag: 'public',
          canonicalReference: 'fixture!Ordered:class',
          typeParameters: [],
          extends: [],
          implements: [],
          members: [
            { kind: 'property', name: 'zeta', optional: false, readonly: false, releaseTag: 'public', type: { kind: 'keyword', name: 'string' } },
            { kind: 'property', name: '_private', optional: false, readonly: false, releaseTag: 'public', type: { kind: 'keyword', name: 'number' } },
            { kind: 'property', name: 'Alpha', optional: false, readonly: false, releaseTag: 'public', type: { kind: 'keyword', name: 'boolean' } },
          ],
        },
        {
          kind: 'interface',
          anchor: null,
          stability: null,
          name: 'Members',
          releaseTag: 'public',
          canonicalReference: 'fixture!Members:interface',
          typeParameters: [],
          extends: [],
          members: [
            { kind: 'property', name: 'zeta', optional: false, readonly: false, releaseTag: 'public', type: { kind: 'keyword', name: 'string' } },
            { kind: 'property', name: '_private', optional: false, readonly: false, releaseTag: 'public', type: { kind: 'keyword', name: 'number' } },
            { kind: 'property', name: 'Alpha', optional: false, readonly: false, releaseTag: 'public', type: { kind: 'keyword', name: 'boolean' } },
          ],
        },
      ],
      locals: [],
    },
  ],
})

const membersReportOf = (): string => FrontEnd.formatApiReport({ model: membersModelOf(), variant: 'complete' })

const warningCollisionModelOf = (): ApiModel.ApiModel => ({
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
          name: 'Store',
          abstract: false,
          releaseTag: 'public',
          canonicalReference: 'fixture!Store:class',
          typeParameters: [],
          extends: [],
          implements: [],
          members: [
            {
              kind: 'method',
              name: 'get',
              optional: false,
              canonicalReference: 'fixture!Store#get:member',
              releaseTag: 'none',
              signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'void' } }],
            },
          ],
        },
        {
          kind: 'function',
          anchor: null,
          stability: null,
          name: 'get',
          releaseTag: 'public',
          canonicalReference: 'fixture!get:function',
          signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'void' } }],
        },
      ],
      locals: [],
    },
  ],
})

const reportOf = (variant: FrontEnd.ReportVariant, extra: { readonly includeForgottenExports?: boolean; readonly warnings?: ReadonlyArray<{ readonly item: string; readonly text: string }> } = {}) =>
  FrontEnd.formatApiReport({ model: modelOf(), variant, ...extra })

describe('Formatting the API report', (it) => {
  it('Should_FollowUpstreamLayout_When_CompleteReportFormatted', function* ({ expect }) {
    const model = modelOf()
    const report = yield* Effect.sync(() => FrontEnd.formatApiReport({ model, variant: 'complete' }))
    yield* expect(report).toBe(
      [
        '## API Report File for "fixture"',
        '',
        '> Do not edit this file. It is a report generated by [API Extractor](https://api-extractor.com/).',
        '',
        '```ts',
        '',
        '// @beta (undocumented)',
        'export function beta(): void;',
        '',
        '// @public (undocumented)',
        'export class Foo {',
        '    // (undocumented)',
        '    m(): void;',
        '}',
        '',
        '// @public',
        'export const x: number;',
        '',
        '// (No @packageDocumentation comment for this package)',
        '',
        '```',
        '',
      ].join('\n'),
    )
  })

  it('Should_OmitBetaExport_When_PublicVariantFormatted', function* ({ expect }) {
    const report = yield* Effect.sync(() => reportOf('public'))
    yield* expect({
      header: report.split('\n')[0],
      beta: report.includes('export declare function beta'),
      classKept: report.includes('export class Foo'),
    }).toEqual({ header: '## Public API Report File for "fixture"', beta: false, classKept: true })
  })

  it('Should_AddForgottenDeclaration_When_IncludeForgottenExportsSet', function* ({ expect }) {
    const report = yield* Effect.sync(() => reportOf('complete', { includeForgottenExports: true }))
    yield* expect({ present: report.includes('declare type Hidden = string;') }).toEqual({ present: true })
  })

  it('Should_PlaceWarningInContainer_When_WarningRoutedToMember', function* ({ expect }) {
    const report = yield* Effect.sync(() => reportOf('complete', { warnings: [{ item: 'Foo.m', text: 'The method is deprecated.' }] }))
    yield* expect({
      warningPresent: report.includes('    // Warning: The method is deprecated.'),
      warningBeforeMethod: report.indexOf('// Warning: The method is deprecated.') < report.indexOf('m(): void;'),
    }).toEqual({ warningPresent: true, warningBeforeMethod: true })
  })

  it('Should_MatchQualifiedMemberOnly_When_WarningRoutedToMember', function* ({ expect }) {
    const report = yield* Effect.sync(() =>
      FrontEnd.formatApiReport({ model: warningCollisionModelOf(), variant: 'complete', warnings: [{ item: 'Store.get', text: 'The member is deprecated.' }] }),
    )
    yield* expect({
      warningCount: report.split('// Warning: The member is deprecated.').length - 1,
      indented: report.includes('    // Warning: The member is deprecated.'),
      topLevel: report.includes('\n// Warning: The member is deprecated.'),
    }).toEqual({ warningCount: 1, indented: true, topLevel: false })
  })

  it('Should_SortMembersByName_When_MembersAreZetaPrivateAlpha', function* ({ expect }) {
    const report = yield* Effect.sync(membersReportOf)
    const positions = ['Alpha', '_private', 'zeta'].map((name) => report.indexOf(`    ${name}:`))
    const counts = ['Alpha', '_private', 'zeta'].map((name) => report.split(`    ${name}:`).length - 1)
    yield* expect({ sorted: [...positions].sort((a, b) => a - b), counts }).toEqual({ sorted: positions, counts: [2, 2, 2] })
  })

  it('Should_PlaceWarningAboveDeclaration_When_WarningRoutedToValue', function* ({ expect }) {
    const report = yield* Effect.sync(() => reportOf('complete', { warnings: [{ item: 'x', text: 'The value is deprecated.' }] }))
    yield* expect({
      warningBeforeTag: report.indexOf('// Warning: The value is deprecated.') < report.indexOf('// @public\n', report.indexOf('// Warning:')),
      warningPresent: report.includes('// Warning: The value is deprecated.'),
    }).toEqual({ warningBeforeTag: true, warningPresent: true })
  })
})
