import { Array as Arr, Effect, Function as Fn, HashMap, HashSet, Match, Option, Order, type Path } from 'effect'
import {
  type Class,
  type Comment,
  type Declaration as DeclarationNode,
  type Directive,
  type ExportDefaultDeclaration,
  type ExportNamedDeclaration,
  type Function as FunctionNode,
  type ImportDeclaration,
  type ImportDeclarationSpecifier,
  type ModuleExportName,
  type Program,
  type Statement,
  type TSEnumDeclaration,
  type TSInterfaceDeclaration,
  type TSModuleBlock,
  type TSModuleDeclaration,
  type TSQualifiedName,
  type TSTypeAliasDeclaration,
  type VariableDeclaration,
  type VariableDeclarator,
} from 'oxc-parser'
import type { DeclarationFile, Declarations, SourceEntryPoint } from './declarations.schema.js'
import { UnsupportedDeclaration } from './front-end-error.schema.js'
import { DeclarationParser, type DeclarationParserShape } from './declaration-parser.service.js'

const RELATIVE_SPECIFIER = /^\.\.?(\/|$)/
const SCRIPT_EXTENSION = /\.(?:d\.)?([mc]?)[tj]sx?$/
const DECLARATION_EXTENSION = /\.d\.([mc]?)ts$/

export const isRelativeSpecifier = (specifier: string): boolean => RELATIVE_SPECIFIER.test(specifier)

const isParentSegment = (path: Path.Path, relative: string): boolean => relative === '..' || relative.startsWith(`..${path.sep}`)

const leavesRoot = (path: Path.Path, relative: string): boolean => isParentSegment(path, relative) || path.isAbsolute(relative)

const isInsideRoot = (path: Path.Path) => (relative: string): boolean => relative !== '' && !leavesRoot(path, relative)

export const relativeWithin: {
  (root: string, target: string): (path: Path.Path) => Option.Option<string>
  (path: Path.Path, root: string, target: string): Option.Option<string>
} = Fn.dual(3, (path: Path.Path, root: string, target: string): Option.Option<string> =>
  Option.liftPredicate(path.relative(root, target), isInsideRoot(path)))

export const directoryOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf('/'), 0))

const parentOf = (kept: ReadonlyArray<string>): Option.Option<ReadonlyArray<string>> =>
  Option.map(Option.liftPredicate(kept, Arr.isReadonlyArrayNonEmpty), (nonEmpty) => nonEmpty.slice(0, -1))

const stepInto = (kept: ReadonlyArray<string>, part: string): Option.Option<ReadonlyArray<string>> =>
  Match.value(part).pipe(
    Match.when('..', () => parentOf(kept)),
    Match.whenOr('.', '', () => Option.some(kept)),
    Match.orElse(() => Option.some([...kept, part])),
  )

const normalisedPath = (path: string): Option.Option<string> =>
  Option.map(
    Arr.reduce(path.split('/'), Option.some<ReadonlyArray<string>>([]), (parts, part) => Option.flatMap(parts, (kept) => stepInto(kept, part))),
    Arr.join('/'),
  )

const declarationExtensionOf = (flavour: string): string => (flavour === '' ? '.d.ts' : `.d.${flavour}ts`)

const candidatesForBase = (base: string): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(SCRIPT_EXTENSION.exec(base)), {
    onNone: () => [`${base}.d.ts`, `${base}/index.d.ts`],
    onSome: (extension) => [base.slice(0, extension.index) + declarationExtensionOf(extension[1] ?? '')],
  })

const joinedSpecifier = (fromDeclaration: string, specifier: string): string =>
  [directoryOf(fromDeclaration), specifier].filter((part) => part !== '').join('/')

const declarationCandidates: {
  (specifier: string): (fromDeclaration: string) => ReadonlyArray<string>
  (fromDeclaration: string, specifier: string): ReadonlyArray<string>
} = Fn.dual(2, (fromDeclaration: string, specifier: string): ReadonlyArray<string> =>
  Option.match(normalisedPath(joinedSpecifier(fromDeclaration, specifier)), { onNone: () => [], onSome: candidatesForBase }))

export const declarationPathOf = (sourceFile: string): string =>
  DECLARATION_EXTENSION.test(sourceFile) ? sourceFile : sourceFile.replace(/\.([mc]?)tsx?$/, (_, flavour: string) => declarationExtensionOf(flavour))

export type EntryDeclaration = {
  readonly exportPath: string
  readonly declarationFile: string
}

export const entryPointDeclarations = (entryPoints: ReadonlyArray<SourceEntryPoint>): ReadonlyArray<EntryDeclaration> =>
  entryPoints.map((entry) => ({ exportPath: entry.exportPath, declarationFile: declarationPathOf(entry.sourceFile) }))

export type SharedDeclaration = {
  readonly declarationFile: string
  readonly exportPaths: ReadonlyArray<string>
}

const exportPathsSharing = (entryPoints: ReadonlyArray<EntryDeclaration>, declarationFile: string): ReadonlyArray<string> =>
  Arr.sort(entryPoints.filter((entry) => entry.declarationFile === declarationFile).map((entry) => entry.exportPath), Order.String)

