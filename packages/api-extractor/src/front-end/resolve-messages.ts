import { type StandardModifierTagSet, type TSDocConfiguration, TSDocParser } from '@microsoft/tsdoc'
import { Array as Arr, Effect, HashMap, HashSet, Match, Option, Order, Predicate } from 'effect'
import {
  type Class,
  type Comment,
  type Declaration as DeclarationNode,
  type VariableDeclarator,
  type Expression,
  type ClassElement,
  type PropertyDefinition,
  type PropertyKey,
  type TSSignature,
  type TSEnumDeclaration,
  type TSInterfaceDeclaration,
  type Statement,
  type TSPropertySignature,
  type Program,
  type TSClassImplements,
  type TSImportType,
  type TSConditionalType,
  type TSGlobalDeclaration,
  type TSInferType,
  type TSInterfaceHeritage,
  type TSModuleBlock,
  type TSModuleDeclaration,
  type TSMappedType,
  type TSTypeName,
  type TSTypeParameterDeclaration,
  type TSTypeQuery,
  type TSTypeReference,
} from 'oxc-parser'
import type { AnalysisMessage, AnalysisMessageId, TSDocMessageId } from './analysis-message.schema.js'
import { typeParameterNames } from './canonical-type-text.js'
import type { Declared, Declaration, DeclarationGraph, EntryDeclaration, FileScope, ResolvedSymbol } from './declaration-graph.js'
import { declarationGraph, exportedNames, exportedSymbol, namespaceSpacesOf, resolveFile, resolveName } from './declaration-graph.js'
import { DeclarationParser, type DeclarationParserShape } from './declaration-parser.service.js'
import type { DeclarationTypeProbeResult } from './typescript-program.handle.js'
import {
  DeclarationTypeProbe,
  type DeclarationProbeSource,
  type DeclarationTypeProbeId,
  type DeclarationTypeProbeSession,
} from './declaration-type-probe.js'
import type { Declarations } from './declarations.schema.js'
import { commentIsDocumented, docCommentIssuesOf, inheritDocReferenceOf, linksOf } from './doc-comment.js'
import type { CompilerUnavailable, UnsupportedDeclaration } from './front-end-error.schema.js'

type ReleaseTag = 'internal' | 'alpha' | 'beta' | 'public'

const RELEASE_TAG_RANK: Record<ReleaseTag, number> = { internal: 1, alpha: 2, beta: 3, public: 4 }

const releaseTagParser: TSDocParser = new TSDocParser()

const docCommentText = (comment: string): string => `/*${comment}*/`

const tagIn = (tags: StandardModifierTagSet): Option.Option<ReleaseTag> =>
  Match.value(tags).pipe(
    Match.when((candidate) => candidate.isPublic(), () => Option.some<ReleaseTag>('public')),
    Match.when((candidate) => candidate.isBeta(), () => Option.some<ReleaseTag>('beta')),
    Match.when((candidate) => candidate.isAlpha(), () => Option.some<ReleaseTag>('alpha')),
    Match.when((candidate) => candidate.isInternal(), () => Option.some<ReleaseTag>('internal')),
    Match.orElse(() => Option.none<ReleaseTag>()),
  )

const tagOfComment = (comment: string): Option.Option<ReleaseTag> =>
  tagIn(releaseTagParser.parseString(docCommentText(comment)).docComment.modifierTagSet)

const isDocComment = (comment: Comment): boolean => comment.type === 'Block' && comment.value.startsWith('*')

const precedingEndOf = (scope: FileScope, statementStart: number): number =>
  Arr.reduce(scope.program.body, 0, (end, statement) => (statement.end <= statementStart ? Math.max(end, statement.end) : end))

const isBetween = (floor: number, ceiling: number) => (comment: Comment): boolean => comment.start >= floor && comment.end <= ceiling

const directlyBefore = (scope: FileScope, statementStart: number) => (comment: Comment): boolean =>
  /^\s*$/.test(scope.text.slice(comment.end, statementStart))

const atLineStart = (scope: FileScope) => (comment: Comment): boolean => {
  const lineStart = scope.text.lastIndexOf('\n', comment.start - 1) + 1
  return /^[ \t]*$/.test(scope.text.slice(lineStart, comment.start))
}

const leadingPredicateOf = (scope: FileScope, statementStart: number) =>
  Predicate.and(
    Predicate.and(isDocComment, isBetween(precedingEndOf(scope, statementStart), statementStart)),
    Predicate.and(directlyBefore(scope, statementStart), atLineStart(scope)),
  )

const leadingCommentOf = (scope: FileScope, statementStart: number): Option.Option<Comment> =>
  Arr.findLast(scope.comments, leadingPredicateOf(scope, statementStart))

const declaredTagOf = (scope: FileScope, declaration: Declaration): Option.Option<ReleaseTag> =>
  Option.flatMap(leadingCommentOf(scope, declaration.statementStart), (comment) => tagOfComment(comment.value))

const tagOf = (graph: DeclarationGraph, file: string, declaration: Declaration): Option.Option<ReleaseTag> =>
  Option.flatMap(HashMap.get(graph.files, file), (scope) => declaredTagOf(scope, declaration))

const effectiveTagOf = (tag: Option.Option<ReleaseTag>): ReleaseTag => Option.getOrElse(tag, () => 'public')

type NameNode = TSTypeName | TSImportType | Expression | PropertyKey

const rootNameOf = (node: NameNode | null): Option.Option<string> =>
  Match.value(node).pipe(
    Match.when({ type: 'Identifier' }, (identifier) => Option.some(identifier.name)),
    Match.when({ type: 'TSQualifiedName' }, (qualified) => rootNameOf(qualified.left)),
    Match.when({ type: 'MemberExpression' }, (member) => rootNameOf(member.object)),
    Match.orElse(() => Option.none()),
  )

type ReferenceKind = 'type' | 'value' | 'heritage' | 'computed' | 'typeof'

type Reference = { readonly start: number; readonly name: string; readonly kind: ReferenceKind }

type ImportReference = { readonly file: string; readonly specifier: string; readonly qualified: boolean; readonly start: number }

type ReferenceScan = {
  readonly references: ReadonlyArray<Reference>
  readonly imports: ReadonlyArray<ImportReference>
}

type NameSpace = 'type' | 'value'

type NameScope = {
  readonly start: number
  readonly end: number
  readonly types: ReadonlyArray<string>
  readonly values: ReadonlyArray<string>
}

type ScopeCarrier = {
  readonly start: number
  readonly end: number
  readonly typeParameters?: TSTypeParameterDeclaration | null
}

const EMPTY_SCAN: ReferenceScan = { references: [], imports: [] }

const withinScope = (scope: NameScope, at: number): boolean => at >= scope.start && at < scope.end

const namesIn = (scope: NameScope, space: NameSpace): ReadonlyArray<string> => (space === 'type' ? scope.types : scope.values)

const matchesName = (scope: NameScope, name: string, space: NameSpace): boolean =>
  Arr.some(namesIn(scope, space), (candidate) => candidate === name)

const shadowed = (scopes: ReadonlyArray<NameScope>, name: string, at: number, space: NameSpace): boolean =>
  Arr.some(scopes, (scope) => withinScope(scope, at) && matchesName(scope, name, space))

const addReference = (references: Array<Reference>, scopes: ReadonlyArray<NameScope>, name: string, at: number, space: NameSpace, kind: ReferenceKind): void => {
  if (!shadowed(scopes, name, at, space)) {
    references.push({ start: at, name, kind })
  }
}

const openScope = (scopes: Array<NameScope>, node: ScopeCarrier): void =>
  void scopes.push({ start: node.start, end: node.end, types: typeParameterNames(node.typeParameters), values: [] })

const closeScope = (scopes: Array<NameScope>): void => void scopes.pop()

const openNamedScope = (scopes: Array<NameScope>, node: TSMappedType): void =>
  void scopes.push({ start: node.start, end: node.end, types: [node.key.name], values: [] })

type ModuleDeclaration = TSModuleDeclaration | TSGlobalDeclaration

const moduleBlockOf = (node: ModuleDeclaration): Option.Option<TSModuleBlock> => Option.fromNullishOr(node.body)

const namespaceNameOf = (node: ModuleDeclaration): Option.Option<string> =>
  Match.value(node.id).pipe(
    Match.when({ type: 'Identifier' }, (id) => Option.some<string>(id.name)),
    Match.orElse(() => Option.none<string>()),
  )

const namespaceBlocksOf = (node: ModuleDeclaration): ReadonlyArray<TSModuleBlock> => Option.toArray(moduleBlockOf(node))

type MergedNamespaceBlocks = HashMap.HashMap<string, ReadonlyArray<TSModuleBlock>>

type NamespaceBlockEntry = readonly [string, TSModuleBlock]

type NamespacePathEntry = readonly [number, string]

type NamespacePass = {
  readonly blocks: ReadonlyArray<NamespaceBlockEntry>
  readonly pathsByStart: HashMap.HashMap<number, string>
}

const enterNamespacePath = (
  namespacePath: Array<string>,
  blocks: Array<NamespaceBlockEntry>,
  paths: Array<NamespacePathEntry>,
  node: ModuleDeclaration,
): void =>
  Option.match(namespaceNameOf(node), {
    onNone: () => undefined,
    onSome: (name) => {
      namespacePath.push(name)
      void paths.push([node.start, namespacePath.join('.')])
      Option.match(moduleBlockOf(node), {
        onNone: () => undefined,
        onSome: (block) => void blocks.push([namespacePath.join('.'), block]),
      })
    },
  })

