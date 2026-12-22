import { Array as Arr, Match, Option, Predicate, Schema } from 'effect'
import type { ApiItem, ApiModel } from '../model/api-model.schema.js'
import type { Comment, Statement, TSQualifiedName } from 'oxc-parser'

export type RollupVariantName = 'alpha' | 'beta' | 'public'

export type TrimTag = 'none' | '@internal' | '@alpha' | '@beta' | '@public'

export type IncompatibleReleaseTag = {
  readonly name: string
  readonly referenced: string
}

export type TagNode = {
  readonly tag: TrimTag
  readonly members: ReadonlyMap<string, TagNode>
  readonly kindTags?: ReadonlyMap<ApiItem['kind'], TrimTag>
}

export type TagTree = ReadonlyMap<string, TagNode>

export type TrimmingRequest = {
  readonly text: string
  readonly statements: ReadonlyArray<Statement>
  readonly comments: ReadonlyArray<Comment>
  readonly tags: TagTree | ReadonlyMap<string, TrimTag>
  readonly variant: RollupVariantName
  readonly omitTrimmingComments?: boolean
}

export type TrimmingResult = {
  readonly code: string
  readonly incompatible: ReadonlyArray<IncompatibleReleaseTag>
  readonly exportedNames: ReadonlyArray<string>
}

const TAG_RANK: Readonly<Record<TrimTag, number>> = { '@internal': 0, '@alpha': 1, '@beta': 2, '@public': 3, none: 3 }

const VARIANT_RANK: Readonly<Record<RollupVariantName, number>> = { public: 3, beta: 2, alpha: 1 }

const isFlatTags = (tags: TagTree | ReadonlyMap<string, TrimTag>): tags is ReadonlyMap<string, TrimTag> => {
  for (const value of tags.values()) return typeof value === 'string'
  return false
}

const treeOf = (tags: TagTree | ReadonlyMap<string, TrimTag>): TagTree =>
  isFlatTags(tags) ? new Map([...tags].map(([name, tag]) => [name, { tag, members: new Map() }])) : tags

const membersAt = (tree: TagTree, path: ReadonlyArray<string>): ReadonlyMap<string, TagNode> =>
  path.reduce<ReadonlyMap<string, TagNode>>((current, segment) => Option.getOrElse(Option.map(Option.fromNullishOr(current.get(segment)), (node) => node.members), () => new Map()), tree)

const tagOfNode = (node: TagNode | undefined, kind: ApiItem['kind'] | undefined): TrimTag =>
  node === undefined
    ? 'none'
    : Option.getOrElse(
        Option.flatMap(Option.fromNullishOr(kind), (present) => Option.fromNullishOr(node.kindTags?.get(present))),
        () => node.tag,
      )

const tagForKindAt = (tags: TagTree | ReadonlyMap<string, TrimTag>, path: ReadonlyArray<string>, name: string, kind: ApiItem['kind'] | undefined): TrimTag =>
  tagOfNode(membersAt(treeOf(tags), path).get(name), kind)

const tagAt = (tags: TagTree | ReadonlyMap<string, TrimTag>, path: ReadonlyArray<string>, name: string): TrimTag =>
  tagForKindAt(tags, path, name, undefined)

const visibleTag = (variant: RollupVariantName) => (tag: TrimTag): boolean => TAG_RANK[tag] >= VARIANT_RANK[variant]

const sliceOf = (text: string) => (statement: { readonly start: number; readonly end: number }): string => text.slice(statement.start, statement.end)

const idNameOf = (id: { readonly name: string } | null): ReadonlyArray<string> => (id === null ? [] : [id.name])

type TSModuleDeclarationLike = Extract<Statement, { readonly type: 'TSModuleDeclaration' }>

const identifierFieldName = (node: { readonly type: string; readonly name?: string }): Option.Option<string> =>
  node.type === 'Identifier' ? Option.fromNullishOr(node.name) : Option.none()