export const sharedDeclarations = (entryPoints: ReadonlyArray<EntryDeclaration>): ReadonlyArray<SharedDeclaration> =>
  Arr.sort(Arr.dedupe(entryPoints.map((entry) => entry.declarationFile)), Order.String).flatMap((declarationFile) =>
    Option.match(Option.liftPredicate(exportPathsSharing(entryPoints, declarationFile), (exportPaths) => exportPaths.length > 1), {
      onNone: () => [],
      onSome: (exportPaths) => [{ declarationFile, exportPaths }],
    }))

export const missingEntryDeclarations: {
  (emitted: HashSet.HashSet<string>): (entryDeclarations: ReadonlyArray<string>) => ReadonlyArray<string>
  (emitted: HashSet.HashSet<string>, entryDeclarations: ReadonlyArray<string>): ReadonlyArray<string>
} = Fn.dual(2, (emitted: HashSet.HashSet<string>, entryDeclarations: ReadonlyArray<string>): ReadonlyArray<string> =>
  entryDeclarations.filter((declarationFile) => !HashSet.has(emitted, declarationFile)))

const sourcesForFlavour = (stem: string, flavour: string): ReadonlyArray<string> =>
  flavour === '' ? [`${stem}.ts`, `${stem}.tsx`] : [`${stem}.${flavour}ts`]

export const sourceCandidatesOf = (declarationFile: string): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(DECLARATION_EXTENSION.exec(declarationFile)), {
    onNone: () => [],
    onSome: (flavour) => sourcesForFlavour(declarationFile.slice(0, flavour.index), flavour[1] ?? ''),
  })

type Parsed = { readonly program: Program; readonly comments: ReadonlyArray<Comment> }

const parsed = (file: string, text: string): Effect.Effect<Parsed, UnsupportedDeclaration, DeclarationParser> =>
  Effect.flatMap(DeclarationParser, (parser) => parser.parse(file, text))

const moduleNameOf = (name: ModuleExportName): string => (name.type === 'Literal' ? name.value : name.name)

const sourceOfExport = (node: ExportNamedDeclaration): ReadonlyArray<string> => (node.source === null ? [] : [node.source.value])

const specifiersOf = (parser: DeclarationParserShape, program: Program): ReadonlyArray<string> => {
  const found: Array<string> = []
  parser.visit(program, {
    ImportDeclaration: (node) => void found.push(node.source.value),
    ExportNamedDeclaration: (node) => void found.push(...sourceOfExport(node)),
    ExportAllDeclaration: (node) => void found.push(node.source.value),
    TSImportType: (node) => void found.push(node.source.value),
  })
  return found
}

type InferenceFrame = {
  readonly at: number
  readonly from: number
  readonly to: number
  readonly names: Array<string>
}

const spansInfer = (frame: InferenceFrame, from: number, to: number): boolean => from >= frame.from && to <= frame.to

const recordInfer = (frames: ReadonlyArray<InferenceFrame>, from: number, to: number, name: string): void =>
  Arr.forEach(Arr.filter(Option.toArray(Arr.last(frames)), (frame) => spansInfer(frame, from, to)), (frame) => frame.names.push(name))

const closeInference = (frames: Array<InferenceFrame>, collected: Array<readonly [number, ReadonlyArray<string>]>): void => {
  Arr.forEach(Option.toArray(Arr.last(frames)), (frame) => void collected.push([frame.at, frame.names]))
  void frames.pop()
}

const conditionalInferencesOf = (parser: DeclarationParserShape, program: Program): HashMap.HashMap<number, ReadonlyArray<string>> => {
  const frames: Array<InferenceFrame> = []
  const collected: Array<readonly [number, ReadonlyArray<string>]> = []
  parser.visit(program, {
    TSConditionalType: (node) => void frames.push({ at: node.start, from: node.extendsType.start, to: node.extendsType.end, names: [] }),
    'TSConditionalType:exit': () => closeInference(frames, collected),
    TSInferType: (node) => recordInfer(frames, node.start, node.end, node.typeParameter.name.name),
  })
  return HashMap.fromIterable(collected)
}

type Loaded = HashMap.HashMap<string, string>

type Loader<E, R> = (declarationFile: string) => Effect.Effect<Option.Option<string>, E, R>

const loadCandidate = <E, R>(candidate: string, rest: ReadonlyArray<string>, loaded: Loaded, load: Loader<E, R>) =>
  Option.match(HashMap.get(loaded, candidate), {
    onNone: () =>
      Effect.flatMap(load(candidate), (text) =>
        Option.match(text, {
          onNone: () => firstLoaded(rest, loaded, load),
          onSome: (value) => Effect.succeedSome([candidate, value] as const),
        })),
    onSome: (known) => Effect.succeedSome([candidate, known] as const),
  })

const firstLoaded = <E, R>(
  candidates: ReadonlyArray<string>,
  loaded: Loaded,
  load: Loader<E, R>,
): Effect.Effect<Option.Option<readonly [string, string]>, E, R> =>
  Arr.match(candidates, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: ([candidate, ...rest]) => loadCandidate(candidate, rest, loaded, load),
  })