const leaveNamespacePath = (namespacePath: Array<string>, node: ModuleDeclaration): void =>
  Option.match(namespaceNameOf(node), { onNone: () => undefined, onSome: () => void namespacePath.pop() })

const namespacePassOf = (parser: DeclarationParserShape, program: Program): NamespacePass => {
  const namespacePath: Array<string> = []
  const blocks: Array<NamespaceBlockEntry> = []
  const paths: Array<NamespacePathEntry> = []
  parser.visit(program, {
    TSModuleDeclaration: (node: ModuleDeclaration) => enterNamespacePath(namespacePath, blocks, paths, node),
    'TSModuleDeclaration:exit': (node: ModuleDeclaration) => leaveNamespacePath(namespacePath, node),
  })
  return { blocks, pathsByStart: HashMap.fromIterable(paths) }
}

const withBlock = (blocksByPath: MergedNamespaceBlocks, [path, block]: NamespaceBlockEntry): MergedNamespaceBlocks =>
  HashMap.set(blocksByPath, path, Arr.append(Option.getOrElse(HashMap.get(blocksByPath, path), () => []), block))

const mergedBlocksByPath = (blocks: ReadonlyArray<NamespaceBlockEntry>): MergedNamespaceBlocks =>
  Arr.reduce(blocks, HashMap.empty<string, ReadonlyArray<TSModuleBlock>>(), withBlock)

const namespaceBlocksAt = (blocksByPath: MergedNamespaceBlocks, path: string, node: ModuleDeclaration): ReadonlyArray<TSModuleBlock> =>
  Option.getOrElse(HashMap.get(blocksByPath, path), () => namespaceBlocksOf(node))

const namespaceScopeOf = (block: TSModuleBlock, blocks: ReadonlyArray<TSModuleBlock>): NameScope => ({
  start: block.start,
  end: block.end,
  ...namespaceSpacesOf(blocks),
})

const pushNamespaceScope = (scopes: Array<NameScope>, blocks: ReadonlyArray<TSModuleBlock>, node: ModuleDeclaration): void =>
  Option.match(moduleBlockOf(node), {
    onNone: () => undefined,
    onSome: (block) => void scopes.push(namespaceScopeOf(block, blocks)),
  })

const popNamespaceScope = (scopes: Array<NameScope>, node: ModuleDeclaration): void =>
  Option.match(moduleBlockOf(node), { onNone: () => undefined, onSome: () => closeScope(scopes) })

const openNamespaceScope = (
  scopes: Array<NameScope>,
  pathsByStart: HashMap.HashMap<number, string>,
  blocksByPath: MergedNamespaceBlocks,
  node: ModuleDeclaration,
): void =>
  Option.match(HashMap.get(pathsByStart, node.start), {
    onNone: () => pushNamespaceScope(scopes, namespaceBlocksOf(node), node),
    onSome: (path) => pushNamespaceScope(scopes, namespaceBlocksAt(blocksByPath, path, node), node),
  })

type ConditionalScope = {
  readonly start: number
  readonly end: number
  readonly extendsStart: number
  readonly extendsEnd: number
  readonly types: Array<string>
  readonly values: ReadonlyArray<string>
}

const openConditional = (scopes: Array<NameScope>, conditionals: Array<ConditionalScope>, node: TSConditionalType): void => {
  const scope: ConditionalScope = {
    start: node.start,
    end: node.trueType.end,
    extendsStart: node.extendsType.start,
    extendsEnd: node.extendsType.end,
    types: [],
    values: [],
  }
  scopes.push(scope)
  conditionals.push(scope)
}

const closeConditional = (scopes: Array<NameScope>, conditionals: Array<ConditionalScope>): void => {
  scopes.pop()
  conditionals.pop()
}

const bindsInfer = (scope: ConditionalScope, at: number): boolean => at >= scope.extendsStart && at < scope.extendsEnd

const bindInfer = (conditionals: ReadonlyArray<ConditionalScope>, node: TSInferType): void =>
  Option.match(Arr.findLast(conditionals, (scope) => bindsInfer(scope, node.start)), {
    onNone: () => undefined,
    onSome: (scope) => void scope.types.push(node.typeParameter.name.name),
  })

const scanOf = (parser: DeclarationParserShape, file: string, program: Program): ReferenceScan => {
  const references: Array<Reference> = []
  const imports: Array<ImportReference> = []
  const scopes: Array<NameScope> = []
  const conditionals: Array<ConditionalScope> = []
  const computedKeys: Array<{ readonly start: number; readonly end: number }> = []
  const insideComputedKey = (at: number): boolean => computedKeys.some((range) => at >= range.start && at < range.end)
  const recordComputedKey = (node: { readonly computed: boolean; readonly key: PropertyKey; readonly start: number }): void => {
    if (!node.computed) return
    computedKeys.push({ start: node.key.start, end: node.key.end })
    record(node.key, node.start, 'value', 'computed')
  }
  const namespacePass = namespacePassOf(parser, program)
  const blocksByPath = mergedBlocksByPath(namespacePass.blocks)
  const record = (node: NameNode | null, start: number, space: NameSpace, kind: ReferenceKind): void =>
    Option.match(rootNameOf(node), {
      onNone: () => undefined,
      onSome: (name) => addReference(references, scopes, name, start, space, insideComputedKey(start) ? 'computed' : kind),
    })
  const enter = (node: ScopeCarrier): void => openScope(scopes, node)
  const exit = (): void => closeScope(scopes)
  parser.visit(program, {
    TSTypeReference: (node: TSTypeReference) => record(node.typeName, node.start, 'type', 'type'),
    TSTypeQuery: (node: TSTypeQuery) => record(node.exprName, node.start, 'value', 'typeof'),
    TSInterfaceHeritage: (node: TSInterfaceHeritage) => record(node.expression, node.start, 'type', 'heritage'),
    TSClassImplements: (node: TSClassImplements) => record(node.expression, node.start, 'type', 'heritage'),
    ClassDeclaration: (node: Class) => {
      record(node.superClass, node.start, 'value', 'heritage')
      enter(node)
    },
    'ClassDeclaration:exit': exit,
    ClassExpression: enter,
    'ClassExpression:exit': exit,
    FunctionDeclaration: enter,
    'FunctionDeclaration:exit': exit,
    FunctionExpression: enter,
    'FunctionExpression:exit': exit,
    ArrowFunctionExpression: enter,
    'ArrowFunctionExpression:exit': exit,
    TSDeclareFunction: enter,
    'TSDeclareFunction:exit': exit,
    TSEmptyBodyFunctionExpression: enter,
    'TSEmptyBodyFunctionExpression:exit': exit,
    TSInterfaceDeclaration: enter,
    'TSInterfaceDeclaration:exit': exit,
    TSTypeAliasDeclaration: enter,
    'TSTypeAliasDeclaration:exit': exit,
    TSMethodSignature: enter,
    'TSMethodSignature:exit': exit,
    TSCallSignatureDeclaration: enter,
    'TSCallSignatureDeclaration:exit': exit,
    TSConstructSignatureDeclaration: enter,
    'TSConstructSignatureDeclaration:exit': exit,
    TSFunctionType: enter,
    'TSFunctionType:exit': exit,
    TSConstructorType: enter,
    'TSConstructorType:exit': exit,
    TSModuleDeclaration: (node: ModuleDeclaration) => openNamespaceScope(scopes, namespacePass.pathsByStart, blocksByPath, node),
    'TSModuleDeclaration:exit': (node: ModuleDeclaration) => popNamespaceScope(scopes, node),
    TSMappedType: (node: TSMappedType) => openNamedScope(scopes, node),
    'TSMappedType:exit': exit,
    TSConditionalType: (node: TSConditionalType) => openConditional(scopes, conditionals, node),
    'TSConditionalType:exit': () => closeConditional(scopes, conditionals),
    TSInferType: (node: TSInferType) => bindInfer(conditionals, node),
    TSImportType: (node: TSImportType) => void imports.push({ file, specifier: node.source.value, qualified: node.qualifier?.type === 'TSQualifiedName', start: node.start }),
    TSPropertySignature: (node: TSPropertySignature) => recordComputedKey(node),
    PropertyDefinition: (node: PropertyDefinition) => recordComputedKey(node),
  })
  return { references, imports }
}

const scansOf = (graph: DeclarationGraph): Effect.Effect<HashMap.HashMap<string, ReferenceScan>, never, DeclarationParser> =>
  Effect.map(DeclarationParser, (parser) =>
    HashMap.fromIterable(
      graph.files.pipe(HashMap.values, Arr.fromIterable, Arr.map((scope): readonly [string, ReferenceScan] => [scope.path, scanOf(parser, scope.path, scope.program)])),
    ))

type Resolution = {
  readonly graph: DeclarationGraph
  readonly scans: HashMap.HashMap<string, ReferenceScan>
  readonly probe: DeclarationTypeProbeSession
}

const resolutionOf = (graph: DeclarationGraph, probe: DeclarationTypeProbeSession): Effect.Effect<Resolution, never, DeclarationParser> =>
  Effect.map(scansOf(graph), (scans) => ({ graph, scans, probe }))

const scanFor = (resolution: Resolution, file: string): ReferenceScan =>
  Option.getOrElse(HashMap.get(resolution.scans, file), () => EMPTY_SCAN)

const statementEndOf = (scope: FileScope, statementStart: number): number =>
  Option.getOrElse(
    Option.map(
      Arr.findFirst(scope.program.body, (statement) => statementStart >= statement.start && statementStart < statement.end),
      (statement) => statement.end,
    ),
    () => statementStart,
  )