type NamespaceId = TSModuleDeclarationLike['id'] | TSQualifiedName | TSQualifiedName['left'] | TSQualifiedName['right']

const namespaceNameOf = (id: NamespaceId | undefined): ReadonlyArray<string> =>
  Match.value(id).pipe(
    Match.when({ type: 'Identifier' }, (identifier) => [identifier.name]),
    Match.when({ type: 'TSQualifiedName' }, (qualified) => [
      ...namespaceNameOf(qualified.left),
      ...namespaceNameOf(qualified.right),
    ]),
    Match.orElse(() => []),
  )

const moduleNameOf = (declaration: TSModuleDeclarationLike | null): ReadonlyArray<string> =>
  declaration === null ? [] : namespaceNameOf(declaration.id)

const NAMED_READERS: ReadonlyArray<(statement: Statement) => ReadonlyArray<string>> = [
  (statement) => (statement.type === 'ClassDeclaration' ? idNameOf(statement.id) : []),
  (statement) => (statement.type === 'TSInterfaceDeclaration' ? idNameOf(statement.id) : []),
  (statement) => (statement.type === 'TSTypeAliasDeclaration' ? idNameOf(statement.id) : []),
  (statement) => (statement.type === 'FunctionDeclaration' ? idNameOf(statement.id) : []),
  (statement) => (statement.type === 'TSDeclareFunction' ? idNameOf(statement.id) : []),
  (statement) => (statement.type === 'TSEnumDeclaration' ? idNameOf(statement.id) : []),
  (statement) => (statement.type === 'TSModuleDeclaration' ? moduleNameOf(statement) : []),
  (statement) => (statement.type === 'TSImportEqualsDeclaration' ? idNameOf(statement.id) : []),
]

type DeclarationNode = NonNullable<Extract<Statement, { readonly type: 'ExportNamedDeclaration' }>['declaration']>

const variableDeclarationNames = (declaration: Extract<DeclarationNode, { readonly type: 'VariableDeclaration' }>): ReadonlyArray<string> =>
  declaration.declarations.flatMap((declarator) => idNameOf(declarator.id.type === 'Identifier' ? declarator.id : null))

const DECLARATION_READERS: ReadonlyArray<(declaration: DeclarationNode) => ReadonlyArray<string>> = [
  (declaration) => (declaration.type === 'ClassDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSInterfaceDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSTypeAliasDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'FunctionDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSDeclareFunction' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSEnumDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSModuleDeclaration' ? moduleNameOf(declaration) : []),
  (declaration) => (declaration.type === 'VariableDeclaration' ? variableDeclarationNames(declaration) : []),
]

const declarationNames = (declaration: DeclarationNode): ReadonlyArray<string> => DECLARATION_READERS.flatMap((read) => read(declaration))

const isVariableDeclaration = (statement: Statement): statement is Extract<Statement, { readonly type: 'VariableDeclaration' }> =>
  statement.type === 'VariableDeclaration'

const variableNamesOf = (statement: Statement): ReadonlyArray<string> =>
  isVariableDeclaration(statement) ? statement.declarations.flatMap((declarator) => idNameOf(declarator.id.type === 'Identifier' ? declarator.id : null)) : []

const declaredOfExport = (statement: Extract<Statement, { readonly type: 'ExportNamedDeclaration' }>): DeclarationNode | null => statement.declaration ?? null

const exportedDeclaration = (statement: Statement): DeclarationNode | null =>
  statement.type === 'ExportNamedDeclaration' ? declaredOfExport(statement) : null

