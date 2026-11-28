import { Array as Arr, Option } from 'effect'
import type { ApiItem, ApiModel } from '../model/api-model.schema.ts'
import type { Comment, Statement } from 'oxc-parser'

export type RollupVariantName = 'alpha' | 'beta' | 'public'

export type TrimTag = 'none' | '@internal' | '@alpha' | '@beta' | '@public'

export type IncompatibleReleaseTag = {
  readonly name: string
  readonly referenced: string
}

export type TrimmingRequest = {
  readonly text: string
  readonly statements: ReadonlyArray<Statement>
  readonly comments: ReadonlyArray<Comment>
  readonly tags: ReadonlyMap<string, TrimTag>
  readonly variant: RollupVariantName
}

export type TrimmingResult = {
  readonly code: string
  readonly incompatible: ReadonlyArray<IncompatibleReleaseTag>
  readonly exportedNames: ReadonlyArray<string>
}

const TAG_RANK: Readonly<Record<TrimTag, number>> = { '@internal': 0, '@alpha': 1, '@beta': 2, '@public': 3, none: 3 }

const VARIANT_RANK: Readonly<Record<RollupVariantName, number>> = { public: 3, beta: 2, alpha: 1 }

const tagOf = (tags: ReadonlyMap<string, TrimTag>) => (name: string): TrimTag =>
  Option.getOrElse(Option.fromNullishOr(tags.get(name)), (): TrimTag => 'none')

const visibleUnder = (request: TrimmingRequest) => (name: string): boolean => TAG_RANK[tagOf(request.tags)(name)] >= VARIANT_RANK[request.variant]

const idNameOf = (id: { readonly name: string } | null): ReadonlyArray<string> => (id === null ? [] : [id.name])

const identifierNameOf = (id: { readonly type: string; readonly name?: string }): Option.Option<string> =>
  id.type === 'Identifier' ? Option.fromNullishOr(id.name) : Option.none()

const moduleNameOf = (declaration: { readonly id: { readonly type: string; readonly name?: string } }): ReadonlyArray<string> =>
  Option.toArray(identifierNameOf(declaration.id))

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

const isVariableDeclaration = (statement: Statement): statement is Extract<Statement, { readonly type: 'VariableDeclaration' }> =>
  statement.type === 'VariableDeclaration'

const variableNamesOf = (statement: Statement): ReadonlyArray<string> =>
  isVariableDeclaration(statement) ? statement.declarations.flatMap((declarator) => idNameOf(declarator.id.type === 'Identifier' ? declarator.id : null)) : []

type DeclarationNode = NonNullable<Extract<Statement, { readonly type: 'ExportNamedDeclaration' }>['declaration']>

const DECLARATION_READERS: ReadonlyArray<(declaration: DeclarationNode) => ReadonlyArray<string>> = [
  (declaration) => (declaration.type === 'ClassDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSInterfaceDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSTypeAliasDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'FunctionDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSDeclareFunction' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSEnumDeclaration' ? idNameOf(declaration.id) : []),
  (declaration) => (declaration.type === 'TSModuleDeclaration' ? moduleNameOf(declaration) : []),
  (declaration) => (declaration.type === 'VariableDeclaration' ? declaration.declarations.flatMap((declarator) => idNameOf(declarator.id.type === 'Identifier' ? declarator.id : null)) : []),
]

const declarationOfExport = (statement: Extract<Statement, { readonly type: 'ExportNamedDeclaration' }>): DeclarationNode | null => statement.declaration ?? null

const exportedDeclaration = (statement: Statement): DeclarationNode | null =>
  statement.type === 'ExportNamedDeclaration' ? declarationOfExport(statement) : null

const declarationNames = (declaration: DeclarationNode): ReadonlyArray<string> => DECLARATION_READERS.flatMap((read) => read(declaration))

const exportedDeclarationNames = (statement: Statement): ReadonlyArray<string> =>
  Option.getOrElse(Option.map(Option.fromNullishOr(exportedDeclaration(statement)), declarationNames), () => [])

const declaredNamesOfStatement = (statement: Statement): ReadonlyArray<string> => [...NAMED_READERS.flatMap((read) => read(statement)), ...variableNamesOf(statement)]

const aliasNamesOf = (statement: Statement): ReadonlyArray<string> =>
  statement.type === 'ExportNamedDeclaration'
    ? statement.specifiers.filter((specifier) => specifier.exported.type === 'Identifier').map((specifier) => (specifier.exported.type === 'Identifier' ? specifier.exported.name : ''))
    : []

const statementNames = (statement: Statement): ReadonlyArray<string> => [
  ...declaredNamesOfStatement(statement),
  ...exportedDeclarationNames(statement),
  ...aliasNamesOf(statement),
]

const sliceOf = (text: string) => (statement: { readonly start: number; readonly end: number }): string => text.slice(statement.start, statement.end)

const moduleBlockOf = (statement: Statement) => (statement.type === 'TSModuleDeclaration' ? Option.fromNullishOr(statement.body) : Option.none())

const blockMembersOf = (statement: Statement): ReadonlyArray<Statement> =>
  Option.getOrElse(Option.map(moduleBlockOf(statement), (block) => block.body), (): ReadonlyArray<Statement> => [])

const keptByNames = (request: TrimmingRequest) => (names: ReadonlyArray<string>): boolean =>
  Option.match(Arr.head(names), { onNone: () => true, onSome: () => Arr.some(names, (name) => visibleUnder(request)(name)) })

const namespaceMemberKept = (request: TrimmingRequest) => (member: Statement): boolean => keptByNames(request)(statementNames(member))