const referencesWithin = (scan: ReferenceScan, scope: FileScope, declaration: Declaration): ReadonlyArray<Reference> =>
  Arr.filter(scan.references, (reference) =>
    reference.start >= declaration.statementStart && reference.start < statementEndOf(scope, declaration.statementStart))

const referenceNames = (scan: ReferenceScan, scope: FileScope, declaration: Declaration): ReadonlyArray<string> =>
  Arr.map(referencesWithin(scan, scope, declaration), (reference) => reference.name)

const heritageOnly = (kinds: ReadonlyArray<ReferenceKind>): boolean => kinds.length > 0 && Arr.every(kinds, (kind) => kind === 'heritage')

const computedOnly = (kinds: ReadonlyArray<ReferenceKind>): boolean => kinds.length > 0 && Arr.every(kinds, (kind) => kind === 'computed')

const referenceKindsAcross = (resolution: Resolution, item: ExportedItem, name: string): ReadonlyArray<ReferenceKind> =>
  item.declarations.flatMap((declaration) =>
    Option.match(HashMap.get(resolution.graph.files, item.file), {
      onNone: () => [],
      onSome: (scope) =>
        referencesWithin(scanFor(resolution, item.file), scope, declaration)
          .filter((reference) => reference.name === name)
          .map((reference) => reference.kind),
    }),
  )

type ExportedItem = {
  readonly file: string
  readonly name: string
  readonly namePath: string
  readonly declarations: ReadonlyArray<Declaration>
  readonly exportNames: ReadonlyArray<string>
}

const itemKey = (file: string, name: string): string => `${file}\u0000${name}`

const pathOf = (prefix: string, name: string): string => (prefix === '' ? name : `${prefix}.${name}`)

const itemAt = (file: string, name: string, namePath: string, declarations: ReadonlyArray<Declaration>, exportName: string): ExportedItem => ({
  file,
  name,
  namePath,
  declarations,
  exportNames: [exportName],
})

const symbolItems = (graph: DeclarationGraph, seen: HashSet.HashSet<string>, file: string, prefix: string, name: string, symbol: ResolvedSymbol): ReadonlyArray<ExportedItem> =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'local' }, (local) => [itemAt(local.file, local.name, pathOf(prefix, name), local.declarations, name)]),
    Match.when({ kind: 'namespace' }, (namespace) => itemsInFile(graph, HashSet.add(seen, file), namespace.file, pathOf(prefix, name))),
    Match.orElse(() => []),
  )

const itemsOfName = (graph: DeclarationGraph, seen: HashSet.HashSet<string>, file: string, prefix: string, name: string): ReadonlyArray<ExportedItem> =>
  Option.match(exportedSymbol(graph, file, name), {
    onNone: () => [],
    onSome: (symbol) => symbolItems(graph, seen, file, prefix, name, symbol),
  })

const itemsInFile = (graph: DeclarationGraph, seen: HashSet.HashSet<string>, file: string, prefix: string): ReadonlyArray<ExportedItem> =>
  HashSet.has(seen, file)
    ? []
    : Arr.flatMap(exportedNames(graph, file), (name) => itemsOfName(graph, HashSet.add(seen, file), file, prefix, name))

const itemList = (graph: DeclarationGraph, entryFile: string): ReadonlyArray<ExportedItem> => itemsInFile(graph, HashSet.empty(), entryFile, '')

const intoItem = (existing: Option.Option<ExportedItem>, item: ExportedItem): ExportedItem =>
  Option.match(existing, {
    onNone: () => item,
    onSome: (known) => ({ ...known, exportNames: Arr.dedupe([...known.exportNames, ...item.exportNames]) }),
  })

const mergeByKey = (items: ReadonlyArray<ExportedItem>): HashMap.HashMap<string, ExportedItem> =>
  Arr.reduce(items, HashMap.empty<string, ExportedItem>(), (merged, item) =>
    HashMap.set(merged, itemKey(item.file, item.name), intoItem(HashMap.get(merged, itemKey(item.file, item.name)), item)))

const fileBaseName = (file: string): string => file.slice(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1)

const RELEASE_TAG_NAMES: Record<ReleaseTag, string> = {
  internal: '@internal',
  alpha: '@alpha',
  beta: '@beta',
  public: '@public',
}

const offsetPositionOf = (text: string, offset: number): { readonly line: number; readonly column: number } => {
  const before = text.slice(0, Math.max(0, offset))
  const lastNewline = before.lastIndexOf('\n')
  return { line: before.split('\n').length, column: before.length - lastNewline }
}

type MessageLocation = { readonly sourceFile: string; readonly line: number; readonly column: number }

const locationAt = (graph: DeclarationGraph, file: string, offset: number): MessageLocation | undefined =>
  Option.match(HashMap.get(graph.files, file), {
    onNone: () => undefined,
    onSome: (scope) => ({ sourceFile: file, ...offsetPositionOf(scope.text, offset) }),
  })

const declarationMessageStart = (declaration: Declaration): number =>
  Match.value(declaration.declared).pipe(
    Match.when({ kind: 'variable' }, (variable) => startOf(variable.node.id) ?? declaration.statementStart),
    Match.orElse(() => declaration.statementStart),
  )

const declarationLocation = (graph: DeclarationGraph, file: string) => (declaration: Declaration): MessageLocation | undefined =>
  locationAt(graph, file, declarationMessageStart(declaration))

const itemLocation = (graph: DeclarationGraph) => (item: ExportedItem): MessageLocation | undefined =>
  Option.match(Arr.head(item.declarations), {
    onNone: () => undefined,
    onSome: (declaration) => declarationLocation(graph, item.file)(declaration),
  })

const locatedFields = (
  location: MessageLocation | undefined,
): { readonly sourceFile?: string; readonly line?: number; readonly column?: number } =>
  location === undefined ? {} : { sourceFile: location.sourceFile, line: location.line, column: location.column }

const analysisMessage = (
  messageId: AnalysisMessageId,
  entryPoint: string,
  item: string,
  symbol: string,
  text?: string,
  location?: MessageLocation,
): AnalysisMessage => ({
  category: 'Extractor',
  messageId,
  entryPoint,
  item,
  symbol,
  ...(text === undefined ? {} : { text }),
  ...locatedFields(location),
})

const untagged = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<Declaration> =>
  Arr.filter(item.declarations, (declaration) => Option.isNone(tagOf(graph, item.file, declaration)))

const missingTagMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  Arr.map(untagged(graph, item), (declaration) =>
    analysisMessage(
      'ae-missing-release-tag',
      entry.exportPath,
      item.namePath,
      declaration.declared.name,
      undefined,
      declarationLocation(graph, item.file)(declaration),
    ))

const needsUnderscore = (maxTag: ReleaseTag, item: ExportedItem): boolean => maxTag === 'internal' && !item.namePath.includes('.')

const lacksUnderscore = (name: string): boolean => !name.startsWith('_')

const underscoreMessages = (graph: DeclarationGraph, maxTag: ReleaseTag, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  needsUnderscore(maxTag, item)
    ? Arr.map(Arr.filter(item.exportNames, lacksUnderscore), (name) =>
        analysisMessage('ae-internal-missing-underscore', entry.exportPath, item.namePath, name, undefined, itemLocation(graph)(item)))
    : []

const allTagged = (maxTag: ReleaseTag, tags: ReadonlyArray<ReleaseTag>): boolean => Arr.every(tags, (tag) => tag === maxTag)

const mixedTagged = (maxTag: ReleaseTag, tags: ReadonlyArray<ReleaseTag>): boolean =>
  !allTagged(maxTag, tags) && Arr.some(tags, (tag) => tag === 'internal')

const mixedMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem, maxTag: ReleaseTag, tags: ReadonlyArray<ReleaseTag>): ReadonlyArray<AnalysisMessage> =>
  mixedTagged(maxTag, tags)
    ? [analysisMessage('ae-internal-mixed-release-tag', entry.exportPath, item.namePath, item.name, undefined, itemLocation(graph)(item))]
    : []

const effectiveTagsOf = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<ReleaseTag> =>
  Arr.map(item.declarations, (declaration) => effectiveTagOf(tagOf(graph, item.file, declaration)))

const maxTagOf = (tags: ReadonlyArray<ReleaseTag>): ReleaseTag =>
  Arr.reduce(tags, Option.getOrElse(Arr.head(tags), (): ReleaseTag => 'public'), (max: ReleaseTag, tag: ReleaseTag) =>
    RELEASE_TAG_RANK[tag] > RELEASE_TAG_RANK[max] ? tag : max)

const maxTagIn = (graph: DeclarationGraph, item: ExportedItem): ReleaseTag => maxTagOf(effectiveTagsOf(graph, item))

const morePublic = (declaring: ReleaseTag, referenced: ReleaseTag): boolean => RELEASE_TAG_RANK[declaring] > RELEASE_TAG_RANK[referenced]

const declaringTag = (graph: DeclarationGraph, file: string, declaration: Declaration): ReleaseTag => effectiveTagOf(tagOf(graph, file, declaration))

const incompatibleMessages = (
  graph: DeclarationGraph,
  entry: EntryDeclaration,
  item: ExportedItem,
  declaration: Declaration,
  referenced: ExportedItem,
): ReadonlyArray<AnalysisMessage> => {
  const declaring = declaringTag(graph, item.file, declaration)
  const referencedTag = maxTagIn(graph, referenced)
  return morePublic(declaring, referencedTag)
    ? [
        analysisMessage(
          'ae-incompatible-release-tags',
          entry.exportPath,
          item.namePath,
          item.name,
          `The symbol "${item.name}" is marked as ${RELEASE_TAG_NAMES[declaring]}, but its signature references "${referenced.name}" which is marked as ${RELEASE_TAG_NAMES[referencedTag]}`,
          declarationLocation(graph, item.file)(declaration),
        ),
      ]
    : []
}