const statementKindOf = (statement: Statement): ApiItem['kind'] | undefined => {
  const declaration = exportedDeclaration(statement) ?? statement
  return Match.value(declaration.type).pipe(
    Match.when('ClassDeclaration', (): ApiItem['kind'] => 'class'),
    Match.when('TSInterfaceDeclaration', (): ApiItem['kind'] => 'interface'),
    Match.when('TSTypeAliasDeclaration', (): ApiItem['kind'] => 'typeAlias'),
    Match.when('FunctionDeclaration', (): ApiItem['kind'] => 'function'),
    Match.when('TSDeclareFunction', (): ApiItem['kind'] => 'function'),
    Match.when('TSEnumDeclaration', (): ApiItem['kind'] => 'enum'),
    Match.when('TSModuleDeclaration', (): ApiItem['kind'] => 'namespace'),
    Match.when('VariableDeclaration', (): ApiItem['kind'] => 'variable'),
    Match.orElse((): ApiItem['kind'] | undefined => undefined),
  )
}

const exportedDeclarationNames = (statement: Statement): ReadonlyArray<string> =>
  Option.getOrElse(Option.map(Option.fromNullishOr(exportedDeclaration(statement)), declarationNames), () => [])

const declaredNamesOfStatement = (statement: Statement): ReadonlyArray<string> => [...NAMED_READERS.flatMap((read) => read(statement)), ...variableNamesOf(statement)]

const allDeclaredNamesOf = (statement: Statement): ReadonlyArray<string> => [...declaredNamesOfStatement(statement), ...exportedDeclarationNames(statement)]

const specifiersOf = (statement: Statement) => (statement.type === 'ExportNamedDeclaration' ? statement.specifiers : [])

const specifierLocalNameOf = (specifier: { readonly local: { readonly type: string; readonly name?: string } }): ReadonlyArray<string> =>
  Option.toArray(identifierFieldName(specifier.local))

const aliasNamesOf = (statement: Statement): ReadonlyArray<string> => specifiersOf(statement).flatMap(specifierLocalNameOf)

const exportedNameOfSpecifier = (specifier: { readonly exported: { readonly type: string; readonly name?: string } }): ReadonlyArray<string> =>
  Option.toArray(identifierFieldName(specifier.exported))

const EXPORT_MODIFIER_KINDS: ReadonlySet<string> = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration', 'ExportAllDeclaration', 'TSExportAssignment'])

const hasExportModifier = (statement: Statement): boolean => EXPORT_MODIFIER_KINDS.has(statement.type)

const hasSpecifiers = (statement: Statement): boolean => specifiersOf(statement).length > 0

const isDirectlyExported = (statement: Statement): boolean => hasExportModifier(statement) || hasSpecifiers(statement)

const isImport = (statement: Statement): boolean => statement.type === 'ImportDeclaration'

const importBindingsOf = (statement: Statement): ReadonlyArray<string> =>
  statement.type === 'ImportDeclaration' ? statement.specifiers.flatMap((specifier) => [specifier.local.name]) : []

const statementExportedNames = (statement: Statement): ReadonlyArray<string> => [
  ...exportedDeclarationNames(statement),
  ...specifiersOf(statement).flatMap(exportedNameOfSpecifier),
]

const commentsBefore = (request: TrimmingRequest) => (start: number): Option.Option<Comment> =>
  Arr.last(request.comments.filter((comment) => comment.end <= start && /^\s*$/.test(request.text.slice(comment.end, start))))

const leadingCommentTextOf = (request: TrimmingRequest) => (statement: Statement): string =>
  Option.getOrElse(
    Option.map(commentsBefore(request)(statement.start), (comment) => `${request.text.slice(comment.start, comment.end)}\n`),
    () => '',
  )

const annotatedSliceOf = (request: TrimmingRequest) => (statement: Statement): string =>
  `${leadingCommentTextOf(request)(statement)}${sliceOf(request.text)(statement)}`

const isJsonObject = Schema.is(Schema.JsonObject)

const jsonOf = (statement: Statement): Option.Option<Schema.Json> =>
  Schema.encodeUnknownOption(Schema.Json)(statement)

const objectChildrenOf = (value: Schema.Json): ReadonlyArray<Schema.Json> => (isJsonObject(value) ? Object.values(value) : [])

const childValuesOf = (value: Schema.Json): ReadonlyArray<Schema.Json> => (Array.isArray(value) ? value : objectChildrenOf(value))

