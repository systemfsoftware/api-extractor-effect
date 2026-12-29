import { Effect } from 'effect'
import { builtOf, declarations } from '../../__tests__/declarations.js'
import { describe, it } from '@systemfsoftware/vitest'

type RefusalCase<C extends string | RegExp> = {
  readonly name: string
  readonly files: ReadonlyArray<readonly [string, string]>
  readonly file: string
  readonly construct: C
}

const exactCases: ReadonlyArray<RefusalCase<string>> = [
  {
    name: 'a typeof naming a module namespace import is refused rather than printed with an empty name',
    files: [
      ['index.d.ts', "import * as ns from './impl.js'\nexport declare const api: typeof ns\n"],
      ['impl.d.ts', 'export declare const x: number\n'],
    ],
    file: 'index.d.ts',
    construct: 'a module namespace type',
  },
  {
    name: 'an enum member with a computed value is refused naming the member',
    files: [['index.d.ts', 'export declare enum Flags {\n  Read = 1,\n  Write = 1 << 1\n}\n']],
    file: 'index.d.ts',
    construct: 'enum member `Write` with a computed value',
  },
  {
    name: 'an enum whose merged declarations repeat a member name is refused naming the repeated member',
    files: [['index.d.ts', 'export declare enum E { A = 1 }\nexport declare enum E { A = 2 }\n']],
    file: 'index.d.ts',
    construct: 'enum member `A` declared twice',
  },
  {
    name: 'an export list naming an undeclared name is refused naming the file and the export',
    files: [['index.d.ts', 'declare const present: number\nexport { present, Missing }\n']],
    file: 'index.d.ts',
    construct: '`export { Missing }`, which names no declaration',
  },
  {
    name: 'an export list reached through a star export is refused naming the file holding the unresolved name',
    files: [
      ['index.d.ts', "export * from './a.js'\n"],
      ['a.d.ts', 'declare const present: number\nexport { present, Missing }\n'],
    ],
    file: 'a.d.ts',
    construct: '`export { Missing }`, which names no declaration',
  },
  {
    name: 'an untyped constant is refused naming the file and the construct',
    files: [['index.d.ts', 'declare const x;\n']],
    file: 'index.d.ts',
    construct: 'a variable declaration without a type',
  },
  {
    name: 'a non-literal initialiser is refused naming the file and the construct',
    files: [['index.d.ts', 'declare function f(): string\nexport declare const x = f()\n']],
    file: 'index.d.ts',
    construct: 'a variable initialiser that is not a literal',
  },
  {
    name: 'an import by assignment is refused naming the file and the construct',
    files: [['index.d.ts', "import x = require('y')\n"]],
    file: 'index.d.ts',
    construct: '`import =`',
  },
  {
    name: 'an exported namespace name is refused naming the file and the construct',
    files: [['index.d.ts', 'export as namespace X\n']],
    file: 'index.d.ts',
    construct: '`export as namespace`',
  },
  {
    name: 'an expression default export is refused naming the file and the construct',
    files: [['index.d.ts', 'export default 1 + 1\n']],
    file: 'index.d.ts',
    construct: '`export default` of an expression',
  },
  {
    name: 'a destructuring constant is refused naming the file and the construct',
    files: [['index.d.ts', 'export declare const { a }: { a: string }\n']],
    file: 'index.d.ts',
    construct: 'a destructuring variable declaration',
  },
  {
    name: 'a bare import type is refused naming the file and the construct',
    files: [
      ['index.d.ts', "export declare const v: typeof import('./x.js')\n"],
      ['x.d.ts', 'export declare const inner: string\n'],
    ],
    file: 'index.d.ts',
    construct: 'a bare import type',
  },
  {
    name: 'an import alias inside a namespace body is refused as it is at the top of a file',
    files: [['index.d.ts', 'export declare namespace N { import X = M.Y; const a: X }\ndeclare namespace M { type Y = string }\nexport {}\n']],
    file: 'index.d.ts',
    construct: '`import =`',
  },
  {
    name: 'an exported import alias inside a namespace body is refused as it is at the top of a file',
    files: [['index.d.ts', 'export declare namespace N { export import X = M.Y; const a: X }\ndeclare namespace M { type Y = string }\nexport {}\n']],
    file: 'index.d.ts',
    construct: '`import =`',
  },
  {
    name: 'a destructuring constant inside a namespace body is refused as it is at the top of a file',
    files: [['index.d.ts', 'export declare namespace N {\n  const { a }: { a: number }\n}\n']],
    file: 'index.d.ts',
    construct: 'a destructuring variable declaration',
  },
]

const patternCases: ReadonlyArray<RefusalCase<RegExp>> = [
  {
    name: 'an assignment export is refused naming the declaration file',
    files: [['index.d.ts', 'declare const value: string\nexport = value\n']],
    file: 'index.d.ts',
    construct: /.*/,
  },
  {
    name: 'an unparseable declaration body is refused naming the file and the construct',
    files: [['index.d.ts', 'export declare const = ;\n']],
    file: 'index.d.ts',
    construct: /^unparseable declaration text/,
  },
]

describe('Refusing declaration text the model cannot hold', () => {
  it.each(exactCases)('$name', function* (row, { expect }) {
    const s_refusal = yield* Effect.flip(builtOf(declarations(row.files)))
    yield* expect(s_refusal).toMatchObject({ file: row.file, construct: row.construct })
  })

  it.each(patternCases)('$name', function* (row, { expect }) {
    const s_refusal = yield* Effect.flip(builtOf(declarations(row.files)))
    yield* expect({
      file: s_refusal.file,
      constructMatches: row.construct.test(s_refusal.construct),
    }).toEqual({
      file: row.file,
      constructMatches: true,
    })
  })
})
