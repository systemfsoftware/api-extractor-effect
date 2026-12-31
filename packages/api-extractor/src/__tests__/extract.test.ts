import { NodeServices } from '@effect/platform-node'
import { describe } from '@systemfsoftware/vitest'
import { Effect, FileSystem, Path } from 'effect'
import type { CompilerFailure } from '../errors.schema.js'
import { extractOutputs, extractReport, type ExtractReportRequest } from '../mod.js'

const tsconfig = `{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "target": "ESNext",
    "strict": true,
    "noEmit": true
  },
  "files": ["index.ts"]
}
`

const writeProjectFile = (
  fileSystem: FileSystem.FileSystem, path: Path.Path, projectFolder: string, file: string, text: string,
) =>
  Effect.gen(function* () {
    const target = path.join(projectFolder, file)
    yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true })
    yield* fileSystem.writeFileString(target, text)
  })

const requestOf = (
  entryText: string, files: ReadonlyArray<readonly [string, string]> = [],
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const projectFolder = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'api-extractor-next-' })
    const projectFiles: ReadonlyArray<readonly [string, string]> = [
      ['tsconfig.json', tsconfig], ['index.ts', entryText], ...files,
    ]
    yield* Effect.forEach(projectFiles, ([file, text]) => writeProjectFile(fileSystem, path, projectFolder, file, text))
    return {
      projectFolder,
      entryPoint: 'index.ts',
      tsconfigFilePath: 'tsconfig.json',
      packageName: '@example/extract-error',
    } satisfies ExtractReportRequest
  })