const referencedDeclarationsOf = (graph: DeclarationGraph, symbol: Extract<ResolvedSymbol, { kind: 'local' }>): ReadonlyArray<Declaration> =>
  Option.getOrElse(
    Option.map(HashMap.get(graph.files, symbol.file), (scope) => Option.getOrElse(HashMap.get(scope.declarations, symbol.name), () => [])),
    () => [],
  )

type StartNode = { readonly start: number }
type IdNode = { readonly id?: StartNode | null }

const startOf = (node: StartNode | null | undefined): number | undefined =>
  Option.fromNullishOr(node).pipe(Option.map((present) => present.start), Option.getOrElse(() => undefined))

const idStartOf = (node: IdNode): number | undefined => startOf(node.id)

const declaredNameStart = (declaration: Declaration): number | undefined =>
  Match.value(declaration.declared).pipe(
    Match.when({ kind: 'variable' }, (variable) => idStartOf({ id: variable.node.id })),
    Match.when({ kind: 'function' }, (fn) => idStartOf(fn.node)),
    Match.when({ kind: 'class' }, (class_) => idStartOf(class_.node)),
    Match.when({ kind: 'interface' }, (iface) => idStartOf(iface.node)),
    Match.when({ kind: 'typeAlias' }, (alias) => idStartOf(alias.node)),
    Match.when({ kind: 'enum' }, (enum_) => idStartOf(enum_.node)),
    Match.when({ kind: 'namespace' }, (namespace) => idStartOf(namespace.node)),
    Match.exhaustive,
  )

const declarationNamePosition = (declaration: Declaration): number =>
  declaredNameStart(declaration) ?? declaration.statementStart

const constantOrNonVariable = (declared: Declared): boolean => (declared.kind === 'variable' ? declared.constant : true)

const constructableUseOf = (declaration: Declaration, kinds: ReadonlyArray<ReferenceKind>): boolean =>
  heritageOnly(kinds) && constantOrNonVariable(declaration.declared)

const constructableMatch = (use: boolean, result: DeclarationTypeProbeResult): boolean => use && result.constructable
const keyMatch = (use: boolean, result: DeclarationTypeProbeResult): boolean => use && result.keyShaped
const resultMatches = (constructableUse: boolean, keyUse: boolean, result: DeclarationTypeProbeResult): boolean =>
  constructableMatch(constructableUse, result) || keyMatch(keyUse, result)
const probeExempt = (constructableUse: boolean, keyUse: boolean, result: DeclarationTypeProbeResult | undefined): boolean =>
  result !== undefined && resultMatches(constructableUse, keyUse, result)

const probeDeclaration = (
  resolution: Resolution,
  symbol: Extract<ResolvedSymbol, { kind: 'local' }>,
  declaration: Declaration,
  constructableUse: boolean,
  keyUse: boolean,
): Effect.Effect<boolean, CompilerUnavailable> =>
  Option.match(HashMap.get(resolution.graph.files, symbol.file), {
    onNone: () => Effect.succeed(false),
    onSome: (_scope) =>
      Effect.map(resolution.probe.classify(symbol.file, declarationNamePosition(declaration)), (result) =>
        probeExempt(constructableUse, keyUse, result)),
  })

const useAnyExemption = (constructableUse: boolean, keyUse: boolean): boolean => constructableUse || keyUse

const exemptionOf = (
  resolution: Resolution,
  symbol: Extract<ResolvedSymbol, { kind: 'local' }>,
  declaration: Declaration,
  constructableUse: boolean,
  keyUse: boolean,
): Effect.Effect<boolean, CompilerUnavailable> =>
  useAnyExemption(constructableUse, keyUse)
    ? probeDeclaration(resolution, symbol, declaration, constructableUse, keyUse)
    : Effect.succeed(false)

const declarationExempt = (resolution: Resolution, symbol: Extract<ResolvedSymbol, { kind: 'local' }>, declaration: Declaration, kinds: ReadonlyArray<ReferenceKind>): Effect.Effect<boolean, CompilerUnavailable> =>
  exemptionOf(resolution, symbol, declaration, constructableUseOf(declaration, kinds), computedOnly(kinds))

const forgottenExempt = (resolution: Resolution, item: ExportedItem, name: string, symbol: Extract<ResolvedSymbol, { kind: 'local' }>): Effect.Effect<boolean, CompilerUnavailable> => {
  const declarations = referencedDeclarationsOf(resolution.graph, symbol)
  if (declarations.length === 0) return Effect.succeed(false)
  const kinds = referenceKindsAcross(resolution, item, name)
  return Effect.map(
    Effect.forEach(declarations, (declaration) => declarationExempt(resolution, symbol, declaration, kinds), { concurrency: 1 }),
    (results) => results.every(Boolean),
  )
}

const localMessages = (
  resolution: Resolution,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
  item: ExportedItem,
  declaration: Declaration,
  name: string,
  symbol: Extract<ResolvedSymbol, { kind: 'local' }>,
): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> =>
  Option.match(HashMap.get(consumable, itemKey(symbol.file, symbol.name)), {
    onNone: () =>
      Effect.map(forgottenExempt(resolution, item, name, symbol), (exempt) =>
        exempt
          ? []
          : [
              analysisMessage(
                'ae-forgotten-export',
                entry.exportPath,
                item.namePath,
                symbol.name,
                `The symbol "${symbol.name}" needs to be exported by the entry point ${fileBaseName(entry.declarationFile)}`,
                declarationLocation(resolution.graph, item.file)(declaration),
              ),
            ]),
    onSome: (referenced) => Effect.succeed(incompatibleMessages(resolution.graph, entry, item, declaration, referenced)),
  })

const resolvedNameMessages = (
  resolution: Resolution,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
  item: ExportedItem,
  declaration: Declaration,
  name: string,
  symbol: ResolvedSymbol,
): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'local' }, (local) => localMessages(resolution, entry, consumable, item, declaration, name, local)),
    Match.orElse(() => Effect.succeed([])),
  )

const nameMessages = (
  resolution: Resolution,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
  item: ExportedItem,
  declaration: Declaration,
  name: string,
): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> =>
  Option.match(resolveName(resolution.graph, item.file, name), {
    onNone: () => Effect.succeed([]),
    onSome: (symbol) => resolvedNameMessages(resolution, entry, consumable, item, declaration, name, symbol),
  })

const declarationMessages = (
  resolution: Resolution,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
  item: ExportedItem,
  declaration: Declaration,
): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> =>
  Option.match(HashMap.get(resolution.graph.files, item.file), {
    onNone: () => Effect.succeed([]),
    onSome: (scope) =>
      Effect.map(
        Effect.forEach(
          referenceNames(scanFor(resolution, item.file), scope, declaration),
          (name) => nameMessages(resolution, entry, consumable, item, declaration, name),
          { concurrency: 1 },
        ),
        (parts) => parts.flat(),
      ),
  })

const referenceMessages = (
  resolution: Resolution,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
  item: ExportedItem,
): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> =>
  Effect.map(
    Effect.forEach(item.declarations, (declaration) => declarationMessages(resolution, entry, consumable, item, declaration), { concurrency: 1 }),
    (parts) => parts.flat(),
  )

type MessageOptions = {
  readonly apiReport: boolean
  readonly apiReportVariantCount?: number
  readonly dtsRollup?: boolean
  readonly dtsRollupOutputCount?: number
  readonly mainEntryPointFilePath?: string
  readonly tsdocConfiguration?: TSDocConfiguration
  readonly probeSource?: DeclarationProbeSource
}

const DEFAULT_OPTIONS: MessageOptions = { apiReport: false, dtsRollup: false, mainEntryPointFilePath: '' }

const RELEASE_TAG_TESTS: ReadonlyArray<readonly [(tags: StandardModifierTagSet) => boolean, ReleaseTag]> = [
  [(tags) => tags.isPublic(), 'public'],
  [(tags) => tags.isBeta(), 'beta'],
  [(tags) => tags.isAlpha(), 'alpha'],
  [(tags) => tags.isInternal(), 'internal'],
]

const modifierTagsOf = (comment: string): StandardModifierTagSet => releaseTagParser.parseString(docCommentText(comment)).docComment.modifierTagSet

const releaseTagsIn = (comment: string): ReadonlyArray<ReleaseTag> => {
  const tags = modifierTagsOf(comment)
  return RELEASE_TAG_TESTS.filter(([test]) => test(tags)).map(([, tag]) => tag)
}

const messageAt = (id: AnalysisMessageId) => (entry: EntryDeclaration) => (item: string, symbol: string, text?: string, location?: MessageLocation): AnalysisMessage => ({
  category: 'Extractor',
  messageId: id,
  entryPoint: entry.exportPath,
  item,
  symbol,
  ...(text === undefined ? {} : { text }),
  ...locatedFields(location),
})

type CommentInfo = { readonly text: string; readonly start: number }

const commentInfosOf = (graph: DeclarationGraph, file: string, declaration: Declaration): ReadonlyArray<CommentInfo> =>
  Option.toArray(
    Option.map(
      Option.flatMap(HashMap.get(graph.files, file), (scope) => leadingCommentOf(scope, declaration.statementStart)),
      (comment): CommentInfo => ({ text: comment.value, start: comment.start }),
    ),
  )