const openValid = (open: number): boolean => open >= 0

const closeAfter = (open: number) => (close: number): boolean => close > open

const braceRangeOf = (request: TrimmingRequest) => (statement: Statement): Option.Option<{ readonly open: number; readonly close: number }> => {
  const range = { open: request.text.indexOf('{', statement.start), close: request.text.lastIndexOf('}', statement.end) }
  return Option.filter(Option.filter(Option.some(range), (candidate) => openValid(candidate.open)), (candidate) => closeAfter(candidate.open)(candidate.close))
}

const whitespaceOnly = (text: string): boolean => /^\s*$/.test(text)

const directlyPrecedingComment = (request: TrimmingRequest) => (start: number): Option.Option<Comment> =>
  Arr.last(
    request.comments.filter(
      (comment) => comment.end <= start && whitespaceOnly(request.text.slice(comment.end, start)),
    ),
  )

const annotatedSliceOf = (request: TrimmingRequest) => (statement: Statement): string =>
  Option.getOrElse(
    Option.map(directlyPrecedingComment(request)(statement.start), (comment) => `${request.text.slice(comment.start, comment.end)}\n${sliceOf(request.text)(statement)}`),
    () => sliceOf(request.text)(statement),
  )

const rebuiltNamespaceOf = (request: TrimmingRequest) => (statement: Statement): Option.Option<string> =>
  Option.map(braceRangeOf(request)(statement), (range) => {
    const members = blockMembersOf(statement)
    const body = members
      .filter(namespaceMemberKept(request))
      .map((member) => annotatedSliceOf(request)(member))
      .join('\n')
    return `${request.text.slice(statement.start, range.open)}{\n${body}\n}`
  })

const hasMembers = (statement: Statement): boolean => blockMembersOf(statement).length > 0

const namespaceTextOf = (request: TrimmingRequest) => (statement: Statement): string =>
  Option.getOrElse(Option.filter(rebuiltNamespaceOf(request)(statement), () => hasMembers(statement)), () => sliceOf(request.text)(statement))

const keptTopLevel = (request: TrimmingRequest): ReadonlyArray<Statement> =>
  request.statements.filter((statement) => {
    const names = statementNames(statement)
    return names.length === 0 || Arr.some(names, (name) => visibleUnder(request)(name))
  })

const identifierPattern = (name: string): RegExp => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)

const mentions = (code: string, name: string): boolean => identifierPattern(name).test(code)

const withoutOwnSlice = (request: TrimmingRequest, statement: Statement): string =>
  `${request.text.slice(0, statement.start)}\n${request.text.slice(statement.end)}`

const helperRetained = (request: TrimmingRequest) => (statement: Statement): boolean => {
  const names = declaredNamesOfStatement(statement)
  return names.length === 0 || Arr.some(names, (name) => mentions(withoutOwnSlice(request, statement), name))
}

const exportedNameSet = (statements: ReadonlyArray<Statement>): ReadonlySet<string> => new Set(statements.flatMap(aliasNamesOf))

const retainedOnly = (request: TrimmingRequest): ReadonlyArray<Statement> => {
  const exported = exportedNameSet(request.statements)
  const kept = keptTopLevel(request)
  const exportedKept = kept.filter((statement) => Arr.some(statementNames(statement), (name) => exported.has(name)))
  const helpers = kept.filter((statement) => helperRetained(request)(statement))
  return Arr.dedupe([...exportedKept, ...helpers.filter((statement) => !exportedKept.includes(statement))])
}

const incompatibleWithin = (request: TrimmingRequest) => (statements: ReadonlyArray<Statement>): ReadonlyArray<IncompatibleReleaseTag> =>
  statements.flatMap((statement) => {
    const names = statementNames(statement)
    const ownRanks = names.map((name) => TAG_RANK[tagOf(request.tags)(name)])
    if (ownRanks.length === 0) return []
    const ownRank = Math.max(...ownRanks)
    const candidateNames = [...request.tags.keys()].filter((name) => TAG_RANK[tagOf(request.tags)(name)] < ownRank)
    return candidateNames.filter((name) => mentions(sliceOf(request.text)(statement), name)).map((name) => ({ name: names[0] ?? '', referenced: name }))
  })

export const trimBundle = (request: TrimmingRequest): TrimmingResult => {
  const retained = retainedOnly(request)
  return {
    code: `${retained.map((statement) => (statement.type === 'TSModuleDeclaration' ? namespaceTextOf(request)(statement) : annotatedSliceOf(request)(statement))).join('\n')}\n`,
    incompatible: incompatibleWithin(request)(retained),
    exportedNames: retained.flatMap(statementNames),
  }
}

const TAG_BY_NAME: Readonly<Record<string, TrimTag>> = {
  '@internal': '@internal',
  '@alpha': '@alpha',
  '@beta': '@beta',
  '@public': '@public',
}

const tagNameOf = (releaseTag?: string): TrimTag => Option.getOrElse(Option.fromNullishOr(TAG_BY_NAME[`@${releaseTag ?? 'public'}`]), (): TrimTag => 'none')

const collectTags = (items: ReadonlyArray<ApiItem>, into: Map<string, TrimTag>): void => {
  items.forEach((item) => {
    into.set(item.name, tagNameOf(item.releaseTag))
    if (item.kind === 'namespace') collectTags(item.items, into)
  })
}

export const tagMapOf = (model: ApiModel): ReadonlyMap<string, TrimTag> => {
  const into = new Map<string, TrimTag>()
  model.entryPoints.forEach((entry) => collectTags(entry.items, into))
  return into
}