export type UnresolvedImport = {
  readonly file: string
  readonly specifier: string
}

export type ClosureResult = {
  readonly files: ReadonlyArray<DeclarationFile>
  readonly unresolvedImports: ReadonlyArray<UnresolvedImport>
}

const unresolvedImport = (file: string, specifier: string): UnresolvedImport => ({ file, specifier })

type ClosureTask = {
  readonly candidates: ReadonlyArray<string>
  readonly unresolved: Option.Option<UnresolvedImport>
}

const entryTask = (declarationFile: string): ClosureTask => ({ candidates: [declarationFile], unresolved: Option.none() })

const importTasks = (parser: DeclarationParserShape, file: string, program: Program): ReadonlyArray<ClosureTask> =>
  specifiersOf(parser, program)
    .filter(isRelativeSpecifier)
    .map((specifier) => ({ candidates: declarationCandidates(file, specifier), unresolved: Option.some(unresolvedImport(file, specifier)) }))

type WorkQueue = {
  readonly push: (task: ClosureTask) => void
  readonly get: (index: number) => Option.Option<ClosureTask>
}

const workQueue = (initial: ReadonlyArray<ClosureTask>): WorkQueue => {
  const pending: Array<ClosureTask> = [...initial]
  return {
    push: (task) => void pending.push(task),
    get: (index) => Arr.get(pending, index),
  }
}

type ClosureState = {
  readonly loaded: Loaded
  readonly unresolved: ReadonlyArray<UnresolvedImport>
}

const visitFound = <E, R>(file: string, text: string, queue: WorkQueue, at: number, state: ClosureState, load: Loader<E, R>) =>
  HashMap.has(state.loaded, file)
    ? visit(queue, at, state, load)
    : Effect.flatMap(DeclarationParser, (parser) =>
      Effect.flatMap(parser.parse(file, text), ({ program }) => {
        Arr.forEach(importTasks(parser, file, program), (task) => queue.push(task))
        return visit(queue, at, { loaded: HashMap.set(state.loaded, file, text), unresolved: state.unresolved }, load)
      }))

const visit = <E, R>(
  queue: WorkQueue,
  at: number,
  state: ClosureState,
  load: Loader<E, R>,
): Effect.Effect<ClosureState, E | UnsupportedDeclaration, R | DeclarationParser> =>
  Option.match(queue.get(at), {
    onNone: () => Effect.succeed(state),
    onSome: (task) =>
      Effect.flatMap(firstLoaded(task.candidates, state.loaded, load), (found) =>
        Option.match(found, {
          onNone: () =>
            Option.match(task.unresolved, {
              onNone: () => visit(queue, at + 1, state, load),
              onSome: (unresolved) => visit(queue, at + 1, { loaded: state.loaded, unresolved: [...state.unresolved, unresolved] }, load),
            }),
          onSome: ([file, text]) => visitFound(file, text, queue, at + 1, state, load),
        })),
  })

const byPath: Order.Order<DeclarationFile> = Order.mapInput(Order.String, (file: DeclarationFile) => file.path)

export type ClosureRequest<E, R> = {
  readonly entryDeclarations: ReadonlyArray<string>
  readonly load: Loader<E, R>
}

export const closeDeclarations = <E, R>(request: ClosureRequest<E, R>): Effect.Effect<ClosureResult, E | UnsupportedDeclaration, R | DeclarationParser> =>
  Effect.map(
    Effect.suspend(() => visit(workQueue(request.entryDeclarations.map(entryTask)), 0, { loaded: HashMap.empty(), unresolved: [] }, request.load)),
    (state): ClosureResult => ({
      files: Arr.sort(Arr.map(HashMap.toEntries(state.loaded), ([path, text]) => ({ path, text })), byPath),
      unresolvedImports: state.unresolved,
    }),
  )

export type Declared =
  | {
      readonly kind: 'variable'
      readonly constant: boolean
      readonly node: VariableDeclarator
      readonly name: string
      readonly firstDeclaratorStart?: number
    }
  | { readonly kind: 'function'; readonly node: FunctionNode; readonly name: string }
  | { readonly kind: 'class'; readonly node: Class; readonly name: string }
  | { readonly kind: 'interface'; readonly node: TSInterfaceDeclaration; readonly name: string }
  | { readonly kind: 'typeAlias'; readonly node: TSTypeAliasDeclaration; readonly name: string }
  | { readonly kind: 'enum'; readonly node: TSEnumDeclaration; readonly name: string }
  | { readonly kind: 'namespace'; readonly node: TSModuleDeclaration; readonly name: string; readonly namespacePath?: ReadonlyArray<string> }

export type Declaration = {
  readonly declared: Declared
  readonly statementStart: number
}

export type NamespaceSpaces = {
  readonly types: ReadonlyArray<string>
  readonly values: ReadonlyArray<string>
}

type NamedDeclaration = {
  readonly name: string
  readonly kind: Declared['kind']
}