const commentTextsOf = (graph: DeclarationGraph, file: string, declaration: Declaration): ReadonlyArray<string> =>
  commentInfosOf(graph, file, declaration).map((comment) => comment.text)

const commentInfoAt = (graph: DeclarationGraph, file: string, start: number): Option.Option<CommentInfo> =>
  Option.map(Option.flatMap(HashMap.get(graph.files, file), (scope) => leadingCommentOf(scope, start)), (comment) => ({
    text: comment.value,
    start: comment.start,
  }))

const commentTextAt = (graph: DeclarationGraph, file: string, start: number): Option.Option<string> =>
  Option.map(commentInfoAt(graph, file, start), (comment) => comment.text)

const memberReleaseTagsOf = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<{ readonly path: string; readonly name: string; readonly text: string; readonly file: string; readonly start: number }> =>
  itemDocSitesOf(graph, item).filter((site) => site.path !== item.namePath)

const extraReleaseTagMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> => [
  ...item.declarations.flatMap((declaration) =>
    commentTextsOf(graph, item.file, declaration)
      .filter((text) => releaseTagsIn(text).length > 1)
      .map(() => messageAt('ae-extra-release-tag')(entry)(item.namePath, declaration.declared.name, undefined, declarationLocation(graph, item.file)(declaration))),
  ),
  ...memberReleaseTagsOf(graph, item)
    .filter((site) => releaseTagsIn(site.text).length > 1)
    .map((site) => messageAt('ae-extra-release-tag')(entry)(site.path, site.name, undefined, locationAt(graph, site.file, site.start))),
]

const declaredTagValues = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<string> =>
  Arr.map(item.declarations, (declaration) =>
    Option.getOrElse(Option.map(tagOf(graph, item.file, declaration), (tag): string => tag), () => 'none'),
  )

const isFunctionDeclaration = (declaration: Declaration): boolean => declaration.declared.kind === 'function'

const reportsDifferentTags = (graph: DeclarationGraph, item: ExportedItem): boolean =>
  new Set(declaredTagValues(graph, item)).size > 1 && !Arr.every(item.declarations, isFunctionDeclaration)

const memberTagGroupsOf = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<{ readonly path: string; readonly name: string; readonly tags: ReadonlySet<string>; readonly file: string; readonly start: number }> => {
  const grouped = new Map<string, { readonly path: string; readonly name: string; readonly tags: Set<string>; readonly file: string; readonly start: number }>()
  memberReleaseTagsOf(graph, item).forEach((site) => {
    const existing = grouped.get(site.path)
    const tag = Option.getOrElse(tagOfComment(site.text), (): string => 'none')
    if (existing === undefined) grouped.set(site.path, { path: site.path, name: site.name, tags: new Set([tag]), file: site.file, start: site.start })
    else existing.tags.add(tag)
  })
  return [...grouped.values()]
}

const differentReleaseTagsMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> => [
  ...(reportsDifferentTags(graph, item)
    ? [messageAt('ae-different-release-tags')(entry)(item.namePath, item.name, undefined, itemLocation(graph)(item))]
    : []),
  ...memberTagGroupsOf(graph, item)
    .filter((group) => group.tags.size > 1)
    .map((group) => messageAt('ae-different-release-tags')(entry)(group.path, group.name, undefined, locationAt(graph, group.file, group.start))),
]

const memberStartsOf = (item: ExportedItem): ReadonlyArray<{ readonly name: string; readonly start: number }> =>
  item.declarations.flatMap((declaration) => declaredMembersOf(declaration.declared))

const undocumentedMessages = (options: MessageOptions) => (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> => {
  if (!options.apiReport) return []
  const documented = (comment: string): boolean => commentIsDocumented(comment, options.tsdocConfiguration)
  return [
    ...item.declarations
      .filter((declaration) => !commentTextsOf(graph, item.file, declaration).some(documented))
      .map((declaration) =>
        messageAt('ae-undocumented')(entry)(item.namePath, declaration.declared.name, undefined, declarationLocation(graph, item.file)(declaration))),
    ...memberStartsOf(item)
      .filter((member) => !Option.exists(commentTextAt(graph, item.file, member.start), documented))
      .map((member) => messageAt('ae-undocumented')(entry)(`${item.namePath}.${member.name}`, member.name, undefined, locationAt(graph, item.file, member.start))),
  ]
}

const PREAPPROVED_SUPPORTED_KINDS: ReadonlyArray<Declared['kind']> = ['class', 'enum', 'interface', 'namespace']

const declaresPreapproved = (graph: DeclarationGraph, item: ExportedItem) => (declaration: Declaration): boolean =>
  commentTextsOf(graph, item.file, declaration).some((text) => text.includes('@preapproved'))

const tagIsInternal = (graph: DeclarationGraph, item: ExportedItem) => (declaration: Declaration): boolean =>
  Option.contains(tagOf(graph, item.file, declaration), 'internal')

const preapprovedSupportedDeclaration = (declaration: Declaration): boolean => PREAPPROVED_SUPPORTED_KINDS.includes(declaration.declared.kind)

const internalTagMessage = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem) => (declaration: Declaration): ReadonlyArray<AnalysisMessage> =>
  tagIsInternal(graph, item)(declaration)
    ? []
    : [messageAt('ae-preapproved-bad-release-tag')(entry)(item.namePath, declaration.declared.name, undefined, declarationLocation(graph, item.file)(declaration))]

const preapprovedMessageOf = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem) => (declaration: Declaration): ReadonlyArray<AnalysisMessage> =>
  preapprovedSupportedDeclaration(declaration)
    ? internalTagMessage(graph, entry, item)(declaration)
    : [messageAt('ae-preapproved-unsupported-type')(entry)(item.namePath, declaration.declared.name, undefined, declarationLocation(graph, item.file)(declaration))]

const preapprovedMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  item.declarations.filter(declaresPreapproved(graph, item)).flatMap(preapprovedMessageOf(graph, entry, item))

type DocSite = { readonly file: string; readonly path: string; readonly name: string; readonly text: string; readonly start: number; readonly ownerStart: number }

const literalKeyNameOf = (key: PropertyKey): Option.Option<string> =>
  key.type === 'Literal' ? Option.filter(Option.fromNullishOr(key.value), Predicate.isString) : Option.none()

const keyNameOf = (key: PropertyKey): Option.Option<string> => (key.type === 'Identifier' ? Option.some(key.name) : literalKeyNameOf(key))

const classMemberNames = (node: Class): ReadonlyArray<{ readonly name: string; readonly start: number }> =>
  node.body.body.flatMap((member) => {
    const key = Match.value(member).pipe(
      Match.when({ type: 'MethodDefinition' }, (definition) => Option.some(definition.key)),
      Match.when({ type: 'PropertyDefinition' }, (definition) => Option.some(definition.key)),
      Match.orElse(() => Option.none<PropertyKey>()),
    )
    return Option.toArray(Option.flatMap(key, (present) => Option.map(keyNameOf(present), (name) => ({ name, start: member.start }))))
  })

const interfaceMemberNames = (node: TSInterfaceDeclaration): ReadonlyArray<{ readonly name: string; readonly start: number }> =>
  node.body.body.flatMap((member) => {
    const key = 'key' in member ? Option.some(member.key) : Option.none<PropertyKey>()
    return Option.toArray(Option.flatMap(key, (present) => Option.map(keyNameOf(present), (name) => ({ name, start: member.start }))))
  })

const enumMemberNames = (node: TSEnumDeclaration): ReadonlyArray<{ readonly name: string; readonly start: number }> =>
  node.body.members.flatMap((member) => (member.id.type === 'Identifier' ? [{ name: member.id.name, start: member.start }] : []))

const isModuleBlock = (body: TSModuleDeclaration['body']): body is Extract<TSModuleDeclaration['body'], { readonly type: 'TSModuleBlock' }> =>
  body?.type === 'TSModuleBlock'

const moduleBlockOfDeclaration = (node: TSModuleDeclaration): ReadonlyArray<Statement> =>
  isModuleBlock(node.body) ? node.body.body : []

const identifierLikeName = (id: { readonly type: string; readonly name?: string }): Option.Option<string> =>
  id.type === 'Identifier' ? Option.fromNullishOr(id.name) : Option.none()

const unwrappedExportOf = (node: NestedNode): NestedNode =>
  Match.value(node).pipe(
    Match.when({ type: 'ExportNamedDeclaration', declaration: Match.defined }, (exported) => exported.declaration),
    Match.orElse(() => node),
  )

const statementMemberNames = (statement: Statement): ReadonlyArray<string> =>
  Match.value(unwrappedExportOf(statement)).pipe(
    Match.when({ type: 'VariableDeclaration' }, (variable) =>
      variable.declarations.flatMap((declarator) => Option.toArray(Option.flatMap(Option.fromNullishOr(declarator.id), identifierLikeName)))),
    Match.when({ type: 'VariableDeclarator' }, (declarator) => Option.toArray(Option.flatMap(Option.fromNullishOr(declarator.id), identifierLikeName))),
    Match.when({ type: 'TSModuleDeclaration' }, (module) => Option.toArray(Option.flatMap(Option.fromNullishOr(module.id), identifierLikeName))),
    Match.when({ type: 'TSEnumDeclaration' }, (enum_) => Option.toArray(identifierLikeName(enum_.id))),
    Match.when({ type: 'ClassDeclaration' }, (class_) => Option.toArray(Option.flatMap(Option.fromNullishOr(class_.id), identifierLikeName))),
    Match.when({ type: 'TSInterfaceDeclaration' }, (iface) => Option.toArray(identifierLikeName(iface.id))),
    Match.when({ type: 'TSTypeAliasDeclaration' }, (alias) => Option.toArray(identifierLikeName(alias.id))),
    Match.when({ type: 'TSDeclareFunction' }, (fn) => Option.toArray(Option.flatMap(Option.fromNullishOr(fn.id), identifierLikeName))),
    Match.when({ type: 'FunctionDeclaration' }, (fn) => Option.toArray(Option.flatMap(Option.fromNullishOr(fn.id), identifierLikeName))),
    Match.orElse(() => []),
  )

