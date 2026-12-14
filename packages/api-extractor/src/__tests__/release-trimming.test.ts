import { layer } from '@systemfsoftware/vitest'
import { ApiModel, FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'

const node = (tag: FrontEnd.TrimTag, entries: ReadonlyArray<readonly [string, FrontEnd.TagNode]> = []): FrontEnd.TagNode => ({
  tag,
  members: new Map(entries),
})

const trimmedTextOf = (bundle: string, tags: FrontEnd.TagTree) => (variant: FrontEnd.RollupVariantName) =>
  Effect.gen(function* () {
    const parser = yield* FrontEnd.DeclarationParser
    const parsed = yield* parser.parse('bundle.d.ts', bundle)
    return FrontEnd.trimBundle({ text: bundle, statements: parsed.program.body, comments: parsed.comments, tags, variant })
  })

const ALIAS_BUNDLE = [
  'declare function impl(): string;',
  'export { impl as publicFn };',
  'declare function shown(): string;',
  'declare function secret(): string;',
  'export { shown as Shown, secret as Secret };',
  'export { foo as bar } from "./x.js";',
  'export { baz as qux } from "./y.js";',
  '',
].join('\n')

const ALIAS_TAGS: FrontEnd.TagTree = new Map<string, FrontEnd.TagNode>([
  ['impl', node('@internal')],
  ['publicFn', node('@public')],
  ['Shown', node('@public')],
  ['Secret', node('@internal')],
  ['bar', node('@public')],
  ['qux', node('@internal')],
])

const NESTED_BUNDLE = [
  'export declare namespace Outer {',
  '    /** @internal */ function foo(): string;',
  '    function h(): string;',
  '    export namespace Inner {',
  '        export { h as use };',
  '        /** @public */ function foo(): number;',
  '        export { foo as fooAlias };',
  '    }',
  '}',
  '',
].join('\n')

const NESTED_TAGS: FrontEnd.TagTree = new Map<string, FrontEnd.TagNode>([
  ['Outer', node('@public', [['foo', node('@internal')], ['h', node('@public')], ['Inner', node('@public', [['use', node('@public')], ['foo', node('@public')], ['fooAlias', node('@public')]])]])],
])

const tagMapModelOf = (): ApiModel.ApiModel => ({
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
        { kind: 'variable', name: 'a', constant: true, releaseTag: 'public', type: { kind: 'keyword', name: 'string' }, anchor: null, stability: null },
        {
          kind: 'namespace',
          anchor: null,
          stability: null,
          name: 'N',
          releaseTag: 'public',
          items: [],
        },
      ],
      locals: [],
    },
  ],
})

layer(FrontEnd.declarationParserLayer)('Trimming a declaration bundle by release tag', (it) => {
  it('Should_RecordNamespaceMemberTags_When_TagMapCollected', function* ({ expect }) {
    const tags = yield* Effect.sync(() => FrontEnd.tagMapOf(tagMapModelOf()))
    yield* expect(tags.get('a')).toEqual('@public')
  })

  it('Should_KeepAliasByExportedName_When_PublicVariantTrimmed', function* ({ expect }) {
    const trimmed = yield* trimmedTextOf(ALIAS_BUNDLE, ALIAS_TAGS)('public')
    yield* expect({
      keepsInternalTarget: trimmed.code.includes('declare function impl'),
      rendersPublicAlias: trimmed.code.includes('impl as publicFn'),
      rendersMixedAlias: trimmed.code.includes('shown as Shown'),
      dropsInternalDeclaration: trimmed.code.includes('declare function secret'),
      dropsInternalAlias: trimmed.code.includes('Secret'),
      keepsModuleReExport: trimmed.code.includes('foo as bar'),
      dropsInternalModuleReExport: trimmed.code.includes('qux'),
    }).toEqual({
      keepsInternalTarget: true,
      rendersPublicAlias: true,
      rendersMixedAlias: true,
      dropsInternalDeclaration: false,
      dropsInternalAlias: false,
      keepsModuleReExport: true,
      dropsInternalModuleReExport: false,
    })
  })

  it('Should_KeepEnclosingAndInnerDeclarations_When_PublicVariantTrimmed', function* ({ expect }) {
    const trimmed = yield* trimmedTextOf(NESTED_BUNDLE, NESTED_TAGS)('public')
    yield* expect({
      keepsEnclosingTarget: trimmed.code.includes('function h'),
      rendersEnclosingReExport: trimmed.code.includes('h as use'),
      rendersInnerDeclaration: trimmed.code.includes('foo(): number'),
      rendersInnerAlias: trimmed.code.includes('foo as fooAlias'),
    }).toEqual({ keepsEnclosingTarget: true, rendersEnclosingReExport: true, rendersInnerDeclaration: true, rendersInnerAlias: true })
  })
})