const namedDeclaration = (name: string, kind: Declared['kind']): NamedDeclaration => ({ name, kind })

const DEFAULT_EXPORT_NAME = 'default'

const declarationName = (id: { readonly name: string } | null): string => (id === null ? DEFAULT_EXPORT_NAME : id.name)

type ClassifiedDeclaration =
  | { readonly kind: 'declared'; readonly declared: ReadonlyArray<Declared> }
  | { readonly kind: 'refused'; readonly construct: string }

const declaredItems = (declared: ReadonlyArray<Declared>): ClassifiedDeclaration => ({ kind: 'declared', declared })

const refusedDeclaration = (construct: string): ClassifiedDeclaration => ({ kind: 'refused', construct })

const constantOfVariable = (node: VariableDeclaration): boolean => node.kind === 'const'

const firstDeclaratorStartOf = (node: VariableDeclaration, declarator: VariableDeclarator): number => {
  const first = node.declarations[0]
  return first === undefined ? declarator.start : first.start
}

const declaredVariableOf = (node: VariableDeclaration) => (declarator: VariableDeclarator): Option.Option<Declared> =>
  declarator.id.type === 'Identifier'
    ? Option.some({
        kind: 'variable',
        constant: constantOfVariable(node),
        node: declarator,
        name: declarator.id.name,
        firstDeclaratorStart: firstDeclaratorStartOf(node, declarator),
      })
    : Option.none()

const classifiedVariable = (node: VariableDeclaration): ClassifiedDeclaration => {
  const declared = Arr.getSomes(node.declarations.map((declarator) => declaredVariableOf(node)(declarator)))
  return declared.length === node.declarations.length ? declaredItems(declared) : refusedDeclaration('a destructuring variable declaration')
}

type NamespaceId = TSModuleDeclaration['id'] | TSQualifiedName['left'] | TSQualifiedName['right']

const joinNamespacePaths = (
  left: ReadonlyArray<string> | undefined,
  right: ReadonlyArray<string> | undefined,
): ReadonlyArray<string> | undefined =>
  Option.match(Option.all([Option.fromNullishOr(left), Option.fromNullishOr(right)]), {
    onNone: () => undefined,
    onSome: ([leftPath, rightPath]) => [...leftPath, ...rightPath],
  })

const namespacePathOf = (id: NamespaceId): ReadonlyArray<string> | undefined =>
  Match.value(id).pipe(
    Match.when({ type: 'Identifier' }, (identifier) => [identifier.name]),
    Match.when({ type: 'TSQualifiedName' }, (qualified) =>
      joinNamespacePaths(namespacePathOf(qualified.left), namespacePathOf(qualified.right))),
    Match.orElse(() => undefined),
  )

const namespaceDeclarationOf = (module: TSModuleDeclaration, path: ReadonlyArray<string> | undefined): ClassifiedDeclaration =>
  Match.value(path).pipe(
    Match.when(undefined, () => refusedDeclaration('a dotted namespace declaration')),
    Match.when((present) => present[0] === undefined, () => refusedDeclaration('a dotted namespace declaration')),
    Match.orElse((present) => declaredItems([{ kind: 'namespace', node: module, name: present[0] ?? '', namespacePath: present }])),
  )

const classifiedNamespace = (module: TSModuleDeclaration): ClassifiedDeclaration =>
  Match.value(module.id).pipe(
    Match.when({ type: 'Literal' }, () => declaredItems([])),
    Match.orElse((id) => namespaceDeclarationOf(module, namespacePathOf(id))),
  )

const classifyDeclaration = (node: DeclarableNode): ClassifiedDeclaration =>
  Match.value(node).pipe(
    Match.when({ type: 'VariableDeclaration' }, (variable: VariableDeclaration) => classifiedVariable(variable)),
    Match.when({ type: Match.is('FunctionDeclaration', 'TSDeclareFunction') }, (function_: FunctionNode) =>
      declaredItems([{ kind: 'function', node: function_, name: declarationName(function_.id) }])),
    Match.when({ type: 'ClassDeclaration' }, (class_: Class) => declaredItems([{ kind: 'class', node: class_, name: declarationName(class_.id) }])),
    Match.when({ type: 'TSInterfaceDeclaration' }, (iface: TSInterfaceDeclaration) => declaredItems([{ kind: 'interface', node: iface, name: iface.id.name }])),
    Match.when({ type: 'TSTypeAliasDeclaration' }, (alias: TSTypeAliasDeclaration) => declaredItems([{ kind: 'typeAlias', node: alias, name: alias.id.name }])),
    Match.when({ type: 'TSEnumDeclaration' }, (enumeration: TSEnumDeclaration) => declaredItems([{ kind: 'enum', node: enumeration, name: enumeration.id.name }])),
    Match.when({ type: 'TSModuleDeclaration', global: true }, () => declaredItems([])),
    Match.when({ type: 'TSModuleDeclaration', global: false }, (module: TSModuleDeclaration) => classifiedNamespace(module)),
    Match.orElse(() => declaredItems([])),
  )

