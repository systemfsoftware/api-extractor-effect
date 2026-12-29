import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'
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
          name: 'beta',
          releaseTag: 'beta',
          canonicalReference: 'fixture!beta:function(1)',
          signatures: [{ typeParameters: [], parameters: [], returns: { kind: 'keyword', name: 'void' } }],
        },
        {
          kind: 'variable',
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
  schemaVersion: 4,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [
    {
      path: '.',
      items: [
        {
          kind: 'class',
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
  schemaVersion: 4,
  producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
  package: { name: 'fixture', version: '1.0.0' },
  entryPoints: [
    {
      path: '.',
      items: [
        {
          kind: 'class',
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

describe('Formatting the API report', () => {
  it('Should_VerifyTheCompleteReportFollowsTheAPIExtractorLayout_When_Formatted', function* ({ expect }) {
    const s_model = yield* (Effect.succeed(modelOf()))
    const s_report = yield* (Effect.sync(() => FrontEnd.formatApiReport({ model: s_model, variant: 'complete' })))
    yield* (expect(s_report).toBe(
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
          ))
  })

  it('Should_VerifyThePublicVariantOmitsABetaExport_When_Formatted', function* ({ expect }) {
    yield* (Effect.succeed(modelOf()))
    const s_report = yield* (Effect.sync(() => reportOf('public')))
    yield* (expect({
            header: s_report.split('\n')[0],
            beta: s_report.includes('export declare function beta'),
            classKept: s_report.includes('export class Foo'),
          }).toEqual({ header: '## Public API Report File for "fixture"', beta: false, classKept: true }))
  })

  it('Should_VerifyIncludeForgottenExportsAddsTheDeclarationTheEntryKeepsAsALocal_When_Formatted', function* ({ expect }) {
    yield* (Effect.succeed(modelOf()))
    const s_report = yield* (Effect.sync(() => reportOf('complete', { includeForgottenExports: true })))
    yield* (expect({ present: s_report.includes('declare type Hidden = string;') }).toEqual({ present: true }))
  })

  it('Should_VerifyAWarningRoutedToAMemberAppearsInsideItsContainer_When_Formatted', function* ({ expect }) {
    yield* (Effect.succeed(modelOf()))
    const s_report = yield* (Effect.sync(() => reportOf('complete', { warnings: [{ item: 'Foo.m', text: 'The method is deprecated.' }] })))
    yield* (expect({
            warningPresent: s_report.includes('    // Warning: The method is deprecated.'),
            warningBeforeMethod: s_report.indexOf('// Warning: The method is deprecated.') < s_report.indexOf('m(): void;'),
          }).toEqual({ warningPresent: true, warningBeforeMethod: true }))
  })

  it('Should_VerifyAMemberWarningMatchesOnlyTheQualifiedMemberNotATopLevelItemWithTheSameBareName_When_Formatted', function* ({ expect }) {
    const s_model = yield* (Effect.succeed(warningCollisionModelOf()))
    const s_report = yield* (Effect.sync(() => FrontEnd.formatApiReport({ model: s_model, variant: 'complete', warnings: [{ item: 'Store.get', text: 'The member is deprecated.' }] })))
    yield* (expect({
            warningCount: s_report.split('// Warning: The member is deprecated.').length - 1,
            indented: s_report.includes('    // Warning: The member is deprecated.'),
            topLevel: s_report.includes('\n// Warning: The member is deprecated.'),
          }).toEqual({ warningCount: 1, indented: true, topLevel: false }))
  })

  it('Should_VerifyClassAndInterfaceMembersAreSortedByNameIgnoringALeadingUnderscore_When_Formatted', function* ({ expect }) {
    yield* (Effect.void)
    const s_report = yield* (Effect.sync(membersReportOf))
    yield* (() => {
          const positions = ['Alpha', '_private', 'zeta'].map((name) => s_report.indexOf(`    ${name}:`))
          const counts = ['Alpha', '_private', 'zeta'].map((name) => s_report.split(`    ${name}:`).length - 1)
          const [alpha, privateMember, zeta] = positions
          return expect({
            ordered: (alpha ?? -1) < (privateMember ?? -1) && (privateMember ?? -1) < (zeta ?? -1),
            twice: counts.every((count) => count === 2),
          }).toEqual({ ordered: true, twice: true })
        })()
  })

  it('Should_VerifyAWarningRoutedToTheReportAppearsAboveItsDeclaration_When_Formatted', function* ({ expect }) {
    yield* (Effect.succeed(modelOf()))
    const s_report = yield* (Effect.sync(() => reportOf('complete', { warnings: [{ item: 'x', text: 'The value is deprecated.' }] })))
    yield* (expect({
            warningBeforeTag: s_report.indexOf('// Warning: The value is deprecated.') < s_report.indexOf('// @public\n', s_report.indexOf('// Warning:')),
            warningPresent: s_report.includes('// Warning: The value is deprecated.'),
          }).toEqual({ warningBeforeTag: true, warningPresent: true }))
  })
})