const moduleMemberNames = (node: TSModuleDeclaration): ReadonlyArray<{ readonly name: string; readonly start: number }> =>
  moduleBlockOfDeclaration(node).flatMap((statement) =>
    statementMemberNames(statement).map((name) => ({ name, start: statement.start })),
  )

const declaredMembersOf = (declared: Declared): ReadonlyArray<{ readonly name: string; readonly start: number }> =>
  Match.value(declared).pipe(
    Match.when({ kind: 'class' }, (class_) => classMemberNames(class_.node)),
    Match.when({ kind: 'interface' }, (iface) => interfaceMemberNames(iface.node)),
    Match.when({ kind: 'enum' }, (enum_) => enumMemberNames(enum_.node)),
    Match.when({ kind: 'namespace' }, (namespace) => moduleMemberNames(namespace.node)),
    Match.orElse(() => []),
  )

type NestedMember = {
  readonly name: string
  readonly start: number
  readonly children: ReadonlyArray<NestedMember>
}

type NestedNode = Statement | DeclarationNode | VariableDeclarator

const nestedMembersOfNode = (node: NestedNode): ReadonlyArray<NestedMember> =>
  Match.value(unwrappedExportOf(node)).pipe(
    Match.when({ type: 'TSModuleDeclaration', global: false }, (module) =>
      moduleBlockOfDeclaration(module).flatMap((statement) =>
        statementMemberNames(statement).map((name): NestedMember => ({
          name,
          start: statement.start,
          children: nestedMembersOfNode(statement),
        })),
      ),
    ),
    Match.when({ type: 'TSEnumDeclaration' }, (enum_) => enumMemberNames(enum_).map((member): NestedMember => ({ ...member, children: [] }))),
    Match.when({ type: 'ClassDeclaration' }, (class_) => classMemberNames(class_).map((member): NestedMember => ({ ...member, children: [] }))),
    Match.when({ type: 'TSInterfaceDeclaration' }, (iface) => interfaceMemberNames(iface).map((member): NestedMember => ({ ...member, children: [] }))),
    Match.orElse(() => []),
  )

const memberDocSitesUnder = (graph: DeclarationGraph, file: string, prefix: string) => (member: NestedMember): ReadonlyArray<DocSite> => {
  const path = `${prefix}.${member.name}`
  return [
    ...Option.toArray(
      Option.map(commentInfoAt(graph, file, member.start), (comment) => ({
        file,
        path,
        name: member.name,
        text: comment.text,
        start: comment.start,
        ownerStart: member.start,
      })),
    ),
    ...member.children.flatMap(memberDocSitesUnder(graph, file, path)),
  ]
}

const memberDocSitesOf = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<DocSite> =>
  item.declarations.flatMap((declaration) =>
    nestedMembersOfNode(declaration.declared.node).flatMap(memberDocSitesUnder(graph, item.file, item.namePath)),
  )

const itemDocSitesOf = (graph: DeclarationGraph, item: ExportedItem): ReadonlyArray<DocSite> => [
  ...item.declarations.flatMap((declaration) =>
    commentInfosOf(graph, item.file, declaration).map((comment) => ({
      file: item.file,
      path: item.namePath,
      name: item.name,
      text: comment.text,
      start: comment.start,
      ownerStart: declarationMessageStart(declaration),
    })),
  ),
  ...memberDocSitesOf(graph, item),
]

const TSDOC_MEANING_SELECTOR = /:(?:class|interface|function|namespace|enum|type|variable|member|\d+)/g