const namedDeclarationsOf = (classified: ClassifiedDeclaration): ReadonlyArray<NamedDeclaration> =>
  classified.kind === 'declared' ? classified.declared.map((declared) => namedDeclaration(declared.name, declared.kind)) : []

const declarationsInStatement = (statement: Directive | Statement): ReadonlyArray<NamedDeclaration> =>
  Match.value(statement).pipe(
    Match.when({ type: 'ExportNamedDeclaration' }, (exported) =>
      Option.match(Option.fromNullishOr(exported.declaration), { onNone: () => [], onSome: declarationsInStatement })),
    Match.orElse((node) => namedDeclarationsOf(classifyDeclaration(node))),
  )

export const statementsIn = (bodies: ReadonlyArray<TSModuleBlock | null>): ReadonlyArray<Directive | Statement> =>
  Arr.flatMap(bodies, (body) => Option.match(Option.fromNullishOr(body), { onNone: () => [], onSome: (block) => block.body }))

const declarationsIn = (bodies: ReadonlyArray<TSModuleBlock | null>): ReadonlyArray<NamedDeclaration> =>
  Arr.flatMap(statementsIn(bodies), declarationsInStatement)

const declaresType = (kind: Declared['kind']): boolean =>
  Match.value(kind).pipe(
    Match.whenOr('interface', 'typeAlias', 'class', 'enum', 'namespace', () => true),
    Match.orElse(() => false),
  )

const declaresValue = (kind: Declared['kind']): boolean =>
  Match.value(kind).pipe(
    Match.whenOr('variable', 'function', 'class', 'enum', 'namespace', () => true),
    Match.orElse(() => false),
  )

const namesDeclaredBy = (declarations: ReadonlyArray<NamedDeclaration>, inSpace: (kind: Declared['kind']) => boolean): ReadonlyArray<string> =>
  Arr.dedupe(Arr.map(Arr.filter(declarations, (declaration) => inSpace(declaration.kind)), (declaration) => declaration.name))

export const namespaceSpacesOf = (bodies: ReadonlyArray<TSModuleBlock | null>): NamespaceSpaces => {
  const declarations = declarationsIn(bodies)
  return { types: namesDeclaredBy(declarations, declaresType), values: namesDeclaredBy(declarations, declaresValue) }
}

export type ImportBinding = {
  readonly specifier: string
  readonly imported: string
  readonly kind?: 'named' | 'default' | 'namespace'
  readonly typeOnly?: boolean
}

export type ExportBinding =
  | { readonly kind: 'local'; readonly local: string }
  | { readonly kind: 'reexport'; readonly specifier: string; readonly imported: string }

export type FileScope = {
  readonly path: string
  readonly text: string
  readonly program: Program
  readonly comments: ReadonlyArray<Comment>
  readonly conditionalInferences: HashMap.HashMap<number, ReadonlyArray<string>>
  readonly declarations: HashMap.HashMap<string, ReadonlyArray<Declaration>>
  readonly imports: HashMap.HashMap<string, ImportBinding>
  readonly exports: HashMap.HashMap<string, ExportBinding>
  readonly starExports: ReadonlyArray<string>
}

export type ResolvedSymbol =
  | { readonly kind: 'local'; readonly file: string; readonly name: string; readonly declarations: ReadonlyArray<Declaration> }
  | { readonly kind: 'namespace'; readonly file: string }
  | { readonly kind: 'external'; readonly file: string; readonly module: string; readonly imported: string }

export type DeclarationGraph = {
  readonly files: HashMap.HashMap<string, FileScope>
  readonly entryPoints: ReadonlyArray<EntryDeclaration>
  readonly packageName: string
}

type ScopeParts = {
  readonly declarations: ReadonlyArray<readonly [string, Declaration]>
  readonly imports: ReadonlyArray<readonly [string, ImportBinding]>
  readonly exports: ReadonlyArray<readonly [string, ExportBinding]>
  readonly starExports: ReadonlyArray<string>
}

const EMPTY_PARTS: ScopeParts = { declarations: [], imports: [], exports: [], starExports: [] }

type DeclaredResult = Effect.Effect<ReadonlyArray<Declared>, UnsupportedDeclaration>

export const refuse: {
  (construct: string): (file: string) => Effect.Effect<never, UnsupportedDeclaration>
  (file: string, construct: string): Effect.Effect<never, UnsupportedDeclaration>
} = Fn.dual(2, (file: string, construct: string): Effect.Effect<never, UnsupportedDeclaration> =>
  Effect.fail(new UnsupportedDeclaration({ file, construct })))

type DeclarableNode = DeclarationNode | Statement | ExportDefaultDeclaration['declaration']

export const declaredOf: {
  (node: DeclarableNode): (file: string) => DeclaredResult
  (node: DeclarableNode, file: string): DeclaredResult
} = Fn.dual(2, (node: DeclarableNode, file: string): DeclaredResult =>
  Match.value(classifyDeclaration(node)).pipe(
    Match.when({ kind: 'declared' }, (classified) => Effect.succeed<ReadonlyArray<Declared>>(classified.declared)),
    Match.when({ kind: 'refused' }, (classified) => refuse(file, classified.construct)),
    Match.exhaustive,
  ))