const reportOf = (entryText: string, files?: ReadonlyArray<readonly [string, string]>) =>
  requestOf(entryText, files).pipe(
    Effect.flatMap((request) => extractReport(request)),
    Effect.map((result) => result.reportText),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

const errorOf = (entryText: string, files?: ReadonlyArray<readonly [string, string]>) =>
  requestOf(entryText, files).pipe(
    Effect.flatMap((request) => Effect.flip(extractReport(request))),
    Effect.map((error): CompilerFailure => error),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

const externalPackageFiles: ReadonlyArray<readonly [string, string]> = [
  ['node_modules/external-pkg/package.json', '{"name":"external-pkg","version":"1.0.0","types":"index.d.ts"}'],
  ['node_modules/external-pkg/index.d.ts', 'export interface ExternalThing { readonly value: string }\n'],
]

const dtsTsconfig = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true,
    "resolveJsonModule": true
  }
}
`

const dtsRequestOf = (
  entryText: string, files: ReadonlyArray<readonly [string, string]> = [],
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const projectFolder = yield* fileSystem.makeTempDirectoryScoped({ prefix: 'api-extractor-next-missing-' })
    const projectFiles: ReadonlyArray<readonly [string, string]> = [
      ['tsconfig.json', dtsTsconfig],
      ['package.json', '{"name":"@example/missing-export","version":"1.0.0","types":"./index.d.ts"}'],
      ['index.d.ts', entryText],
      ...files,
    ]
    yield* Effect.forEach(projectFiles, ([file, text]) => writeProjectFile(fileSystem, path, projectFolder, file, text))
    return {
      projectFolder,
      entryPoint: 'index.d.ts',
      tsconfigFilePath: 'tsconfig.json',
      packageName: '@example/missing-export',
    } satisfies ExtractReportRequest
  })

const dtsOutputsOf = (entryText: string, files?: ReadonlyArray<readonly [string, string]>) =>
  dtsRequestOf(entryText, files).pipe(
    Effect.flatMap((request) => extractOutputs(request)),
    Effect.map((result) => ({ report: result.reportText, rollup: result.rollups.untrimmed })),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

const dtsErrorOf = (entryText: string, files?: ReadonlyArray<readonly [string, string]>) =>
  dtsRequestOf(entryText, files).pipe(
    Effect.flatMap((request) => Effect.flip(extractOutputs(request))),
    Effect.map((error): CompilerFailure => error),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

const dtsReportOf = (
  entryText: string, files?: ReadonlyArray<readonly [string, string]>,
) =>
  dtsRequestOf(entryText, files).pipe(
    Effect.flatMap((request) => extractReport(request)),
    Effect.map((result) => result.reportText),
    Effect.scoped,
    Effect.provide(NodeServices.layer),
  )

describe('extractOutputs on import meaning', (it) => {
  it('Should_KeepTypeofAndStarImport_When_ImportTypeHasNoMember', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "/** @public */\nexport type A = typeof import('foo');\n/** @public */\nexport type B = keyof typeof import('foo');\n",
      [['foo.d.ts', "declare module 'foo' { export class FooClass { x: 1 } }\n"]],
    )
    yield* expect({
      reportStar: report.includes("import * as foo from 'foo';"),
      reportTypeof: report.includes('export type A = typeof foo;'),
      reportKeyof: report.includes('export type B = keyof typeof foo;'),
      noNamedImport: !report.includes("import type { foo } from 'foo';"),
      rollupTypeof: rollup.includes('export declare type A = typeof foo;'),
      rollupKeyof: rollup.includes('export declare type B = keyof typeof foo;'),
    }).toEqual({
      reportStar: true, reportTypeof: true, reportKeyof: true, noNamedImport: true,
      rollupTypeof: true, rollupKeyof: true,
    })
  })

  it('Should_KeepExternalImportAttributesInline_When_ImportTypeHasAttributes', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "/** @public */\nexport type A = typeof import('foo', { with: { type: 'json' } });\n",
      [['foo.d.ts', "declare module 'foo' { export class FooClass { x: 1 } }\n"]],
    )
    const external = "typeof import('foo', { with: { type: 'json' } })"
    yield* expect({
      reportExternal: report.includes(external),
      rollupExternal: rollup.includes(external),
      noSyntheticImport: !report.includes("import type { foo } from 'foo';"),
    }).toEqual({ reportExternal: true, rollupExternal: true, noSyntheticImport: true })
  })

  it('Should_FailWithUnwritableDeclaration_When_RelativeImportTypeHasAttributes', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "/** @public */\nexport type B = typeof import('./data.json', { with: { type: 'json' } });\n",
      [['data.json', '{"a": 1}\n']],
    )
    yield* expect(error).toMatchObject({
      _tag: 'UnwritableDeclaration',
      declaration: 'B',
      reason: 'an import type with attributes of the relative module "./data.json" cannot be written without a relative module specifier',
    })
  })

  it('Should_FailWithUnwritableDeclaration_When_OutputWouldHoldRelativeModuleSpecifier', function* ({ expect }) {
    const error = yield* dtsErrorOf("export * from '../outside.js'\n")
    yield* expect(error).toMatchObject({
      _tag: 'UnwritableDeclaration',
      declaration: "export * from '../outside.js'",
    })
  })

  it('Should_WriteLocalImportTypeAsExportedMember_When_TargetMemberIsExported', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      [
        '/** @public */',
        "export type T = { a: typeof import('./lib.js'); b: import('./lib.js').L }",
        "export * as lib from './lib.js'",
        "export { L as LocalL } from './lib.js'",
        '',
      ].join('\n'),
      [['lib.d.ts', 'export declare const v: 1\nexport interface L { l: 1 }\n']],
    )
    const text = `${report}\n${rollup}`
    yield* expect({
      namespace: text.includes('declare namespace lib'),
      typeofUse: text.includes('export declare type T = { a: typeof lib; b: LocalL }'),
      singleQuotedRelative: text.includes("'./lib.js'"),
      doubleQuotedRelative: text.includes('"./lib.js"'),
    }).toEqual({ namespace: true, typeofUse: true, singleQuotedRelative: false, doubleQuotedRelative: false })
  })

  it('Should_WriteExportedMemberByName_When_ModuleObjectIsNotExported', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "import * as lib from './lib.js'\nexport { H } from './lib.js'\nexport type T = { a: lib.H }\n",
      [['lib.d.ts', 'export interface H { h: 1 }\nexport interface Secret { s: 1 }\n']],
    )
    const text = `${report}\n${rollup}`
    yield* expect({
      reportType: report.includes('export type T = { a: H }'),
      rollupType: rollup.includes('export declare type T = { a: H }'),
      noNamespace: !text.includes('namespace lib'),
      noSecret: !text.includes('Secret'),
    }).toEqual({ reportType: true, rollupType: true, noNamespace: true, noSecret: true })
  })

  it('Should_WriteExportedMemberByName_When_ModuleObjectHadCommentBeforeDot', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "import * as lib from './lib.js'\nexport { H } from './lib.js'\nexport type T = lib /* a.b */ . H\nexport type U = lib\n  .H\n",
      [['lib.d.ts', 'export interface H { h: 1 }\n']],
    )
    yield* expect({
      reportType: report.includes('export type T = H'),
      reportMultiline: report.includes('export type U = H'),
      rollupType: rollup.includes('export declare type T = H'),
      rollupMultiline: rollup.includes('export declare type U = H'),
      reportNoCommentDot: !report.includes('. H'),
      rollupNoCommentDot: !rollup.includes('. H'),
    }).toEqual({
      reportType: true,
      reportMultiline: true,
      rollupType: true,
      rollupMultiline: true,
      reportNoCommentDot: true,
      rollupNoCommentDot: true,
    })
  })

  it('Should_WriteExportedMemberByName_When_NestedImportTypeMemberIsExported', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "export { H } from './inner.js'\nexport type T = { a: import('./lib.js').ns.H }\n",
      [
        ['lib.d.ts', "export * as ns from './inner.js'\n"],
        ['inner.d.ts', 'export interface H { h: 1 }\n'],
      ],
    )
    const text = `${report}\n${rollup}`
    yield* expect({
      reportType: report.includes('export type T = { a: H }'),
      rollupType: rollup.includes('export declare type T = { a: H }'),
      noNamespace: !text.includes('namespace ns'),
    }).toEqual({ reportType: true, rollupType: true, noNamespace: true })
  })

  it('Should_WriteExportedMemberByName_When_TypeofModuleMemberIsExported', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "import * as lib from './lib.js'\nexport { v } from './lib.js'\nexport type T = { a: typeof lib.v }\n",
      [['lib.d.ts', 'export declare const v: 1\n']],
    )
    const text = `${report}\n${rollup}`
    yield* expect({
      reportType: report.includes('export type T = { a: typeof v }'),
      rollupType: rollup.includes('export declare type T = { a: typeof v }'),
      noNamespace: !text.includes('namespace lib'),
    }).toEqual({ reportType: true, rollupType: true, noNamespace: true })
  })

  it('Should_KeepModuleObjectMember_When_EntryExportsModuleObject', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      "import * as lib from './lib.js'\nexport { lib }\nexport type T = { a: lib.H }\n",
      [['lib.d.ts', 'export interface H { h: 1 }\n']],
    )
    yield* expect({
      reportType: report.includes('export type T = { a: lib.H }'),
      rollupType: rollup.includes('export declare type T = { a: lib.H }'),
      reportNamespace: report.includes('declare namespace lib'),
      rollupNamespace: rollup.includes('export declare namespace lib'),
    }).toEqual({ reportType: true, rollupType: true, reportNamespace: true, rollupNamespace: true })
  })

  it('Should_FailWithMissingExport_When_HeritageUsesUnexportedModuleMember', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "import * as lib from './lib.js'\nexport declare class C extends lib.B {}\nexport {}\n",
      [['lib.d.ts', 'export declare class B { b: 1 }\n']],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'B',
      declaration: 'C',
      missing: expect.arrayContaining([
        expect.objectContaining({
          typeName: 'B',
          sourceFile: 'lib.d.ts',
          declarationFile: 'index.d.ts',
        }),
      ]),
    })
  })

  it('Should_FailWithMissingExport_When_AugmentationNamesUnexportedType', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "import type { Hidden } from './hidden.js'\n/** @public */\nexport interface Widget { size: number }\ndeclare global {\n  interface Window {\n    hidden: Hidden;\n  }\n}\n",
      [['hidden.d.ts', 'export interface Hidden { value: string }\n']],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Hidden',
      declaration: 'Window.hidden',
      missing: expect.arrayContaining([
        expect.objectContaining({
          typeName: 'Hidden',
          sourceFile: 'hidden.d.ts',
          declarationFile: 'index.d.ts',
        }),
      ]),
    })
  })

  it('Should_FailWithMissingExport_When_LocalImportTypeMemberIsNotExported', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "/** @public */\nexport type T = { b: import('./lib.js').L }\n",
      [['lib.d.ts', 'export interface L { l: 1 }\n']],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'L',
      declaration: 'T.b',
    })
  })

  it('Should_FailWithMissingExport_When_LocalImportTypeNestedMemberIsNotExported', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "/** @public */\nexport type T = { a: import('./lib.js').ns.H }\nexport {}\n",
      [
        ['lib.d.ts', "export * as ns from './inner.js'\n"],
        ['inner.d.ts', 'export interface H { h: 1 }\n'],
      ],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'H',
      declaration: 'T.a',
    })
  })

  it('Should_FailWithMissingExport_When_IdentifierModuleMemberNestedIsNotExported', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "import * as lib from './lib.js'\nexport type T = { a: lib.ns.H }\nexport {}\n",
      [
        ['lib.d.ts', "export * as ns from './inner.js'\n"],
        ['inner.d.ts', 'export interface H { h: 1 }\n'],
      ],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'H',
      declaration: 'T.a',
    })
  })

  it('Should_FailWithMissingExport_When_TypeofModuleObjectIsNotExported', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "import * as lib from './lib.js'\nexport type T = { a: typeof lib }\nexport {}\n",
      [['lib.d.ts', 'export declare const v: 1\n']],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'lib',
      declaration: 'T.a',
      message:
        'The public API reaches type "lib" through declaration "T.a" in entry point "index.d.ts", but the entry point does not export it. Add `export * as lib from \'./lib.js\'` to the entry point.',
    })
  })

  it('Should_FailWithMissingExport_When_TypeofImportTypeModuleIsNotExported', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "/** @public */\nexport type T = { a: typeof import('./lib.js') }\nexport {}\n",
      [['lib.d.ts', 'export declare const v: 1\n']],
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'lib',
      declaration: 'T.a',
      message:
        'The public API reaches type "lib" through declaration "T.a" in entry point "index.d.ts", but the entry point does not export it. Add `export * as lib from \'./lib.js\'` to the entry point.',
    })
  })

  it('Should_FailWithUnwritableDeclaration_When_ExportedImportAliasCannotBeWritten', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      "import * as foo from 'foo';\nexport import In = foo.Deep.In;\n/** @public */\nexport type T = { a: In };\n",
      [['foo.d.ts', "declare module 'foo' { export namespace Deep { export interface In { d: 1 } } }\n"]],
    )
    yield* expect(error).toMatchObject({
      _tag: 'UnwritableDeclaration',
      declaration: 'In',
      reason: 'an exported import alias is not supported; write it as `export type In = foo.Deep.In`',
    })
  })

  it('Should_RenameImportOnce_When_TypeParamInferMappedAndParamShadowIt', function* ({ expect }) {
    const entry = [
      '/** @public */',
      "export interface TypeParam<FooClass> { p: import('foo').FooClass }",
      '/** @public */',
      "export type Infer<T> = T extends infer FooClass ? import('foo').FooClass : never",
      '/** @public */',
      "export type Mapped<T> = { [FooClass in keyof T]: import('foo').FooClass }",
      '/** @public */',
      "export declare function fnParam(FooClass: number): typeof import('foo').FooClass",
      '',
    ].join('\n')
    const files = [['foo.d.ts', "declare module 'foo' { export class FooClass { x: 1 } }\n"] as const] as const
    const { report, rollup } = yield* dtsOutputsOf(entry, files)
    const text = `${report}\n${rollup}`
    yield* expect({
      renamedImport: text.split("import { FooClass as FooClass_2 } from 'foo';").length - 1 >= 2,
      noOriginalImport: !text.includes("import { FooClass } from 'foo';"),
      typeParamUse: text.includes('p: FooClass_2'),
      inferUse: text.includes('T extends infer FooClass ? FooClass_2 : never'),
      mappedUse: text.includes('[FooClass in keyof T]: FooClass_2'),
      paramUse: text.includes('fnParam(FooClass: number): typeof FooClass_2'),
    }).toEqual({
      renamedImport: true, noOriginalImport: true, typeParamUse: true,
      inferUse: true, mappedUse: true, paramUse: true,
    })
  })

  it('Should_RenameExportedAlias_When_NestedConditionalInferBindsInOuterCheck', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      [
        "import { Real } from './lib.js'",
        'export { Real as X }',
        'export type T<A, B> = A extends (B extends 1 ? infer X : never) ? [X, Real] : never',
        '',
      ].join('\n'),
      [['lib.d.ts', 'export interface Real { r: 1 }\nexport interface Other { X: 1 }\n']],
    )
    yield* expect({
      reportType: report.includes('export type T<A, B> = A extends (B extends 1 ? infer X : never) ? [X, X_2] : never'),
      rollupType: rollup.includes('export declare type T<A, B> = A extends (B extends 1 ? infer X : never) ? [X, X_2] : never'),
      reportAlias: report.includes('export { X_2 as X }'),
      rollupAlias: rollup.includes('export { X_2 as X };'),
    }).toEqual({ reportType: true, rollupType: true, reportAlias: true, rollupAlias: true })
  })

  it('Should_KeepExportedAliasFree_When_InferIsInNestedConditionalExtends', function* ({ expect }) {
    const { report, rollup } = yield* dtsOutputsOf(
      [
        "import { Real } from './lib.js'",
        'export { Real as X }',
        'export type T<A, B> = A extends (B extends infer X ? never : B) ? Real : never',
        '',
      ].join('\n'),
      [['lib.d.ts', 'export interface Real { r: 1 }\nexport interface Other { X: 1 }\n']],
    )
    const text = `${report}\n${rollup}`
    yield* expect({
      reportType: report.includes('export type T<A, B> = A extends (B extends infer X ? never : B) ? X : never'),
      rollupType: rollup.includes('export declare type T<A, B> = A extends (B extends infer X ? never : B) ? X : never'),
      noRenamed: !text.includes('X_2'),
    }).toEqual({ reportType: true, rollupType: true, noRenamed: true })
  })

  it('Should_RenameAliasedImport_When_TypeParamShadowsItTwoLevelsDeep', function* ({ expect }) {
    const entry = [
      "import { Action as ReduxAction } from 'redux';",
      '/** @public */',
      'export interface Uses { a: ReduxAction }',
      '/** @public */',
      "export interface Outer<ReduxAction> { nested: { inner: import('redux').Action } }",
      '',
    ].join('\n')
    const { report, rollup } = yield* dtsOutputsOf(entry, [
      ['redux.d.ts', "declare module 'redux' { export interface Action { type: string } }\n"],
    ])
    const text = `${report}\n${rollup}`
    yield* expect({
      renamed: text.includes("import { Action as ReduxAction_2 } from 'redux';"),
      uses: text.includes('a: ReduxAction_2'),
      nested: text.includes('inner: ReduxAction_2'),
      noOriginalUse: !text.includes('a: Action'),
    }).toEqual({ renamed: true, uses: true, nested: true, noOriginalUse: true })
  })

  it('Should_KeepDefaultImportAndParameterMeanings_When_TypeParamAndParamShareItsName', function* ({ expect }) {
    const entry = [
      "import FooClass from 'foo';",
      '/** @public */',
      'export interface F<FooClass> { p: typeof FooClass }',
      '/** @public */',
      'export declare function g(FooClass: number): typeof FooClass',
      '',
    ].join('\n')
    const { report, rollup } = yield* dtsOutputsOf(entry, [
      ['foo.d.ts', "declare module 'foo' { export default class FooClass { x: 1 } }\n"],
    ])
    const text = `${report}\n${rollup}`
    yield* expect({
      importKept: text.split("import FooClass from 'foo';").length - 1 >= 2,
      interfaceUse: text.includes('p: typeof FooClass }'),
      paramUse: text.includes('g(FooClass: number): typeof FooClass'),
    }).toEqual({ importKept: true, interfaceUse: true, paramUse: true })
  })

  it('Should_QualifyImportedEqualsAlias_When_ItAliasesNestedExternalMember', function* ({ expect }) {
    const entry = [
      "import * as foo from 'foo';",
      'import Alias = foo.Inner.Deep;',
      '/** @public */',
      'export declare class NormalClass { mem: Alias }',
      '',
    ].join('\n')
    const { report, rollup } = yield* dtsOutputsOf(entry, [
      ['foo.d.ts', "declare module 'foo' { export namespace Inner { export class Deep { d: 1 } } }\n"],
    ])
    const text = `${report}\n${rollup}`
    yield* expect({
      importKept: text.split("import * as foo from 'foo';").length - 1 >= 2,
      memberQualified: text.includes('mem: foo.Inner.Deep'),
      aliasDropped: !text.includes('Alias'),
    }).toEqual({ importKept: true, memberQualified: true, aliasDropped: true })
  })

  it('Should_FailWithUnwritableDeclaration_When_ImportTypeHasNoMemberOrTypeof', function* ({ expect }) {
    const error = yield* dtsErrorOf("/** @public */\nexport type M = import('foo');\n")
    yield* expect(error).toMatchObject({
      _tag: 'UnwritableDeclaration',
      declaration: 'M',
    })
  })

  it('Should_FailWithUnwritableDeclaration_When_ImportedEqualsAliasIsExported', function* ({ expect }) {
    const entry = [
      "import * as foo from 'foo';",
      'import Alias = foo.X;',
      '/** @public */',
      'export { Alias };',
      '',
    ].join('\n')
    const error = yield* dtsErrorOf(entry, [
      ['foo.d.ts', "declare module 'foo' { export interface X { x: 1 } }\n"],
    ])
    yield* expect(error).toMatchObject({
      _tag: 'UnwritableDeclaration',
      declaration: 'Alias',
    })
  })
})

