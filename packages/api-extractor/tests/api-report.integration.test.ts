import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect, Layer } from 'effect'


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

Feature('Formatting the API report')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'the complete report follows the API Extractor layout',
      Gherkin.Do.pipe(
        Given('a package model with a class, a beta function and a documented value')('model', () => Effect.succeed(modelOf())),
        When('the complete report is formatted')('report', (scope) => Effect.sync(() => FrontEnd.formatApiReport({ model: scope.model, variant: 'complete' }))),
        Then('the bytes are the upstream layout')((scope, expect) =>
          expect(scope.report).toBe(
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
          )),
      ),
    )

    scenario(
      'the public variant omits a beta export',
      Gherkin.Do.pipe(
        Given('a package model with a public class and a beta function')('model', () => Effect.succeed(modelOf())),
        When('the public report is formatted')('report', () => Effect.sync(() => reportOf('public'))),
        Then('the beta function is absent and the header names the public report')((scope, expect) =>
          expect({
            header: scope.report.split('\n')[0],
            beta: scope.report.includes('export declare function beta'),
            classKept: scope.report.includes('export class Foo'),
          }).toEqual({ header: '## Public API Report File for "fixture"', beta: false, classKept: true })),
      ),
    )

    scenario(
      'includeForgottenExports adds the declaration the entry keeps as a local',
      Gherkin.Do.pipe(
        Given('a package model with a local type alias')('model', () => Effect.succeed(modelOf())),
        When('the complete report is formatted with forgotten exports')('report', () =>
          Effect.sync(() => reportOf('complete', { includeForgottenExports: true })),
        ),
        Then('the local alias appears as a declare type')((scope, expect) =>
          expect({ present: scope.report.includes('declare type Hidden = string;') }).toEqual({ present: true })),
      ),
    )

    scenario(
      'a warning routed to a member appears inside its container',
      Gherkin.Do.pipe(
        Given('a package model and a warning for one method')('model', () => Effect.succeed(modelOf())),
        When('the report is formatted with that warning')('report', () =>
          Effect.sync(() => reportOf('complete', { warnings: [{ item: 'Foo.m', text: 'The method is deprecated.' }] })),
        ),
        Then('the warning precedes the method line inside the class')((scope, expect) =>
          expect({
            warningPresent: scope.report.includes('    // Warning: The method is deprecated.'),
            warningBeforeMethod: scope.report.indexOf('// Warning: The method is deprecated.') < scope.report.indexOf('m(): void;'),
          }).toEqual({ warningPresent: true, warningBeforeMethod: true })),
      ),
    )

    scenario(
      'a member warning matches only the qualified member, not a top-level item with the same bare name',
      Gherkin.Do.pipe(
        Given('a model with class Store.get and a top-level function get')('model', () => Effect.succeed(warningCollisionModelOf())),
        When('the report is formatted with a warning for Store.get')('report', (scope) =>
          Effect.sync(() => FrontEnd.formatApiReport({ model: scope.model, variant: 'complete', warnings: [{ item: 'Store.get', text: 'The member is deprecated.' }] })),
        ),
        Then('the warning appears once, indented inside Store, and never above the top-level get')((scope, expect) =>
          expect({
            warningCount: scope.report.split('// Warning: The member is deprecated.').length - 1,
            indented: scope.report.includes('    // Warning: The member is deprecated.'),
            topLevel: scope.report.includes('\n// Warning: The member is deprecated.'),
          }).toEqual({ warningCount: 1, indented: true, topLevel: false })),
      ),
    )

    scenario(
      'class and interface members are sorted by name ignoring a leading underscore',
      Gherkin.Do.pipe(
        Given('a class and an interface whose members are zeta, _private and Alpha')('nothing', () => Effect.void),
        When('the report is formatted')('report', () => Effect.sync(membersReportOf)),
        Then('both containers list Alpha, _private, zeta')((scope, expect) => {
          const positions = ['Alpha', '_private', 'zeta'].map((name) => scope.report.indexOf(`    ${name}:`))
          const counts = ['Alpha', '_private', 'zeta'].map((name) => scope.report.split(`    ${name}:`).length - 1)
          const [alpha, privateMember, zeta] = positions
          return expect({
            ordered: (alpha ?? -1) < (privateMember ?? -1) && (privateMember ?? -1) < (zeta ?? -1),
            twice: counts.every((count) => count === 2),
          }).toEqual({ ordered: true, twice: true })
        }),
      ),
    )

    scenario(
      'a warning routed to the report appears above its declaration',
      Gherkin.Do.pipe(
        Given('a package model and a warning for the value')('model', () => Effect.succeed(modelOf())),
        When('the report is formatted with that warning')('report', () =>
          Effect.sync(() => reportOf('complete', { warnings: [{ item: 'x', text: 'The value is deprecated.' }] })),
        ),
        Then('the warning comment precedes the value tag line')((scope, expect) =>
          expect({
            warningBeforeTag: scope.report.indexOf('// Warning: The value is deprecated.') < scope.report.indexOf('// @public\n', scope.report.indexOf('// Warning:')),
            warningPresent: scope.report.includes('// Warning: The value is deprecated.'),
          }).toEqual({ warningBeforeTag: true, warningPresent: true })),
      ),
    )
  })