const declarationsPart = (declared: ReadonlyArray<Declared>, statementStart: number): ScopeParts => ({
  ...EMPTY_PARTS,
  declarations: declared.map((item) => [item.name, { declared: item, statementStart }] as const),
})

const importedNameOf = (specifier: ImportDeclarationSpecifier): string =>
  Match.value(specifier).pipe(
    Match.discriminatorsExhaustive('type')({
      ImportSpecifier: (named) => moduleNameOf(named.imported),
      ImportNamespaceSpecifier: () => '*',
      ImportDefaultSpecifier: () => DEFAULT_EXPORT_NAME,
    }),
  )

const importKindOf = (specifier: ImportDeclarationSpecifier): 'named' | 'default' | 'namespace' =>
  Match.value(specifier.type).pipe(
    Match.when('ImportDefaultSpecifier', (): 'default' => 'default'),
    Match.when('ImportNamespaceSpecifier', (): 'namespace' => 'namespace'),
    Match.orElse((): 'named' => 'named'),
  )

const specifierTypeOnlyOf = (specifier: ImportDeclarationSpecifier): boolean =>
  'importKind' in specifier && specifier.importKind === 'type'

const importTypeOnlyOf = (statement: ImportDeclaration, specifier: ImportDeclarationSpecifier): boolean =>
  statement.importKind === 'type' || specifierTypeOnlyOf(specifier)

const importBindingOf = (statement: ImportDeclaration) => (specifier: ImportDeclarationSpecifier): ImportBinding => ({
  specifier: statement.source.value,
  imported: importedNameOf(specifier),
  kind: importKindOf(specifier),
  typeOnly: importTypeOnlyOf(statement, specifier),
})

const importParts = (statement: ImportDeclaration): ScopeParts => ({
  ...EMPTY_PARTS,
  imports: statement.specifiers.map((specifier) => [specifier.local.name, importBindingOf(statement)(specifier)] as const),
})

const exportBindingOf = (statement: ExportNamedDeclaration, local: string): ExportBinding =>
  statement.source === null ? { kind: 'local', local } : { kind: 'reexport', specifier: statement.source.value, imported: local }

const exportListParts = (statement: ExportNamedDeclaration): ScopeParts => ({
  ...EMPTY_PARTS,
  exports: statement.specifiers.map((specifier) => [moduleNameOf(specifier.exported), exportBindingOf(statement, moduleNameOf(specifier.local))] as const),
})

const exportedDeclarationParts = (declaration: DeclarationNode, statement: ExportNamedDeclaration, file: string) =>
  Effect.map(declaredOf(declaration, file), (declared): ScopeParts => ({
    ...declarationsPart(declared, statement.start),
    exports: declared.map((item) => [item.name, { kind: 'local', local: item.name }] as const),
  }))

const exportNamedParts = (statement: ExportNamedDeclaration, file: string): Effect.Effect<ScopeParts, UnsupportedDeclaration> =>
  statement.declaration === null ? Effect.succeed(exportListParts(statement)) : exportedDeclarationParts(statement.declaration, statement, file)

const defaultExportOf = (declared: ReadonlyArray<Declared>, statementStart: number): ScopeParts =>
  Option.match(Arr.head(declared), {
    onNone: () => EMPTY_PARTS,
    onSome: (first) => ({ ...declarationsPart(declared, statementStart), exports: [[DEFAULT_EXPORT_NAME, { kind: 'local', local: first.name }]] }),
  })

const exportDefaultParts = (statement: ExportDefaultDeclaration, file: string): Effect.Effect<ScopeParts, UnsupportedDeclaration> =>
  Match.value(statement.declaration).pipe(
    Match.when({ type: 'Identifier' }, (identifier) => Effect.succeed<ScopeParts>({ ...EMPTY_PARTS, exports: [[DEFAULT_EXPORT_NAME, { kind: 'local', local: identifier.name }]] })),
    Match.whenOr(
      { type: 'FunctionDeclaration' },
      { type: 'TSDeclareFunction' },
      { type: 'ClassDeclaration' },
      { type: 'TSInterfaceDeclaration' },
      (declaration) => Effect.map(declaredOf(declaration, file), (declared) => defaultExportOf(declared, statement.start)),
    ),
    Match.orElse(() => refuse(file, '`export default` of an expression')),
  )

const statementParts = (statement: Directive | Statement, file: string): Effect.Effect<ScopeParts, UnsupportedDeclaration> =>
  Match.value(statement).pipe(
    Match.discriminators('type')({
      ImportDeclaration: (node) => Effect.succeed(importParts(node)),
      ExportNamedDeclaration: (node) => exportNamedParts(node, file),
      ExportAllDeclaration: (node) =>
        Effect.succeed<ScopeParts>(
          node.exported === null
            ? { ...EMPTY_PARTS, starExports: [node.source.value] }
            : { ...EMPTY_PARTS, exports: [[moduleNameOf(node.exported), { kind: 'reexport', specifier: node.source.value, imported: '*' }]] },
        ),
      ExportDefaultDeclaration: (node) => exportDefaultParts(node, file),
      TSExportAssignment: () => refuse(file, '`export =`'),
      TSImportEqualsDeclaration: () => refuse(file, '`import =`'),
      TSNamespaceExportDeclaration: () => refuse(file, '`export as namespace`'),
    }),
    Match.orElse((node) => Effect.map(declaredOf(node, file), (declared) => declarationsPart(declared, node.start))),
  )