describe('extractReport on invalid entry modules', (it) => {
  it('Should_FailWithUnresolvedExport_When_EntryExportsMissingNamespace', function* ({ expect }) {
    const error = yield* errorOf("export * as Missing from 'not-installed'\n")
    yield* expect(error).toMatchObject({
      _tag: 'UnresolvedExport',
      entryPoint: 'index.ts',
      exportName: 'Missing',
      modulePath: 'not-installed',
      message:
        'Entry point "index.ts" exports "Missing" from "not-installed", but the target could not be resolved. Fix the module path or export a declared symbol.',
    })
  })

  it('Should_FailWithEntryPointNotModule_When_EntryHasNoModuleSymbol', function* ({ expect }) {
    const error = yield* errorOf('const value = 1\n')
    yield* expect(error).toMatchObject({
      _tag: 'EntryPointNotModule',
      entryPoint: 'index.ts',
      message:
        'Entry point "index.ts" is not a module. Add an export to the entry point or point entryPoint at a module file.',
    })
  })

  it('Should_PrintExternalStarExport_When_EntryStarExportsExternalModule', function* ({ expect }) {
    const reportText = yield* reportOf("export type * from 'external-pkg'\n", externalPackageFiles)
    yield* expect(reportText).toContain('export type * from "external-pkg";')
  })

  it('Should_FailWithUnresolvedExport_When_EntryHasExternalStarAndMissingNamespaceExport', function* ({ expect }) {
    const error = yield* errorOf(
      "export type * from 'external-pkg'\nexport * as Missing from 'not-installed'\n",
      externalPackageFiles,
    )
    yield* expect(error).toMatchObject({
      _tag: 'UnresolvedExport',
      entryPoint: 'index.ts',
      exportName: 'Missing',
      modulePath: 'not-installed',
      message:
        'Entry point "index.ts" exports "Missing" from "not-installed", but the target could not be resolved. Fix the module path or export a declared symbol.',
    })
  })
})