const referenceSegmentsOf = (text: string): ReadonlyArray<string> =>
  text
    .trim()
    .replace(/^[%({]+/, '')
    .replace(TSDOC_MEANING_SELECTOR, '')
    .split(/[).:!#~(\s]+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment !== '')

const referenceRootOf = (text: string): string => referenceSegmentsOf(text)[0] ?? ''

const declarationsFor = (graph: DeclarationGraph, file: string, name: string): ReadonlyArray<Declaration> =>
  Option.getOrElse(
    Option.map(HashMap.get(graph.files, file), (scope) => Option.getOrElse(HashMap.get(scope.declarations, name), () => [])),
    () => [],
  )

const moduleNodeOf = (statement: Statement): Option.Option<TSModuleDeclaration> =>
  Match.value(statement).pipe(
    Match.when({ type: 'TSModuleDeclaration', global: false }, (node) => Option.some(node)),
    Match.when({ type: 'ExportNamedDeclaration' }, (exported) => Option.flatMap(Option.fromNullishOr(exported.declaration), moduleNodeOf)),
    Match.orElse(() => Option.none()),
  )

const namespaceDeclaredOf = (node: TSModuleDeclaration): Option.Option<Declared> =>
  node.id.type === 'Identifier' ? Option.some({ kind: 'namespace', node, name: node.id.name }) : Option.none()

const childNamespacesOf = (declared: Declared): ReadonlyArray<Declared> =>
  declared.kind !== 'namespace' ? [] : moduleBlockOfDeclaration(declared.node).flatMap((statement) => Option.toArray(Option.flatMap(moduleNodeOf(statement), namespaceDeclaredOf)))

const matchingChildrenOf = (declared: Declared, name: string): ReadonlyArray<Declared> =>
  childNamespacesOf(declared).filter((child) => child.name === name)

const resolvesMemberPath = (graph: DeclarationGraph, file: string, name: string, segments: ReadonlyArray<string>): boolean => {
  const declarations = declarationsFor(graph, file, name)
  const walks = (remaining: ReadonlyArray<string>, declared: ReadonlyArray<Declaration>): boolean => {
    const [head, ...tail] = remaining
    if (head === undefined) return true
    return declared.some((declaration) => {
      const found = Arr.findFirst(declaredMembersOf(declaration.declared), (member) => member.name === head)
      return Option.match(found, {
        onNone: () => false,
        onSome: () => walks(tail, matchingChildrenOf(declaration.declared, head).map((child) => ({ declared: child, statementStart: declaration.statementStart }))),
      })
    })
  }
  return walks(segments, declarations)
}

const resolvedReferenceChecks = (graph: DeclarationGraph, segments: ReadonlyArray<string>) => (resolved: ResolvedSymbol): boolean =>
  resolved.kind !== 'local' || resolvesMemberPath(graph, resolved.file, resolved.name, segments.slice(1))

const resolvesReference = (graph: DeclarationGraph, file: string, text: string): boolean => {
  const segments = referenceSegmentsOf(text)
  return Option.getOrElse(
    Option.map(Option.flatMap(Option.fromNullishOr(segments[0]), (root) => (root === '' ? Option.none() : resolveName(graph, file, root))), (resolved) => resolvedReferenceChecks(graph, segments)(resolved)),
    () => false,
  )
}

const secondSegmentOf = (segments: ReadonlyArray<string>): string =>
  Option.getOrElse(Option.fromNullishOr(segments[1]), () => '')

const unresolvedReasonFor = (segments: ReadonlyArray<string>) => (resolved: ResolvedSymbol): string =>
  resolved.kind === 'local'
    ? `No member was found with name "${secondSegmentOf(segments)}"`
    : 'This type of declaration is not supported yet by the resolver'

const unresolvedReferenceReason = (graph: DeclarationGraph, file: string, text: string): string =>
  Match.value(referenceRootOf(text)).pipe(
    Match.when('', () => 'This type of declaration is not supported yet by the resolver'),
    Match.orElse((root) =>
      Option.match(resolveName(graph, file, root), {
        onNone: () => `The package "${graph.packageName}" does not have an export "${root}"`,
        onSome: unresolvedReasonFor(referenceSegmentsOf(text)),
      }),
    ),
  )

const resolvedLocalTarget = (graph: DeclarationGraph, file: string, text: string): Option.Option<{ readonly file: string; readonly name: string }> =>
  Option.flatMap(resolveName(graph, file, referenceRootOf(text)), (resolved) =>
    resolved.kind === 'local' ? Option.some({ file: resolved.file, name: resolved.name }) : Option.none(),
  )

const inheritDocTextOf = (options: MessageOptions, graph: DeclarationGraph, file: string, name: string): Option.Option<string> =>
  Option.firstSomeOf(
    declarationsFor(graph, file, name).map((declaration) =>
      Option.flatMap(commentTextAt(graph, file, declaration.statementStart), (text) => inheritDocReferenceOf(text, options.tsdocConfiguration)),
    ),
  )

const chainCycles = (options: MessageOptions, graph: DeclarationGraph, start: { readonly file: string; readonly name: string }): boolean => {
  const visited = new Set<string>([`${start.file}\u0000${start.name}`])
  const follow = (current: { readonly file: string; readonly name: string }, remaining: number): boolean => {
    if (remaining <= 0) return false
    return Option.match(inheritDocTextOf(options, graph, current.file, current.name), {
      onNone: () => false,
      onSome: (text) =>
        Option.match(resolvedLocalTarget(graph, current.file, text), {
          onNone: () => false,
          onSome: (next) => {
            const key = `${next.file}\u0000${next.name}`
            if (visited.has(key)) return true
            visited.add(key)
            return follow(next, remaining - 1)
          },
        }),
    })
  }
  return follow(start, 16)
}

const isBlankText = (text: string): boolean => text.trim() === ''

const cycleAtSite = (options: MessageOptions, graph: DeclarationGraph, site: DocSite, text: string): boolean =>
  Option.getOrElse(Option.map(resolvedLocalTarget(graph, site.file, text), (target) => chainCycles(options, graph, target)), () => false)

type InheritDocOutcome = { readonly entry: EntryDeclaration; readonly site: DocSite }

const blankMessageOf = (outcome: InheritDocOutcome): ReadonlyArray<AnalysisMessage> => [messageAt('ae-unresolved-inheritdoc-base')(outcome.entry)(outcome.site.path, outcome.site.name)]

const cyclicMessageOf = (outcome: InheritDocOutcome): ReadonlyArray<AnalysisMessage> => [messageAt('ae-cyclic-inherit-doc')(outcome.entry)(outcome.site.path, outcome.site.name)]

const unresolvedMessageOf = (outcome: InheritDocOutcome): ReadonlyArray<AnalysisMessage> => [messageAt('ae-unresolved-inheritdoc-reference')(outcome.entry)(outcome.site.path, outcome.site.name)]

const resolvedMessageOf = (): ReadonlyArray<AnalysisMessage> => []

const INHERIT_DOC_OUTCOMES: Readonly<Record<string, (outcome: InheritDocOutcome) => ReadonlyArray<AnalysisMessage>>> = {
  '100': blankMessageOf,
  '101': blankMessageOf,
  '110': blankMessageOf,
  '111': blankMessageOf,
  '010': cyclicMessageOf,
  '011': cyclicMessageOf,
  '001': resolvedMessageOf,
  '000': unresolvedMessageOf,
}

const withInheritDocUnresolvedText = (graph: DeclarationGraph, site: DocSite, text: string) => (message: AnalysisMessage): AnalysisMessage => {
  const location = locationAt(graph, site.file, site.ownerStart)
  return Match.value(message).pipe(
    Match.when({ category: 'Extractor' }, (extractor) => ({
      ...extractor,
      ...locatedFields(location),
      ...(extractor.messageId === 'ae-unresolved-inheritdoc-reference'
        ? {
            symbol: text,
            text: `The @inheritDoc reference could not be resolved: ${unresolvedReferenceReason(graph, site.file, text)}`,
          }
        : {}),
    })),
    Match.orElse(() => message),
  )
}

const inheritDocMessageAt = (options: MessageOptions, graph: DeclarationGraph, entry: EntryDeclaration, site: DocSite, text: string): ReadonlyArray<AnalysisMessage> => {
  const key = `${Number(isBlankText(text))}${Number(cycleAtSite(options, graph, site, text))}${Number(resolvesReference(graph, site.file, text))}`
  const messages = Option.getOrElse(Option.fromNullishOr(INHERIT_DOC_OUTCOMES[key]), () => unresolvedMessageOf)({ entry, site })
  return messages.map(withInheritDocUnresolvedText(graph, site, text))
}

const inheritDocMessages = (options: MessageOptions, graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  itemDocSitesOf(graph, item).flatMap((site) =>
    Option.match(inheritDocReferenceOf(site.text, options.tsdocConfiguration), {
      onNone: () => [],
      onSome: (text) => inheritDocMessageAt(options, graph, entry, site, text),
    }),
  )

const isBlankLink = (link: string): boolean => link.trim() === ''

const isUnresolvedLink = (graph: DeclarationGraph, file: string) => (link: string): boolean => !resolvesReference(graph, file, link)

const unresolvedLinkMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  itemDocSitesOf(graph, item).flatMap((site) =>
    linksOf(site.text)
      .filter((link) => !isBlankLink(link) && isUnresolvedLink(graph, site.file)(link))
      .map((link) =>
        messageAt('ae-unresolved-link')(entry)(
          site.path,
          link,
          `The @link reference could not be resolved: ${unresolvedReferenceReason(graph, site.file, link)}`,
          locationAt(graph, site.file, site.ownerStart),
        ),
      ),
  )

type AccessorEntry = { readonly name: string; readonly accessor: 'get' | 'set'; readonly start: number; readonly static: boolean }

const memberNameOf = (key: PropertyKey): Option.Option<string> => (key.type === 'Identifier' ? Option.some(key.name) : Option.none())

const ACCESSOR_WORDS: ReadonlyArray<readonly [string, 'get' | 'set']> = [
  ['get', 'get'],
  ['set', 'set'],
]

const accessorWord = (kind: string): Option.Option<'get' | 'set'> =>
  Option.map(Arr.findFirst(ACCESSOR_WORDS, ([word]) => word === kind), ([, accessor]) => accessor)

const accessorEntryOf = (kind: string, key: PropertyKey, start: number, isStatic: boolean): ReadonlyArray<AccessorEntry> =>
  Option.toArray(Option.flatMap(accessorWord(kind), (word) => Option.map(memberNameOf(key), (name) => ({ name, accessor: word, start, static: isStatic }))))

const interfaceAccessorOf = (member: TSSignature): ReadonlyArray<AccessorEntry> =>
  member.type === 'TSMethodSignature' ? accessorEntryOf(member.kind, member.key, member.start, false) : []

const classAccessorOf = (member: ClassElement): ReadonlyArray<AccessorEntry> =>
  member.type === 'MethodDefinition' ? accessorEntryOf(member.kind, member.key, member.start, member.static) : []

const declaredAccessorsOf = (declared: Declared): ReadonlyArray<AccessorEntry> =>
  Match.value(declared).pipe(
    Match.when({ kind: 'interface' }, (iface) => iface.node.body.body.flatMap(interfaceAccessorOf)),
    Match.when({ kind: 'class' }, (class_) => class_.node.body.body.flatMap(classAccessorOf)),
    Match.orElse(() => []),
  )

const accessorMessages = (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  item.declarations.flatMap((declaration) => {
    const accessors = declaredAccessorsOf(declaration.declared)
    const accessorKey = (accessor: AccessorEntry): string => `${accessor.static ? 'static' : 'instance'}:${accessor.name}`
    const getters = accessors.filter((accessor) => accessor.accessor === 'get').map(accessorKey)
    const setters = accessors.filter((accessor) => accessor.accessor === 'set')
    const missingGetter = setters
      .filter((setter) => !getters.includes(accessorKey(setter)))
      .map((setter) => messageAt('ae-missing-getter')(entry)(item.namePath, setter.name, undefined, locationAt(graph, item.file, setter.start)))
    const setterDocs = setters
      .filter((setter) => getters.includes(accessorKey(setter)) && Option.isSome(commentTextAt(graph, item.file, setter.start)))
      .map((setter) => messageAt('ae-setter-with-docs')(entry)(item.namePath, setter.name, undefined, locationAt(graph, item.file, setter.start)))
    return [...missingGetter, ...setterDocs]
  })

const tsdocMessageIdOf = (messageId: string): TSDocMessageId => `tsdoc-${messageId.replace(/^tsdoc-/, '')}`

const tsdocMessages = (options: MessageOptions, graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> =>
  itemDocSitesOf(graph, item).flatMap((site) => {
    const fileText = Option.getOrElse(Option.map(HashMap.get(graph.files, site.file), (scope) => scope.text), () => '')
    return docCommentIssuesOf(site.text, options.tsdocConfiguration).map((issue) => {
      const position = offsetPositionOf(fileText, site.start + issue.pos)
      return {
        category: 'TSDoc' as const,
        messageId: tsdocMessageIdOf(issue.messageId),
        text: issue.text,
        entryPoint: entry.exportPath,
        item: site.path,
        symbol: site.name,
        sourceFile: site.file,
        line: position.line,
        column: position.column,
      }
    })
  })

const documentationMessages = (options: MessageOptions) => (graph: DeclarationGraph, entry: EntryDeclaration, item: ExportedItem): ReadonlyArray<AnalysisMessage> => [
  ...tsdocMessages(options, graph, entry, item),
  ...extraReleaseTagMessages(graph, entry, item),
  ...differentReleaseTagsMessages(graph, entry, item),
  ...undocumentedMessages(options)(graph, entry, item),
  ...preapprovedMessages(graph, entry, item),
  ...inheritDocMessages(options, graph, entry, item),
  ...unresolvedLinkMessages(graph, entry, item),
  ...accessorMessages(graph, entry, item),
]

const PACKAGE_TAG_PATTERN = /@packageDocumentation(?![\w-])/i

const firstLineOf = (value: string): string => value.trim().split('\n')[0] ?? ''

const misplacedPackageTagMessages = (graph: DeclarationGraph, entry: EntryDeclaration): ReadonlyArray<AnalysisMessage> =>
  graph.files.pipe(HashMap.values, Arr.fromIterable).flatMap((fileScope) => {
    const docComments = fileScope.comments.filter(isDocComment)
    const allowedFirst = fileScope.path === entry.declarationFile ? 1 : 0
    return docComments
      .slice(allowedFirst)
      .filter((comment) => PACKAGE_TAG_PATTERN.test(comment.value))
      .map((comment) => messageAt('ae-misplaced-package-tag')(entry)(entry.exportPath, firstLineOf(comment.value), undefined, locationAt(graph, fileScope.path, comment.start)))
  })

const scansImports = (resolution: Resolution): ReadonlyArray<ImportReference> =>
  resolution.scans.pipe(HashMap.values, Arr.fromIterable, Arr.flatMap((scan) => scan.imports))

const declarationAtOffset = (graph: DeclarationGraph, file: string, offset: number): Declaration | undefined =>
  Option.getOrElse(
    Option.flatMap(HashMap.get(graph.files, file), (scope) =>
      Arr.findFirst(
        scope.declarations.pipe(HashMap.values, Arr.fromIterable, Arr.flatMap((declarations) => declarations)),
        (declaration) => declaration.statementStart <= offset && offset <= declaration.declared.node.end,
      ),
    ),
    () => undefined,
  )

const unresolvedImportPathMessages = (resolution: Resolution, entry: EntryDeclaration, outputs: number): ReadonlyArray<AnalysisMessage> =>
  scansImports(resolution)
    .filter((imported) => imported.qualified)
    .filter((imported) => Option.isSome(resolveFile(resolution.graph, imported.file, imported.specifier)))
    .flatMap((imported) => {
      const owner = declarationAtOffset(resolution.graph, imported.file, imported.start)
      const location =
        owner === undefined
          ? locationAt(resolution.graph, imported.file, imported.start)
          : declarationLocation(resolution.graph, imported.file)(owner)
      const message = messageAt('ae-unresolved-import-path')(entry)(entry.exportPath, imported.specifier, undefined, location)
      return Array.from({ length: Math.max(1, outputs) }, () => message)
    })

const WRONG_INPUT_SUFFIXES: ReadonlyArray<string> = ['.d.ts', '.d.mts', '.d.cts']

const hasDeclarationSuffix = (file: string): boolean => WRONG_INPUT_SUFFIXES.some((suffix) => file.endsWith(suffix))

const standaloneTsdocMessages = (
  options: MessageOptions,
  graph: DeclarationGraph,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
): ReadonlyArray<AnalysisMessage> => {
  const covered = new Set(
    consumable.pipe(
      HashMap.values,
      Arr.fromIterable,
      Arr.flatMap((item) => itemDocSitesOf(graph, item)),
      Arr.map((site) => `${site.file}\u0000${site.start}`),
    ),
  )
  return graph.files.pipe(
    HashMap.toEntries,
    Arr.fromIterable,
    Arr.flatMap(([file, scope]) =>
      scope.comments
        .filter(isDocComment)
        .filter((comment) => !covered.has(`${file}\u0000${comment.start}`))
        .flatMap((comment) =>
          docCommentIssuesOf(comment.value, options.tsdocConfiguration).map((issue) => {
            const position = offsetPositionOf(scope.text, comment.start + issue.pos)
            return {
              category: 'TSDoc' as const,
              messageId: tsdocMessageIdOf(issue.messageId),
              text: issue.text,
              entryPoint: entry.exportPath,
              item: entry.exportPath,
              symbol: '',
              sourceFile: file,
              line: position.line,
              column: position.column,
            }
          }),
        ),
    ),
  )
}

const configuredWrongInputMessages = (entry: EntryDeclaration) => (configured: string): ReadonlyArray<AnalysisMessage> =>
  hasDeclarationSuffix(configured) ? [] : [messageAt('ae-wrong-input-file-type')(entry)(entry.exportPath, configured)]

const graphWrongInputMessages = (graph: DeclarationGraph, entry: EntryDeclaration): ReadonlyArray<AnalysisMessage> =>
  graph.files.pipe(HashMap.keys, Arr.fromIterable)
    .filter((file) => !hasDeclarationSuffix(file))
    .map((file) => messageAt('ae-wrong-input-file-type')(entry)(entry.exportPath, file, undefined, locationAt(graph, file, 0)))

const configuredPathOf = (options: MessageOptions): string => Option.getOrElse(Option.fromNullishOr(options.mainEntryPointFilePath), () => '')

const wrongInputFileTypeMessages = (options: MessageOptions, graph: DeclarationGraph) => (entry: EntryDeclaration): ReadonlyArray<AnalysisMessage> => {
  const configured = configuredPathOf(options)
  return configured === '' ? graphWrongInputMessages(graph, entry) : configuredWrongInputMessages(entry)(configured)
}

const outputEnabled = (options: MessageOptions): boolean => options.apiReport || options.dtsRollup === true

const countOf = (configured: number | undefined, fallback: number): number => configured ?? fallback

const enabledCount = (enabled: boolean | undefined): number => (enabled === true ? 1 : 0)

const importPathCountOf = (options: MessageOptions): number =>
  countOf(options.apiReportVariantCount, enabledCount(options.apiReport)) +
  countOf(options.dtsRollupOutputCount, enabledCount(options.dtsRollup))

const importPathMessages = (options: MessageOptions, resolution: Resolution, entry: EntryDeclaration): ReadonlyArray<AnalysisMessage> =>
  outputEnabled(options)
    ? unresolvedImportPathMessages(resolution, entry, importPathCountOf(options))
    : []

const fileMessages = (options: MessageOptions, resolution: Resolution, entry: EntryDeclaration): ReadonlyArray<AnalysisMessage> => [
  ...misplacedPackageTagMessages(resolution.graph, entry),
  ...importPathMessages(options, resolution, entry),
  ...wrongInputFileTypeMessages(options, resolution.graph)(entry),
]

const itemMessages = (
  options: MessageOptions,
  resolution: Resolution,
  entry: EntryDeclaration,
  consumable: HashMap.HashMap<string, ExportedItem>,
  item: ExportedItem,
): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> => {
  const tags = effectiveTagsOf(resolution.graph, item)
  const maxTag = maxTagOf(tags)
  return Effect.map(referenceMessages(resolution, entry, consumable, item), (references) => [
    ...missingTagMessages(resolution.graph, entry, item),
    ...underscoreMessages(resolution.graph, maxTag, entry, item),
    ...mixedMessages(resolution.graph, entry, item, maxTag, tags),
    ...references,
    ...documentationMessages(options)(resolution.graph, entry, item),
  ])
}

const entryMessages = (options: MessageOptions) => (resolution: Resolution, entry: EntryDeclaration): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable> => {
  const consumable = mergeByKey(itemList(resolution.graph, entry.declarationFile))
  return Effect.map(
    Effect.forEach(
      consumable.pipe(HashMap.values, Arr.fromIterable),
      (item) => itemMessages(options, resolution, entry, consumable, item),
      { concurrency: 1 },
    ),
    (parts) => [...parts.flat(), ...standaloneTsdocMessages(options, resolution.graph, entry, consumable), ...fileMessages(options, resolution, entry)],
  )
}

const messageText = (message: AnalysisMessage): string => (message.category === 'Extractor' ? '' : message.text)

const sourceOrEmpty = (sourceFile: string | undefined): string => sourceFile ?? ''
const messageSource = (message: AnalysisMessage): string => sourceOrEmpty(message.sourceFile)

const messageLine = (message: AnalysisMessage): string => (message.line === undefined ? '' : String(message.line))

const messageColumn = (message: AnalysisMessage): string => (message.column === undefined ? '' : String(message.column))

const messageKey = (message: AnalysisMessage): string =>
  [
    message.category,
    message.messageId,
    message.entryPoint,
    message.item,
    message.symbol,
    messageText(message),
    messageSource(message),
    messageLine(message),
    messageColumn(message),
  ].join('\u0000')

const deduped = (messages: ReadonlyArray<AnalysisMessage>): ReadonlyArray<AnalysisMessage> =>
  Arr.dedupeWith(messages, (left, right) =>
    left.messageId === 'ae-unresolved-import-path' ? false : messageKey(left) === messageKey(right),
  )

const analysisMessageOrder: Order.Order<AnalysisMessage> = Order.combineAll([
  Order.mapInput(Order.String, (message: AnalysisMessage) => message.messageId),
  Order.mapInput(Order.String, (message: AnalysisMessage) => message.entryPoint),
  Order.mapInput(Order.String, (message: AnalysisMessage) => message.item),
  Order.mapInput(Order.String, (message: AnalysisMessage) => message.symbol),
])

const messagesFor = (graph: DeclarationGraph, options: MessageOptions): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable, DeclarationParser | DeclarationTypeProbeId> =>
  Effect.gen(function* () {
    const probe = yield* DeclarationTypeProbe
    return yield* probe.withProbe(graph, options.probeSource, (session) =>
      Effect.gen(function* () {
        const resolution = yield* resolutionOf(graph, session)
        const entries = yield* Effect.forEach(
          graph.entryPoints,
          (entry) => entryMessages(options)(resolution, entry),
          { concurrency: 1 },
        )
        return Arr.sort(deduped(entries.flat()), analysisMessageOrder)
      }),
    )
  })

export const messagesOfGraphWith = (options: MessageOptions): ((graph: DeclarationGraph) => Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable, DeclarationParser | DeclarationTypeProbeId>) =>
  (graph) => messagesFor(graph, options)

export const messagesOfGraph = (graph: DeclarationGraph): Effect.Effect<ReadonlyArray<AnalysisMessage>, CompilerUnavailable, DeclarationParser | DeclarationTypeProbeId> =>
  messagesFor(graph, DEFAULT_OPTIONS)

export const resolveMessagesWith = (options: MessageOptions): ((declarations: Declarations) => Effect.Effect<ReadonlyArray<AnalysisMessage>, UnsupportedDeclaration | CompilerUnavailable, DeclarationParser | DeclarationTypeProbeId>) =>
  (declarations) => Effect.flatMap(declarationGraph(declarations), (graph) => messagesFor(graph, options))

export const resolveMessages = (declarations: Declarations): Effect.Effect<ReadonlyArray<AnalysisMessage>, UnsupportedDeclaration | CompilerUnavailable, DeclarationParser | DeclarationTypeProbeId> =>
  Effect.flatMap(declarationGraph(declarations), (graph) => messagesFor(graph, DEFAULT_OPTIONS))