export const grouped = <A>(entries: ReadonlyArray<readonly [string, A]>): HashMap.HashMap<string, ReadonlyArray<A>> =>
  Arr.reduce(entries, HashMap.empty<string, ReadonlyArray<A>>(), (groups, [key, value]) =>
    HashMap.set(groups, key, [...Option.getOrElse(HashMap.get(groups, key), (): ReadonlyArray<A> => []), value]))

const stopsImplicitExports = (statement: Directive | Statement): boolean =>
  Match.value(statement).pipe(
    Match.discriminators('type')({
      ExportNamedDeclaration: () => true,
      ExportAllDeclaration: () => true,
      ExportDefaultDeclaration: () => true,
    }),
    Match.orElse(() => false),
  )

const exportsNothing = (part: ScopeParts): boolean => part.exports.length === 0 && part.starExports.length === 0

const implicitNames = (part: ScopeParts): ReadonlyArray<readonly [string, ExportBinding]> =>
  exportsNothing(part) ? part.declarations.map(([name]) => [name, { kind: 'local', local: name }] as const) : []

const implicitExports = (program: Program, parts: ReadonlyArray<ScopeParts>): ReadonlyArray<readonly [string, ExportBinding]> =>
  program.body.some(stopsImplicitExports) ? [] : parts.flatMap(implicitNames)

const scopeOf = (file: DeclarationFile): Effect.Effect<FileScope, UnsupportedDeclaration, DeclarationParser> =>
  Effect.gen(function* () {
    const parser = yield* DeclarationParser
    const { program, comments } = yield* parsed(file.path, file.text)
    const parts = yield* Effect.forEach(program.body, (statement) => statementParts(statement, file.path))
    return {
      path: file.path,
      text: file.text,
      program,
      comments,
      conditionalInferences: conditionalInferencesOf(parser, program),
      declarations: grouped(parts.flatMap((part) => part.declarations)),
      imports: HashMap.fromIterable(parts.flatMap((part) => part.imports)),
      exports: HashMap.fromIterable([...implicitExports(program, parts), ...parts.flatMap((part) => part.exports)]),
      starExports: parts.flatMap((part) => part.starExports),
    }
  })

export const declarationGraph = (declarations: Declarations): Effect.Effect<DeclarationGraph, UnsupportedDeclaration, DeclarationParser> =>
  Effect.map(Effect.forEach(declarations.files, scopeOf), (scopes) => ({
    files: HashMap.fromIterable(scopes.map((scope) => [scope.path, scope] as const)),
    entryPoints: declarations.entryPoints,
    packageName: declarations.package.name,
  }))

const fileIn = (graph: DeclarationGraph, from: string, specifier: string): Option.Option<string> =>
  Arr.findFirst(declarationCandidates(from, specifier), (candidate) => HashMap.has(graph.files, candidate))

export const resolveFile: {
  (from: string, specifier: string): (graph: DeclarationGraph) => Option.Option<string>
  (graph: DeclarationGraph, from: string, specifier: string): Option.Option<string>
} = Fn.dual(3, (graph: DeclarationGraph, from: string, specifier: string): Option.Option<string> =>
  isRelativeSpecifier(specifier) ? fileIn(graph, from, specifier) : Option.none())

type Seen = HashSet.HashSet<string>

const packageImportTarget = (graph: DeclarationGraph, file: string, imported: string, seen: Seen): Option.Option<ResolvedSymbol> =>
  imported === '*' ? Option.some({ kind: 'namespace', file }) : exportedFrom(graph, file, imported, seen)

const importTarget = (graph: DeclarationGraph, from: string, binding: ImportBinding, seen: Seen): Option.Option<ResolvedSymbol> =>
  isRelativeSpecifier(binding.specifier)
    ? Option.flatMap(fileIn(graph, from, binding.specifier), (file) => packageImportTarget(graph, file, binding.imported, seen))
    : Option.some({ kind: 'external', file: from, module: binding.specifier, imported: binding.imported })

const importedName = (graph: DeclarationGraph, scope: FileScope, name: string, seen: Seen): Option.Option<ResolvedSymbol> =>
  Option.flatMap(HashMap.get(scope.imports, name), (binding) => importTarget(graph, scope.path, binding, seen))

const nameIn = (graph: DeclarationGraph, scope: FileScope, name: string, seen: Seen): Option.Option<ResolvedSymbol> =>
  Option.match(HashMap.get(scope.declarations, name), {
    onNone: () => importedName(graph, scope, name, seen),
    onSome: (declarations) => Option.some({ kind: 'local', file: scope.path, name, declarations }),
  })