describe('extractReport on missing exports', (it) => {
  it('Should_FailWithMissingExport_When_HandWrittenClassNamedFooBaseIsExtended', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'declare class Foo_base { a: 1 }\nexport declare class Foo extends Foo_base {}\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Foo_base',
      declaration: 'Foo',
    })
  })

  it('Should_FailWithMissingExport_When_InterfaceNamedFooBaseIsOnlyMentionedByAMember', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'interface Foo_base { a: 1 }\nexport declare class Foo { m(x: Foo_base): void }\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Foo_base',
      declaration: 'Foo.m',
    })
  })

  it('Should_FailWithMissingExport_When_ConstNamedFooBaseIsOnlyMentionedByAMember', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'declare const Foo_base: { a: 1 }\nexport declare class Foo { m(x: typeof Foo_base): void }\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Foo_base',
      declaration: 'Foo.m',
    })
  })

  it('Should_ReportOnlyTheUnexportedType_When_ConstFooBaseIsExtendedAndAlsoUsedElsewhere', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'declare const Foo_base: new () => { a: 1 }\nexport declare class Foo extends Foo_base {}\nexport interface Other { b: typeof Foo_base }\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Foo_base',
      declaration: 'Other.b',
    })
  })

  it('Should_PrintGeneratedHeritageBase_When_OnlyTheExtendsReferenceUsesIt', function* ({ expect }) {
    const reportText = yield* dtsReportOf(
      'declare const Foo_base: new () => { a: 1 }\nexport declare class Foo extends Foo_base {}\nexport {}\n',
    )
    yield* expect({
      classLine: reportText.includes('export class Foo extends Foo_base {}'),
      baseDeclaration: reportText.includes('const Foo_base:'),
      constructSignature: reportText.includes('new () =>'),
    }).toEqual({ classLine: true, baseDeclaration: true, constructSignature: true })
  })

  it('Should_FailWithMissingExport_When_ExtendedConstFooBaseIsNotConstructable', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'declare const Foo_base: { a: 1 }\nexport declare class Foo extends Foo_base {}\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Foo_base',
      declaration: 'Foo',
    })
  })

  it('Should_FailWithMissingExport_When_ConstructableConstFooBaseIsOnlyMentionedByAMember', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'declare const Foo_base: new () => { a: 1 }\nexport declare class Foo { m(x: typeof Foo_base): void }\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Foo_base',
      declaration: 'Foo.m',
    })
  })

  it('Should_FailWithMissingExport_When_ConstFooBaseMentionsAnUnexportedType', function* ({ expect }) {
    const error = yield* dtsErrorOf(
      'interface Hidden { h: 1 }\ndeclare const Foo_base: new () => Hidden\nexport declare class Foo extends Foo_base {}\nexport {}\n',
    )
    yield* expect(error).toMatchObject({
      _tag: 'MissingExport',
      typeName: 'Hidden',
      declaration: 'Foo_base',
    })
  })

  it('Should_KeepDistinctNames_When_TwoFilesExportTheSameTypeName', function* ({ expect }) {
    const reportText = yield* dtsReportOf(
      "import { Opt } from './a.js'\nimport { Opt as Opt2 } from './b.js'\nexport { Opt as AOpt, Opt2 as BOpt }\nexport interface Use { a: Opt; b: Opt2 }\n",
      [
        ['a.d.ts', 'export interface Opt { a: 1 }\n'],
        ['b.d.ts', 'export interface Opt { b: 1 }\n'],
      ],
    )
    yield* expect({
      hasAOpt: reportText.includes('AOpt'),
      hasBOpt: reportText.includes('BOpt'),
    }).toEqual({ hasAOpt: true, hasBOpt: true })
  })
})