const jsonObjectOf = (value: Schema.Json): Option.Option<Schema.JsonObject> => (isJsonObject(value) ? Option.some(value) : Option.none())

const identifierObjectOf = (value: Schema.Json): Option.Option<Schema.JsonObject> =>
  Option.flatMap(jsonObjectOf(value), (object) => (object['type'] === 'Identifier' ? Option.some(object) : Option.none()))

const identifierNameIn = (value: Schema.Json): ReadonlyArray<string> =>
  Option.toArray(
    Option.flatMap(identifierObjectOf(value), (object) => Option.filter(Option.fromNullishOr(object['name']), Predicate.isString)),
  )

const identifierNamesIn = (value: Schema.Json, into: Set<string>): Set<string> => {
  identifierNameIn(value).forEach((name) => into.add(name))
  childValuesOf(value).forEach((child) => identifierNamesIn(child, into))
  return into
}

const referencesOf = (statement: Statement): ReadonlyArray<string> =>
  Option.getOrElse(Option.map(jsonOf(statement), (value) => [...identifierNamesIn(value, new Set())]), () => [])

const isModuleDeclarationNode = (node: DeclarationNode): node is TSModuleDeclarationLike => node.type === 'TSModuleDeclaration'

const moduleDeclarationField = (statement: Extract<Statement, { readonly type: 'ExportNamedDeclaration' }>): TSModuleDeclarationLike | null =>
  Option.getOrElse(Option.map(Option.filter(Option.fromNullishOr(statement.declaration), isModuleDeclarationNode), (declaration) => declaration), () => null)

const exportedModuleOf = (statement: Statement): TSModuleDeclarationLike | null =>
  statement.type === 'ExportNamedDeclaration' ? moduleDeclarationField(statement) : null

const moduleDeclarationOf = (statement: Statement): TSModuleDeclarationLike | null =>
  statement.type === 'TSModuleDeclaration' ? statement : exportedModuleOf(statement)

const isModuleBlock = (body: TSModuleDeclarationLike['body']): body is Extract<TSModuleDeclarationLike['body'], { readonly type: 'TSModuleBlock' }> =>
  body?.type === 'TSModuleBlock'

const moduleBlockContent = (module: TSModuleDeclarationLike): ReadonlyArray<Statement> =>
  isModuleBlock(module.body) ? module.body.body : []

const openValid = (open: number): boolean => open >= 0

const closeAfter = (open: number) => (close: number): boolean => close > open

const braceRangeOf = (request: TrimmingRequest) => (statement: Statement): Option.Option<{ readonly open: number; readonly close: number }> => {
  const range = { open: request.text.indexOf('{', statement.start), close: request.text.lastIndexOf('}', statement.end) }
  return Option.filter(Option.filter(Option.some(range), (candidate) => openValid(candidate.open)), (candidate) => closeAfter(candidate.open)(candidate.close))
}

const specifierKept = (keptLocalNames: ReadonlySet<string>) => (specifier: { readonly local: { readonly type: string; readonly name?: string } }): boolean =>
  specifierLocalNameOf(specifier).some((name) => keptLocalNames.has(name))

const rewrittenTextOf = (request: TrimmingRequest) => (statement: Statement) => (specifiers: ReadonlyArray<{ readonly start: number; readonly end: number }>, kept: ReadonlyArray<{ readonly start: number; readonly end: number }>): Option.Option<string> =>
  Option.map(Option.all([Arr.head(specifiers), Arr.last(specifiers)]), ([first, last]) => {
    const prefix = request.text.slice(statement.start, first.start)
    const suffix = request.text.slice(last.end, statement.end)
    return `${prefix}${kept.map(sliceOf(request.text)).join(', ')}${suffix}`
  })

const emptyOrRewrite = (request: TrimmingRequest) => (statement: Statement) => (specifiers: ReadonlyArray<{ readonly start: number; readonly end: number }>, kept: ReadonlyArray<{ readonly start: number; readonly end: number }>): Option.Option<string> =>
  kept.length === 0 ? Option.some('') : rewrittenTextOf(request)(statement)(specifiers, kept)