const resolvedIn = (graph: DeclarationGraph, file: string, name: string, seen: Seen): Option.Option<ResolvedSymbol> =>
  Option.flatMap(HashMap.get(graph.files, file), (scope) => nameIn(graph, scope, name, seen))

export const resolveName: {
  (file: string, name: string): (graph: DeclarationGraph) => Option.Option<ResolvedSymbol>
  (graph: DeclarationGraph, file: string, name: string): Option.Option<ResolvedSymbol>
} = Fn.dual(3, (graph: DeclarationGraph, file: string, name: string) => resolvedIn(graph, file, name, HashSet.empty()))

const boundExport = (graph: DeclarationGraph, scope: FileScope, binding: ExportBinding, seen: Seen): Option.Option<ResolvedSymbol> =>
  binding.kind === 'local'
    ? nameIn(graph, scope, binding.local, seen)
    : importTarget(graph, scope.path, { specifier: binding.specifier, imported: binding.imported }, seen)

const starredExport = (graph: DeclarationGraph, scope: FileScope, name: string, seen: Seen): Option.Option<ResolvedSymbol> =>
  name === DEFAULT_EXPORT_NAME
    ? Option.none()
    : Arr.findFirst(scope.starExports, (specifier) =>
      Option.flatMap(resolveFile(graph, scope.path, specifier), (target) => exportedFrom(graph, target, name, seen)))

const exportedFromScope = (graph: DeclarationGraph, scope: FileScope, name: string, seen: Seen): Option.Option<ResolvedSymbol> =>
  Option.match(HashMap.get(scope.exports, name), {
    onNone: () => starredExport(graph, scope, name, seen),
    onSome: (binding) => boundExport(graph, scope, binding, seen),
  })

const exportedFrom = (graph: DeclarationGraph, file: string, name: string, seen: Seen): Option.Option<ResolvedSymbol> => {
  const key = `${file}\u0000${name}`
  return HashSet.has(seen, key)
    ? Option.none()
    : Option.flatMap(HashMap.get(graph.files, file), (scope) => exportedFromScope(graph, scope, name, HashSet.add(seen, key)))
}

export const exportedSymbol: {
  (file: string, name: string): (graph: DeclarationGraph) => Option.Option<ResolvedSymbol>
  (graph: DeclarationGraph, file: string, name: string): Option.Option<ResolvedSymbol>
} = Fn.dual(3, (graph: DeclarationGraph, file: string, name: string) => exportedFrom(graph, file, name, HashSet.empty()))

const starredOrigin = (graph: DeclarationGraph, scope: FileScope, name: string, seen: Seen): Option.Option<string> =>
  Arr.findFirst(scope.starExports, (specifier) =>
    Option.flatMap(resolveFile(graph, scope.path, specifier), (target) => exportOriginFrom(graph, target, name, seen)))

const originInScope = (graph: DeclarationGraph, scope: FileScope, name: string, seen: Seen): Option.Option<string> =>
  HashMap.has(scope.exports, name) ? Option.some(scope.path) : starredOrigin(graph, scope, name, seen)

const exportOriginFrom = (graph: DeclarationGraph, file: string, name: string, seen: Seen): Option.Option<string> => {
  const key = `${file}\u0000${name}`
  return HashSet.has(seen, key)
    ? Option.none()
    : Option.flatMap(HashMap.get(graph.files, file), (scope) => originInScope(graph, scope, name, HashSet.add(seen, key)))
}

export const exportOrigin: {
  (file: string, name: string): (graph: DeclarationGraph) => Option.Option<string>
  (graph: DeclarationGraph, file: string, name: string): Option.Option<string>
} = Fn.dual(3, (graph: DeclarationGraph, file: string, name: string) => exportOriginFrom(graph, file, name, HashSet.empty()))

const starredNames = (graph: DeclarationGraph, scope: FileScope, seen: Seen): ReadonlyArray<string> =>
  scope.starExports.flatMap((specifier) =>
    Option.match(resolveFile(graph, scope.path, specifier), {
      onNone: () => [],
      onSome: (target) => namesOf(graph, target, seen).filter((name) => name !== 'default'),
    })
  )

const scopeNames = (graph: DeclarationGraph, scope: FileScope, seen: Seen): ReadonlyArray<string> =>
  Arr.sort(Arr.dedupe([...HashMap.keys(scope.exports), ...starredNames(graph, scope, HashSet.add(seen, scope.path))]), Order.String)

const namesOf = (graph: DeclarationGraph, file: string, seen: Seen): ReadonlyArray<string> =>
  HashSet.has(seen, file)
    ? []
    : Option.match(HashMap.get(graph.files, file), { onNone: () => [], onSome: (scope) => scopeNames(graph, scope, seen) })

export const exportedNames: {
  (file: string): (graph: DeclarationGraph) => ReadonlyArray<string>
  (graph: DeclarationGraph, file: string): ReadonlyArray<string>
} = Fn.dual(2, (graph: DeclarationGraph, file: string) => namesOf(graph, file, HashSet.empty()))