const unchangedOrRewrite = (request: TrimmingRequest) => (statement: Statement) => (specifiers: ReadonlyArray<{ readonly start: number; readonly end: number }>, kept: ReadonlyArray<{ readonly start: number; readonly end: number }>): Option.Option<string> =>
  kept.length === specifiers.length ? Option.none() : emptyOrRewrite(request)(statement)(specifiers, kept)

const rewrittenSpecifiers = (request: TrimmingRequest) => (statement: Statement, keptLocalNames: ReadonlySet<string>): Option.Option<string> => {
  const specifiers = specifiersOf(statement)
  const kept = specifiers.filter(specifierKept(keptLocalNames))
  return specifiers.length === 0 ? Option.none() : unchangedOrRewrite(request)(statement)(specifiers, kept)
}

type RetainedScope = {
  readonly exported: ReadonlyArray<Statement>
  readonly keptNames: ReadonlySet<string>
  readonly declarations: ReadonlyMap<string, ReadonlyArray<Statement>>
}

const declarationsByNameOf = (statements: ReadonlyArray<Statement>): ReadonlyMap<string, ReadonlyArray<Statement>> =>
  statements.reduce((grouped, statement) => {
    allDeclaredNamesOf(statement).forEach((name) => grouped.set(name, [...(grouped.get(name) ?? []), statement]))
    return grouped
  }, new Map<string, ReadonlyArray<Statement>>())

const visibilityNamesOf = (statement: Statement): ReadonlyArray<string> => [...exportedDeclarationNames(statement), ...aliasNamesOf(statement)]

const isReExport = (statement: Statement): boolean => statement.type === 'ExportNamedDeclaration' && statement.source !== null

const localExportAlias = (statement: Statement): boolean => hasSpecifiers(statement) && !isReExport(statement)

const aliasVisible = (visible: (name: string) => boolean) => (statement: Statement): boolean =>
  localExportAlias(statement) && specifiersOf(statement).some((specifier) => exportedNameOfSpecifier(specifier).some(visible))

const exportAliasVisible = (visible: (name: string) => boolean) => (statement: Statement): boolean => isReExport(statement) || aliasVisible(visible)(statement)

const plainStatement = (statement: Statement): boolean => !localExportAlias(statement) && !isReExport(statement)

const visibleAmong = (visible: (name: string) => boolean) => (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (names: ReadonlyArray<string>): boolean =>
  names.length === 0 || names.some((name) => visible(name) && declarations.has(name))

const plainStatementVisible = (visible: (name: string) => boolean) => (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (statement: Statement): boolean =>
  plainStatement(statement) && visibleAmong(visible)(declarations)(visibilityNamesOf(statement))

const statementVisibleFor = (
  visibleForKind: (name: string, kind: ApiItem['kind'] | undefined) => boolean,
) =>
  (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) =>
  (statement: Statement): boolean => {
    const visible = (name: string): boolean => visibleForKind(name, statementKindOf(statement))
    return exportAliasVisible(visible)(statement) || plainStatementVisible(visible)(declarations)(statement)
  }

const seedsReferences = (statement: Statement): boolean => statement.type !== 'ExportNamedDeclaration' || statement.declaration !== null

const visibleSpecifierLocals = (visible: (name: string) => boolean) => (statement: Statement): ReadonlyArray<string> =>
  specifiersOf(statement)
    .filter((specifier) => exportedNameOfSpecifier(specifier).some(visible))
    .flatMap(specifierLocalNameOf)

const localSpecifierSeedsOf = (visible: (name: string) => boolean) => (statement: Statement, declarations: ReadonlyMap<string, ReadonlyArray<Statement>>): ReadonlyArray<string> =>
  localExportAlias(statement) ? visibleSpecifierLocals(visible)(statement).filter((name) => declarations.has(name)) : []

const referenceSeedsOf = (visible: (name: string) => boolean) => (statement: Statement, declarations: ReadonlyMap<string, ReadonlyArray<Statement>>): ReadonlyArray<string> =>
  seedsReferences(statement) ? referencesOf(statement).filter((name) => declarations.has(name)) : localSpecifierSeedsOf(visible)(statement, declarations)

const seedNamesOf = (statement: Statement, visible: (name: string) => boolean, declarations: ReadonlyMap<string, ReadonlyArray<Statement>>): ReadonlyArray<string> => [
  ...statementExportedNames(statement).filter(visible),
  ...allDeclaredNamesOf(statement),
  ...referenceSeedsOf(visible)(statement, declarations),
]

const declarationReferencesOf = (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (name: string): ReadonlyArray<string> =>
  Option.getOrElse(
    Option.map(Option.fromNullishOr(declarations.get(name)), (matching) =>
      matching.flatMap((declaration) => referencesOf(declaration)).filter((reference) => declarations.has(reference)),
    ),
    () => [],
  )

const expandHelpers = (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (kept: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...kept, ...[...kept].flatMap(declarationReferencesOf(declarations))])

const sameNames = (left: ReadonlySet<string>, right: ReadonlySet<string>): boolean => left.size === right.size && [...left].every((name) => right.has(name))

const helperClosure = (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (current: ReadonlySet<string>): ReadonlySet<string> => {
  const expanded = expandHelpers(declarations)(current)
  return sameNames(current, expanded) ? current : helperClosure(declarations)(expanded)
}

const keptByHelper = (keptHelpers: ReadonlySet<string>) => (statement: Statement): boolean => allDeclaredNamesOf(statement).some((name) => keptHelpers.has(name))

const hiddenDirectExport = (visibleStatement: (statement: Statement) => boolean) => (statement: Statement): boolean =>
  isDirectlyExported(statement) && !visibleStatement(statement)

const keptHelperStatement = (keptHelpers: ReadonlySet<string>, visibleStatement: (statement: Statement) => boolean) => (statement: Statement): boolean =>
  keptByHelper(keptHelpers)(statement) && !hiddenDirectExport(visibleStatement)(statement)

const keptStatementOf = (
  exportedVisible: ReadonlyArray<Statement>,
  keptHelpers: ReadonlySet<string>,
  visibleStatement: (statement: Statement) => boolean,
) => (statement: Statement): boolean =>
  exportedVisible.includes(statement) || keptHelperStatement(keptHelpers, visibleStatement)(statement)

const importBindingNeeded = (references: ReadonlySet<string>, statement: Statement): boolean =>
  importBindingsOf(statement).some((name) => references.has(name))

const retainedInScope = (request: TrimmingRequest) => (path: ReadonlyArray<string>, statements: ReadonlyArray<Statement>, outerDeclarations: ReadonlyMap<string, ReadonlyArray<Statement>>): RetainedScope => {
  const declarations = new Map([...outerDeclarations, ...declarationsByNameOf(statements)])
  const visibleForKind = (name: string, kind: ApiItem['kind'] | undefined): boolean => visibleTag(request.variant)(tagForKindAt(request.tags, path, name, kind))
  const visible = (name: string): boolean => visibleForKind(name, undefined)
  const visibleStatement = statementVisibleFor(visibleForKind)(declarations)
  const exportedVisible = statements
    .filter((statement) => path.length > 0 || isDirectlyExported(statement))
    .filter(visibleStatement)
  const seed = new Set(exportedVisible.flatMap((statement) => seedNamesOf(statement, visible, declarations)))
  const keptHelpers = helperClosure(declarations)(seed)
  const exportedStatements = statements.filter(keptStatementOf(exportedVisible, keptHelpers, visibleStatement))
  const references = new Set(exportedStatements.flatMap(referencesOf))
  const keptImports = statements.filter((statement) => isImport(statement) && importBindingNeeded(references, statement))
  const keptNames = new Set([
    ...exportedStatements.flatMap(allDeclaredNamesOf),
    ...exportedStatements.flatMap(visibleSpecifierLocals(visible)),
    ...exportedStatements.flatMap(exportedDeclarationNames),
  ])
  return { exported: [...keptImports, ...exportedStatements], keptNames, declarations }
}

const renderOnce = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (keptNames: ReadonlySet<string>) => (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (rendered: Set<string>) => (statement: Statement): ReadonlyArray<string> => {
  const lines = renderStatement(request)(path)(keptNames)(declarations)(statement)
  const key = lines.join('\n')
  if (rendered.has(key)) return []
  rendered.add(key)
  return lines
}

const moduleBracesText = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (statement: Statement) => (module: TSModuleDeclarationLike) => (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>): ReadonlyArray<string> =>
  Option.match(braceRangeOf(request)(module), {
    onNone: () => [annotatedSliceOf(request)(statement)],
    onSome: (braces) => {
      const body = scopeTextOf(request)([...path, ...moduleNameOf(module)], moduleBlockContent(module), declarations)
      return [`${leadingCommentTextOf(request)(statement)}${request.text.slice(statement.start, braces.open)}{\n${body}\n}`]
    },
  })

const renderModule = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (statement: Statement) => (module: TSModuleDeclarationLike) => (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>): ReadonlyArray<string> =>
  moduleBlockContent(module).length === 0 ? [annotatedSliceOf(request)(statement)] : moduleBracesText(request)(path)(statement)(module)(declarations)

const renderNonModule = (request: TrimmingRequest) => (statement: Statement) => (keptNames: ReadonlySet<string>): ReadonlyArray<string> =>
  Option.getOrElse(Option.map(rewrittenSpecifiers(request)(statement, keptNames), (text) => (text === '' ? [] : [text])), () => [annotatedSliceOf(request)(statement)])

const renderStatement = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (keptNames: ReadonlySet<string>) => (declarations: ReadonlyMap<string, ReadonlyArray<Statement>>) => (statement: Statement): ReadonlyArray<string> => {
  const module = moduleDeclarationOf(statement)
  return module === null ? renderNonModule(request)(statement)(keptNames) : renderModule(request)(path)(statement)(module)(declarations)
}

const scopeTextOf = (request: TrimmingRequest) => (path: ReadonlyArray<string>, statements: ReadonlyArray<Statement>, outerDeclarations: ReadonlyMap<string, ReadonlyArray<Statement>>): string => {
  const retained = retainedInScope(request)(path, statements, outerDeclarations)
  const rendered = new Set<string>()
  return retained.exported.flatMap(renderOnce(request)(path)(retained.keptNames)(retained.declarations)(rendered)).join('\n')
}

const ownRankOf = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (names: ReadonlyArray<string>, kind: ApiItem['kind'] | undefined): number =>
  Math.max(...names.map((name) => TAG_RANK[tagForKindAt(request.tags, path, name, kind)]))

const isIncompatibleReference = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (names: ReadonlyArray<string>) => (own: number) => (reference: string): boolean =>
  !names.includes(reference) && TAG_RANK[tagAt(request.tags, path, reference)] < own

const incompatibleOfStatement = (request: TrimmingRequest) => (path: ReadonlyArray<string>) => (statement: Statement): ReadonlyArray<IncompatibleReleaseTag> => {
  const names = statementExportedNames(statement)
  const own = ownRankOf(request)(path)(names, statementKindOf(statement))
  return Arr.dedupe(referencesOf(statement).filter(isIncompatibleReference(request)(path)(names)(own))).map((reference) => ({ name: names[0] ?? '', referenced: reference }))
}

const incompatibleWithin = (request: TrimmingRequest) => (path: ReadonlyArray<string>, statements: ReadonlyArray<Statement>): ReadonlyArray<IncompatibleReleaseTag> =>
  statements.flatMap((statement) => (statementExportedNames(statement).length === 0 ? [] : incompatibleOfStatement(request)(path)(statement)))

const excludedCommentsOf = (request: TrimmingRequest, retained: RetainedScope): ReadonlyArray<string> =>
  request.omitTrimmingComments === true
    ? []
    : Arr.dedupe(
        request.statements
          .flatMap(allDeclaredNamesOf)
          .filter((name) => !retained.keptNames.has(name) && !visibleTag(request.variant)(tagAt(request.tags, [], name))),
      ).map((name) => `/* Excluded from this release type: ${name} */`)

export const trimBundle = (request: TrimmingRequest): TrimmingResult => {
  const retained = retainedInScope(request)([], request.statements, new Map())
  const excluded = excludedCommentsOf(request, retained)
  return {
    code: [`${scopeTextOf(request)([], request.statements, new Map())}\n`, ...excluded, 'export { }', ''].join('\n'),
    incompatible: incompatibleWithin(request)([], retained.exported),
    exportedNames: [...retained.keptNames],
  }
}

const TAG_BY_NAME: Readonly<Record<string, TrimTag>> = {
  '@internal': '@internal',
  '@alpha': '@alpha',
  '@beta': '@beta',
  '@public': '@public',
}

const tagNameOf = (releaseTag?: string): TrimTag => Option.getOrElse(Option.fromNullishOr(TAG_BY_NAME[`@${releaseTag ?? 'public'}`]), (): TrimTag => 'none')

const strongerTag = (left: TrimTag, right: TrimTag): TrimTag => (TAG_RANK[left] >= TAG_RANK[right] ? left : right)

const kindTagsFrom = (existing: TagNode | undefined): Map<ApiItem['kind'], TrimTag> => new Map(existing?.kindTags)

const mergedKindTag = (tags: ReadonlyMap<ApiItem['kind'], TrimTag>, kind: ApiItem['kind'], tag: TrimTag): TrimTag => {
  const previous = tags.get(kind)
  return previous === undefined ? tag : strongerTag(previous, tag)
}

const kindTagsOf = (existing: TagNode | undefined, kind: ApiItem['kind'], tag: TrimTag): ReadonlyMap<ApiItem['kind'], TrimTag> => {
  const tags = kindTagsFrom(existing)
  tags.set(kind, mergedKindTag(tags, kind, tag))
  return tags
}

const nestedMembers = (item: ApiItem, members: Map<string, TagNode>): Map<string, TagNode> => {
  if (item.kind === 'namespace') collectTags(item.items, members)
  return members
}

const existingMembersOf = (item: ApiItem, into: Map<string, TagNode>): ReadonlyMap<string, TagNode> =>
  Option.getOrElse(Option.map(Option.fromNullishOr(into.get(item.name)), (node) => node.members), () => new Map())

const membersForItem = (item: ApiItem, into: Map<string, TagNode>): Map<string, TagNode> =>
  nestedMembers(item, new Map(existingMembersOf(item, into)))

const collectTags = (items: ReadonlyArray<ApiItem>, into: Map<string, TagNode>): void => {
  items.forEach((item) => {
    const tag = tagNameOf(item.releaseTag)
    const existing = into.get(item.name)
    into.set(item.name, {
      ...existing,
      tag: existing === undefined ? tag : strongerTag(existing.tag, tag),
      members: membersForItem(item, into),
      kindTags: kindTagsOf(existing, item.kind, tag),
    })
  })
}

export const tagTreeOf = (model: ApiModel): TagTree => {
  const into = new Map<string, TagNode>()
  model.entryPoints.forEach((entry) => collectTags(entry.items, into))
  return into
}

export const tagMapOf = (model: ApiModel): ReadonlyMap<string, TrimTag> => {
  const flat = new Map<string, TrimTag>()
  const visit = (items: ReadonlyArray<ApiItem>): void =>
    items.forEach((item) => {
      flat.set(item.name, tagNameOf(item.releaseTag))
      if (item.kind === 'namespace') visit(item.items)
    })
  model.entryPoints.forEach((entry) => visit(entry.items))
  return flat
}
