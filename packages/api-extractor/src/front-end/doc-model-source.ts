import type { TSDocConfiguration } from '@microsoft/tsdoc'
import { HashMap, Match, Option, Predicate, Schema } from 'effect'
import { jsonText, type Json } from '../canonical-json.schema.js'
import type { ReleaseTag } from '../model/doc-comment.schema.js'
import {
  type DeclarationGraph,
  type FileScope,
  exportedNames,
  exportedSymbol,
  type ResolvedSymbol,
  resolveFile,
  resolveName,
} from './declaration-graph.js'
import { isDocComment, renderDocCommentOf, reportCommentMetaOf } from './doc-comment.js'

type JsonRecord = { [key: string]: Json }

export type DocModelSource = {
  readonly packageDocComment: string
  readonly entryPoints: ReadonlyArray<{
    readonly path: string
    readonly members: ReadonlyArray<Json>
  }>
}

export type DocModelSourceRequest = {
  readonly graph: DeclarationGraph
  readonly packageName: string
  readonly projectFolder: string
  readonly tsdocConfiguration?: TSDocConfiguration
  readonly enumMemberOrder: 'by-name' | 'preserve'
  readonly includeForgottenExports?: boolean
}

type OxcNode = {
  readonly type: string
  readonly start: number
  readonly end: number
} & Schema.JsonObject

type DeclarationLike = {
  readonly declared: {
    readonly node: object
    readonly kind: string
    readonly name: string
    readonly constant?: boolean
  }
  readonly statementStart: number
}

const isJsonObjectValue = (value: unknown): value is Schema.JsonObject =>
  Predicate.isObject(value) && !Array.isArray(value)

const isNodeTypeField = (value: Schema.JsonObject): boolean => typeof value['type'] === 'string'
const isNodeStartField = (value: Schema.JsonObject): boolean => typeof value['start'] === 'number'
const isNodeEndField = (value: Schema.JsonObject): boolean => typeof value['end'] === 'number'
const isNodeShape = (value: Schema.JsonObject): boolean =>
  [isNodeTypeField, isNodeStartField, isNodeEndField].every((check) => check(value))

const isNode = (value: unknown): value is OxcNode => isJsonObjectValue(value) && isNodeShape(value)

const fieldOf = (node: OxcNode, key: string): Json | undefined => node[key]

const nodeField = (node: OxcNode, key: string): OxcNode | undefined => {
  const value = fieldOf(node, key)
  return isNode(value) ? value : undefined
}

const isJsonArray = (value: Json | undefined): value is ReadonlyArray<Json> => Array.isArray(value)

const nodeArray = (node: OxcNode, key: string): ReadonlyArray<OxcNode> => {
  const value = fieldOf(node, key)
  return isJsonArray(value) ? value.filter(isNode) : []
}

const stringField = (node: OxcNode, key: string): string | undefined => {
  const value = fieldOf(node, key)
  return typeof value === 'string' ? value : undefined
}

const booleanField = (node: OxcNode, key: string): boolean => fieldOf(node, key) === true

const isSkippedChildKey = (key: string): boolean => key === 'parent' || key === 'span'

const collectObjectChildren = (value: Schema.JsonObject, found: Array<OxcNode>): void => {
  Object.keys(value)
    .filter((key) => !isSkippedChildKey(key))
    .forEach((key) => collectChildNodes(value[key], found))
}

const collectNonArrayChild = (value: Json | undefined, found: Array<OxcNode>): void =>
  Match.value(value).pipe(
    Match.when(isNode, (node) => {
      found.push(node)
      return undefined
    }),
    Match.when(isJsonObjectValue, (object) => collectObjectChildren(object, found)),
    Match.orElse(() => undefined),
  )

const collectArrayChildren = (value: ReadonlyArray<Json>, found: Array<OxcNode>): void => {
  value.forEach((entry) => collectChildNodes(entry, found))
}

const collectChildNodes = (value: Json | undefined, found: Array<OxcNode>): void =>
  isJsonArray(value) ? collectArrayChildren(value, found) : collectNonArrayChild(value, found)

const DIRECT_CHILD_SKIPPED_KEYS = new Set(['type', 'start', 'end', 'parent', 'span'])

const shouldSkipDirectChildKey = (skipKey: string | undefined) => (key: string): boolean =>
  DIRECT_CHILD_SKIPPED_KEYS.has(key) || key === skipKey

const collectDirectChild = (node: OxcNode, found: Array<OxcNode>, skipKey: string | undefined) => (key: string): void => {
  if (shouldSkipDirectChildKey(skipKey)(key)) return
  collectChildNodes(fieldOf(node, key), found)
}

const withNodeRange = (node: OxcNode, child: OxcNode): boolean => within(node, child)

const sortByRange = (left: OxcNode, right: OxcNode): number => left.start - right.start || right.end - left.end

const directChildNodes = (node: OxcNode, skipKey?: string): ReadonlyArray<OxcNode> => {
  const found: Array<OxcNode> = []
  Object.keys(node).forEach(collectDirectChild(node, found, skipKey))
  const byRange = new Map<string, OxcNode>()
  found
    .filter((child) => withNodeRange(node, child))
    .forEach((child) => byRange.set(`${child.type}:${child.start}:${child.end}`, child))
  return [...byRange.values()].sort(sortByRange)
}

const within = (
  outer: { readonly start: number; readonly end: number },
  inner: { readonly start: number; readonly end: number },
): boolean => inner.start >= outer.start && inner.end <= outer.end

const rangeContains = (
  ranges: ReadonlyArray<{ readonly start: number; readonly end: number }>,
  node: { readonly start: number; readonly end: number },
): boolean => ranges.some((range) => within(range, node))

type CommentRecord = FileScope['comments'][number]

const commentBefore = (position: number) => (comment: CommentRecord): boolean =>
  comment.end <= position && comment.start >= 0

const isDocCommentRecord = (comment: CommentRecord | undefined): comment is CommentRecord =>
  comment !== undefined && isDocComment(comment)

const docCommentBefore = (scope: FileScope, position: number): CommentRecord | undefined => {
  const candidates = scope.comments.filter(commentBefore(position))
  const last = candidates[candidates.length - 1]
  return isDocCommentRecord(last) ? last : undefined
}

const commentAttachedAt = (scope: FileScope, position: number) => (comment: CommentRecord): boolean =>
  /^\s*$/.test(scope.text.slice(comment.end, position))

const attachedDocCommentOf = (scope: FileScope, position: number): CommentRecord | undefined =>
  Option.getOrElse(
    Option.fromNullishOr(docCommentBefore(scope, position)).pipe(Option.filter(commentAttachedAt(scope, position))),
    () => undefined,
  )

const attachedCommentOf = (
  scope: FileScope,
  position: number,
  tsdocConfiguration?: TSDocConfiguration,
): { readonly rendered: string; readonly declaredTag: ReleaseTag } | undefined =>
  Option.match(Option.fromNullishOr(attachedDocCommentOf(scope, position)), {
    onNone: () => undefined,
    onSome: (comment) => ({
      rendered: renderDocCommentOf(comment.value, tsdocConfiguration),
      declaredTag: reportCommentMetaOf(tsdocConfiguration)(comment.value).declaredReleaseTag,
    }),
  })

const attachedCommentTextOf = (scope: FileScope, position: number): string | undefined =>
  Option.match(Option.fromNullishOr(attachedDocCommentOf(scope, position)), {
    onNone: () => undefined,
    onSome: (comment) => comment.value,
  })

const releaseNameOf = (tag: ReleaseTag): string => {
  const names: Readonly<Record<ReleaseTag, string>> = {
    none: 'None',
    internal: 'Internal',
    alpha: 'Alpha',
    beta: 'Beta',
    public: 'Public',
  }
  return names[tag]
}

const fallbackParentTag = (parent: ReleaseTag | undefined): ReleaseTag => parent ?? 'public'

const effectiveTag = (declared: ReleaseTag, parent: ReleaseTag | undefined): ReleaseTag =>
  declared === 'none' ? fallbackParentTag(parent) : declared

const addDefinedField = (record: JsonRecord, key: string, value: Json | undefined): JsonRecord => {
  if (value === undefined) return record
  return Object.assign(record, { [key]: value })
}

const jsonObject = (fields: Readonly<Record<string, Json | undefined>>): JsonRecord =>
  Object.entries(fields)
    .reduce<JsonRecord>((record, [key, value]) => addDefinedField(record, key, value), {})

const withTrailingSlash = (folder: string): string => (folder.endsWith('/') ? folder : `${folder}/`)

const withoutRoot = (root: string, file: string): string => (file.startsWith(root) ? file.slice(root.length) : file)

const relativeFileUrlPath = (projectFolder: string, file: string): string =>
  withoutRoot(withTrailingSlash(projectFolder), file).replaceAll('\\', '/')

type BuiltNode = {
  readonly sortKey: string
  readonly fields: JsonRecord
  readonly children?: ReadonlyArray<BuiltNode>
}

const stringFieldOfRecord = (fields: JsonRecord, key: string): string | undefined =>
  Option.getOrElse(Option.fromNullishOr(fields[key]).pipe(Option.filter((value) => typeof value === 'string')), () => undefined)

const isInheritedFileUrl = (fileUrlPath: string | undefined, parent: string | undefined): boolean =>
  fileUrlPath !== undefined && fileUrlPath === parent

const inheritedFieldOf = (
  fileUrlPath: string | undefined,
  parentFileUrlPath: string | undefined,
): Readonly<Record<string, Json | undefined>> => (isInheritedFileUrl(fileUrlPath, parentFileUrlPath) ? { fileUrlPath: undefined } : {})

const membersFieldOf = (node: BuiltNode, nextParentFileUrlPath: string | undefined): JsonRecord =>
  Option.match(Option.fromNullishOr(node.children), {
    onNone: () => ({}),
    onSome: (children) => ({
      members: children
        .slice()
        .sort((left, right) => compareCollated(left.sortKey, right.sortKey))
        .map((child) => toJson(child, nextParentFileUrlPath)),
    }),
  })

const toJson = (node: BuiltNode, parentFileUrlPath?: string): JsonRecord => {
  const fileUrlPath = stringFieldOfRecord(node.fields, 'fileUrlPath')
  const nextParentFileUrlPath = fileUrlPath ?? parentFileUrlPath
  return jsonObject({
    ...node.fields,
    ...inheritedFieldOf(fileUrlPath, parentFileUrlPath),
    ...membersFieldOf(node, nextParentFileUrlPath),
  })
}

type MutableCapture = { startIndex: number; endIndex: number }

const emptyCapture = (): MutableCapture => ({ startIndex: 0, endIndex: 0 })

const captureJson = (capture: MutableCapture): JsonRecord => ({ startIndex: capture.startIndex, endIndex: capture.endIndex })

type CaptureDescriptor = {
  readonly node: OxcNode
  readonly range: MutableCapture
}

type Replacement = {
  readonly start: number
  readonly end: number
  readonly text: string
}

type ReferenceToken = {
  readonly start: number
  readonly end: number
  readonly text: string
  readonly canonicalReference: string
}

type ExportReferenceTable = {
  readonly byKey: ReadonlyMap<string, string>
}

const byDeclKey = (file: string, name: string, kind: string): string => `${file}\u0000${name}\u0000${kind}`

const KIND_MEANINGS: Readonly<Record<string, string>> = {
  class: 'class',
  interface: 'interface',
  enum: 'enum',
  typeAlias: 'type',
  namespace: 'namespace',
  variable: 'var',
}

const functionMeaningOf = (overloadIndex?: number): string => `function(${overloadIndex ?? 1})`

const defaultMeaningOf = (kind: string): string => KIND_MEANINGS[kind] ?? 'unknown'

const meaningOfKind = (kind: string, overloadIndex?: number): string =>
  kind === 'function' ? functionMeaningOf(overloadIndex) : defaultMeaningOf(kind)

const TYPE_KINDS = new Set(['class', 'interface', 'enum', 'typeAlias', 'namespace'])
const VALUE_KINDS = new Set(['function', 'variable', 'class', 'enum', 'namespace'])

const BUILTIN_REFERENCES: Readonly<Record<string, string>> = {
  Iterator: '!Iterator:interface',
  Iterable: '!Iterable:interface',
  AsyncIterator: '!AsyncIterator:interface',
  AsyncIterable: '!AsyncIterable:interface',
  Promise: '!Promise:interface',
  PromiseLike: '!PromiseLike:interface',
  Array: '!Array:interface',
  ReadonlyArray: '!ReadonlyArray:interface',
  Map: '!Map:interface',
  ReadonlyMap: '!ReadonlyMap:interface',
  Set: '!Set:interface',
  ReadonlySet: '!ReadonlySet:interface',
  WeakMap: '!WeakMap:interface',
  WeakSet: '!WeakSet:interface',
  Date: '!Date:interface',
  RegExp: '!RegExp:interface',
  Error: '!Error:interface',
  TypeError: '!TypeError:interface',
  RangeError: '!RangeError:interface',
  Uint8Array: '!Uint8Array:interface',
  Int8Array: '!Int8Array:interface',
  Uint16Array: '!Uint16Array:interface',
  Int16Array: '!Int16Array:interface',
  Uint32Array: '!Uint32Array:interface',
  Int32Array: '!Int32Array:interface',
  Float32Array: '!Float32Array:interface',
  Float64Array: '!Float64Array:interface',
  ArrayBuffer: '!ArrayBuffer:interface',
  DataView: '!DataView:interface',
  Record: '!Record:type',
  Partial: '!Partial:type',
  Required: '!Required:type',
  Readonly: '!Readonly:type',
  Pick: '!Pick:type',
  Omit: '!Omit:type',
  Exclude: '!Exclude:type',
  Extract: '!Extract:type',
  NonNullable: '!NonNullable:type',
  Parameters: '!Parameters:type',
  ReturnType: '!ReturnType:type',
  InstanceType: '!InstanceType:type',
  ThisType: '!ThisType:interface',
  Uppercase: '!Uppercase:type',
  Lowercase: '!Lowercase:type',
  Capitalize: '!Capitalize:type',
  Uncapitalize: '!Uncapitalize:type',
}

const WELL_KNOWN_SYMBOLS: Readonly<Record<string, string>> = {
  iterator: '!SymbolConstructor#iterator',
  asyncIterator: '!SymbolConstructor#asyncIterator',
  hasInstance: '!SymbolConstructor#hasInstance',
  isConcatSpreadable: '!SymbolConstructor#isConcatSpreadable',
  match: '!SymbolConstructor#match',
  matchAll: '!SymbolConstructor#matchAll',
  replace: '!SymbolConstructor#replace',
  search: '!SymbolConstructor#search',
  species: '!SymbolConstructor#species',
  split: '!SymbolConstructor#split',
  toPrimitive: '!SymbolConstructor#toPrimitive',
  toStringTag: '!SymbolConstructor#toStringTag',
  unscopables: '!SymbolConstructor#unscopables',
}

const isDefaultExportAlias = (exportName: string, declarationName: string): boolean =>
  exportName === 'default' && declarationName !== 'default'

const topExportNameOf = (exportName: string, declarationName: string): string =>
  isDefaultExportAlias(exportName, declarationName) ? declarationName : exportName

type LocalSymbol = Extract<ResolvedSymbol, { readonly kind: 'local' }>
type LocalDeclaration = LocalSymbol['declarations'][number]
type ReferenceOptions = { readonly overloadIndexed: boolean }
type ReferenceCounter = { value: number }

const nextFunctionIndex = (counter: ReferenceCounter, kind: string): number => {
  if (kind !== 'function') return counter.value
  counter.value += 1
  return counter.value
}

const overloadSuffixOf = (options: ReferenceOptions, index: number): string =>
  options.overloadIndexed ? `(${index})` : ''

const declarationReferenceOf = (
  packageName: string,
  exportPath: string,
  options: ReferenceOptions,
  kind: string,
  index: number,
): string =>
  kind === 'function'
    ? `${packageName}!${exportPath}:function${overloadSuffixOf(options, index)}`
    : `${packageName}!${exportPath}:${meaningOfKind(kind)}`

const setReferenceIfAbsent = (entries: Map<string, string>, key: string, ref: string): void => {
  if (!entries.has(key)) entries.set(key, ref)
}

const recordExportedDeclaration = (
  entries: Map<string, string>,
  packageName: string,
  exportPath: string,
  file: string,
  options: ReferenceOptions,
  counter: ReferenceCounter,
) => (declaration: LocalDeclaration): void => {
  const kind = declaration.declared.kind
  const index = nextFunctionIndex(counter, kind)
  const ref = declarationReferenceOf(packageName, exportPath, options, kind, index)
  setReferenceIfAbsent(entries, byDeclKey(file, declaration.declared.name, kind), ref)
}

const recordExportedReferences = (
  entries: Map<string, string>,
  packageName: string,
  exportPath: string,
  symbol: LocalSymbol,
  options: ReferenceOptions,
): void => {
  const counter: ReferenceCounter = { value: 0 }
  symbol.declarations.forEach(recordExportedDeclaration(entries, packageName, exportPath, symbol.file, options, counter))
}

const entryExportSymbols = (request: DocModelSourceRequest, declarationFile: string) =>
  exportedNames(request.graph, declarationFile).flatMap((exportName) =>
    Option.match(exportedSymbol(request.graph, declarationFile, exportName), {
      onNone: () => [],
      onSome: (symbol) => [{ exportName, symbol }],
    }))

const recordTopLevelReference = (
  request: DocModelSourceRequest,
  entries: Map<string, string>,
) => ({ exportName, symbol }: { readonly exportName: string; readonly symbol: ResolvedSymbol }): void =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'local' }, (local) => {
      recordExportedReferences(entries, request.packageName, topExportNameOf(exportName, local.name), local, { overloadIndexed: true })
    }),
    Match.orElse(() => undefined),
  )

const recordNamespaceReferences = (
  request: DocModelSourceRequest,
  entries: Map<string, string>,
) => ({ exportName, symbol }: { readonly exportName: string; readonly symbol: ResolvedSymbol }): void =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'namespace' }, (namespace) => {
      exportedNames(request.graph, namespace.file).forEach((memberName) =>
        Option.match(exportedSymbol(request.graph, namespace.file, memberName), {
          onNone: () => undefined,
          onSome: (memberSymbol) =>
            Match.value(memberSymbol).pipe(
              Match.when({ kind: 'local' }, (local) => {
                recordExportedReferences(entries, request.packageName, `${exportName}.${local.name}`, local, { overloadIndexed: false })
              }),
              Match.orElse(() => undefined),
            ),
        }))
    }),
    Match.orElse(() => undefined),
  )

const buildEntryReferences = (request: DocModelSourceRequest, declarationFile: string): ExportReferenceTable => {
  const entries = new Map<string, string>()
  const topLevel = entryExportSymbols(request, declarationFile)
  topLevel.forEach(recordTopLevelReference(request, entries))
  topLevel.forEach(recordNamespaceReferences(request, entries))
  return { byKey: entries }
}

type RefScope = {
  readonly file: string
  readonly scope: FileScope
  readonly typeParameters: ReadonlySet<string>
  readonly localRefs: ReadonlyMap<string, string>
  readonly references: ExportReferenceTable
  readonly parent?: RefScope
}

const parentLocalRefOf = (name: string, parent: RefScope | undefined): string | undefined =>
  parent === undefined ? undefined : localRefOf(name, parent)

const localRefOf = (name: string, refScope: RefScope): string | undefined =>
  refScope.localRefs.get(name) ?? parentLocalRefOf(name, refScope.parent)

const matchesExpressionKind = (expression: boolean) => (declaration: LocalDeclaration): boolean =>
  expression ? VALUE_KINDS.has(declaration.declared.kind) : TYPE_KINDS.has(declaration.declared.kind)

const nonEmptyOr = <A>(preferred: ReadonlyArray<A>, fallback: ReadonlyArray<A>): ReadonlyArray<A> =>
  preferred.length > 0 ? preferred : fallback

const candidatesForReference = (localSymbol: LocalSymbol, expression: boolean): ReadonlyArray<LocalDeclaration> => {
  const preferred = localSymbol.declarations.filter(matchesExpressionKind(expression))
  return nonEmptyOr(preferred, localSymbol.declarations)
}

const referenceForDeclaration = (refScope: RefScope, localSymbol: LocalSymbol) => (declaration: LocalDeclaration): Option.Option<string> =>
  Option.fromNullishOr(
    refScope.references.byKey.get(byDeclKey(localSymbol.file, declaration.declared.name, declaration.declared.kind)),
  )

const localResolvedReference = (
  refScope: RefScope,
  localSymbol: LocalSymbol,
  expression: boolean,
): string | undefined =>
  Option.getOrElse(
    Option.firstSomeOf(
      candidatesForReference(localSymbol, expression).map(referenceForDeclaration(refScope, localSymbol)),
    ),
    () => undefined,
  )

const resolvedSymbolReference = (refScope: RefScope, expression: boolean) => (resolved: ResolvedSymbol): string | undefined =>
  Match.value(resolved).pipe(
    Match.when({ kind: 'external' }, () => '!unknown'),
    Match.when({ kind: 'namespace' }, () => undefined),
    Match.when({ kind: 'local' }, (localSymbol) => localResolvedReference(refScope, localSymbol, expression)),
    Match.exhaustive,
  )

const namedReferenceFromResolution = (
  request: DocModelSourceRequest,
  refScope: RefScope,
  name: string,
  expression: boolean,
): string | undefined =>
  Option.match(resolveName(request.graph, refScope.file, name), {
    onNone: () => undefined,
    onSome: (resolved) => resolvedSymbolReference(refScope, expression)(resolved),
  })

const localOrBuiltinReferenceOf = (refScope: RefScope, name: string): string | undefined =>
  localRefOf(name, refScope) ?? BUILTIN_REFERENCES[name]

const namedReferenceFromScope = (
  request: DocModelSourceRequest,
  refScope: RefScope,
  name: string,
  expression: boolean,
): string | undefined =>
  localOrBuiltinReferenceOf(refScope, name) ?? namedReferenceFromResolution(request, refScope, name, expression)

const identifierReference = (request: DocModelSourceRequest, refScope: RefScope, name: string, expression: boolean): string | undefined =>
  refScope.typeParameters.has(name) ? undefined : namedReferenceFromScope(request, refScope, name, expression)

const qualifiedNodePairOf = (node: OxcNode): Option.Option<readonly [OxcNode, OxcNode]> =>
  Option.all([Option.fromNullishOr(nodeField(node, 'left')), Option.fromNullishOr(nodeField(node, 'right'))])

const leftQualifiedSegments = (left: OxcNode, rightName: string): ReadonlyArray<string> =>
  left.type === 'TSQualifiedName' ? [...qualifiedSegmentsOf(left), rightName] : identifierLeftSegments(left, rightName)

const identifierLeftSegments = (left: OxcNode, rightName: string): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(identifierNameOf(left)), {
    onNone: () => [],
    onSome: (leftName) => [leftName, rightName],
  })

const qualifiedSegmentsWithRight = (left: OxcNode, right: OxcNode): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(identifierNameOf(right)), {
    onNone: () => [],
    onSome: (rightName) => leftQualifiedSegments(left, rightName),
  })

const qualifiedSegmentsOf = (node: OxcNode): ReadonlyArray<string> =>
  Option.match(qualifiedNodePairOf(node), {
    onNone: () => [],
    onSome: ([left, right]) => qualifiedSegmentsWithRight(left, right),
  })

const symbolTargetFile = (symbol: ResolvedSymbol): Option.Option<string> =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'namespace' }, (present) => Option.some(present.file)),
    Match.when({ kind: 'local' }, (present) => Option.some(present.file)),
    Match.orElse(() => Option.none()),
  )

const exportedNextSymbol = (request: DocModelSourceRequest) => (current: ResolvedSymbol, segment: string): Option.Option<ResolvedSymbol> =>
  Option.flatMap(symbolTargetFile(current), (file) => exportedSymbol(request.graph, file, segment))

const symbolAfterSegments = (
  request: DocModelSourceRequest,
  start: ResolvedSymbol,
  segments: ReadonlyArray<string>,
): ResolvedSymbol | undefined =>
  Option.getOrElse(
    segments.reduce<Option.Option<ResolvedSymbol>>(
      (current, segment) => Option.flatMap(current, (symbol) => exportedNextSymbol(request)(symbol, segment)),
      Option.some(start),
    ),
    () => undefined,
  )

const localTargetOf = (request: DocModelSourceRequest, resolved: ResolvedSymbol, segments: ReadonlyArray<string>): LocalSymbol | undefined =>
  Option.match(Option.fromNullishOr(symbolAfterSegments(request, resolved, segments)), {
    onNone: () => undefined,
    onSome: (target) =>
      Match.value(target).pipe(
        Match.when({ kind: 'local' }, (local) => local),
        Match.orElse(() => undefined),
      ),
  })

const qualifiedReferenceFromRoot = (
  request: DocModelSourceRequest,
  refScope: RefScope,
  segments: ReadonlyArray<string>,
  root: string,
): { readonly canonical: string; readonly segments: ReadonlyArray<string> } | undefined =>
  resolveName(request.graph, refScope.file, root).pipe(
    Option.flatMap((resolved) => Option.fromNullishOr(localTargetOf(request, resolved, segments.slice(1)))),
    Option.flatMap((local) => Option.fromNullishOr(localResolvedReference(refScope, local, false))),
    Option.map((canonical) => ({ canonical, segments })),
    Option.getOrUndefined,
  )

const qualifiedReference = (
  request: DocModelSourceRequest,
  refScope: RefScope,
  node: OxcNode,
): { readonly canonical: string; readonly segments: ReadonlyArray<string> } | undefined => {
  const segments = qualifiedSegmentsOf(node)
  return Option.match(Option.fromNullishOr(segments[0]), {
    onNone: () => undefined,
    onSome: (root) => qualifiedReferenceFromRoot(request, refScope, segments, root),
  })
}

const importTypePartsOf = (node: OxcNode): Option.Option<{ readonly qualifier: OxcNode; readonly specifier: string }> =>
  Option.all([
    Option.fromNullishOr(nodeField(node, 'qualifier')),
    Option.fromNullishOr(nodeField(node, 'source')).pipe(Option.flatMap((source) => Option.fromNullishOr(stringField(source, 'value')))),
  ]).pipe(Option.map(([qualifier, specifier]) => ({ qualifier, specifier })))

const identifierSegmentName = (node: OxcNode): string => identifierNameOf(node) ?? ''

const qualifierSegmentsOf = (qualifier: OxcNode): ReadonlyArray<string> =>
  qualifier.type === 'TSQualifiedName' ? qualifiedSegmentsOf(qualifier) : [identifierSegmentName(qualifier)]

const nonEmptySegment = (segment: string): boolean => segment !== ''

const exportedTargetOfSegments = (
  request: DocModelSourceRequest,
  targetFile: string,
  qualifierSegments: ReadonlyArray<string>,
): Option.Option<ResolvedSymbol> =>
  Option.fromNullishOr(qualifierSegments[0]).pipe(
    Option.filter(nonEmptySegment),
    Option.flatMap((first) =>
      exportedSymbol(request.graph, targetFile, first).pipe(
        Option.map((start) => ({ start, rest: qualifierSegments.slice(1) })),
      )),
    Option.flatMap(({ start, rest }) =>
      Option.fromNullishOr(symbolAfterSegments(request, start, rest))),
  )

const localTargetSymbol = (target: ResolvedSymbol): LocalSymbol | undefined =>
  Match.value(target).pipe(
    Match.when({ kind: 'local' }, (local) => local),
    Match.orElse(() => undefined),
  )

const isMemberFunctionReference = (targetRef: string): boolean =>
  targetRef.endsWith(':function') && targetRef.includes('.')

const stripImportedFunctionSuffix = (targetRef: string): string =>
  isMemberFunctionReference(targetRef) ? targetRef.slice(0, -':function'.length) : targetRef

const canonicalImportReferenceOf = (targetRef: string | undefined): string | undefined =>
  targetRef === undefined ? undefined : stripImportedFunctionSuffix(targetRef)

const importTypeReferenceFromTarget = (
  refScope: RefScope,
  qualifier: OxcNode,
  target: ResolvedSymbol,
): { readonly qualifier: OxcNode; readonly canonical: string } | undefined =>
  Option.match(Option.fromNullishOr(localTargetSymbol(target)), {
    onNone: () => undefined,
    onSome: (local) => {
      const canonical = canonicalImportReferenceOf(localResolvedReference(refScope, local, true))
      return Option.match(Option.fromNullishOr(canonical), {
        onNone: () => undefined,
        onSome: (present) => ({ qualifier, canonical: present }),
      })
    },
  })

const importTypeReferenceFromFile = (
  request: DocModelSourceRequest,
  refScope: RefScope,
  qualifier: OxcNode,
  targetFile: string,
  qualifierSegments: ReadonlyArray<string>,
): { readonly qualifier: OxcNode; readonly canonical: string } | undefined =>
  Option.match(exportedTargetOfSegments(request, targetFile, qualifierSegments), {
    onNone: () => undefined,
    onSome: (target) => importTypeReferenceFromTarget(refScope, qualifier, target),
  })

const importTypeReference = (
  request: DocModelSourceRequest,
  refScope: RefScope,
  node: OxcNode,
): { readonly qualifier: OxcNode; readonly canonical: string } | undefined =>
  Option.match(importTypePartsOf(node), {
    onNone: () => undefined,
    onSome: ({ qualifier, specifier }) =>
      Option.match(resolveFile(request.graph, refScope.file, specifier), {
        onNone: () => undefined,
        onSome: (targetFile) =>
          importTypeReferenceFromFile(request, refScope, qualifier, targetFile, qualifierSegmentsOf(qualifier)),
      }),
  })

const basicDeclarationNodeOf = (declaration: DeclarationLike): OxcNode => {
  const node = declaration.declared.node
  if (!isNode(node)) throw new Error('declaration node is not an AST node')
  return node
}

const declaredNodeOf = (declaration: DeclarationLike): OxcNode => basicDeclarationNodeOf(declaration)

const typeNodeOf = (node: OxcNode | undefined): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(node), {
    onNone: () => undefined,
    onSome: (present) => (present.type === 'TSTypeAnnotation' ? nodeField(present, 'typeAnnotation') : present),
  })

const typeNodeFromField = (node: OxcNode, key: string): OxcNode | undefined => typeNodeOf(nodeField(node, key))

const identifierNameOf = (node: OxcNode): string | undefined => {
  const value = fieldOf(node, 'name')
  return typeof value === 'string' ? value : undefined
}

const addNodeWhenDefined = (excluded: Set<object>, node: OxcNode | undefined): void => {
  if (node !== undefined) excluded.add(node)
}

const addTypeParameterExclusion = (excluded: Set<object>, node: OxcNode): void => {
  if (node.type === 'TSTypeParameter') addNodeWhenDefined(excluded, nodeField(node, 'name'))
}

const ID_EXCLUDING_NODE_TYPES = new Set(['TSEnumMember', 'VariableDeclarator', 'TSDeclareFunction'])

const hasDeclarationSuffix = (type: string): boolean => type.endsWith('Declaration')

const isIdExcludingNode = (node: OxcNode): boolean =>
  ID_EXCLUDING_NODE_TYPES.has(node.type) || hasDeclarationSuffix(node.type)

const addIdentifierCandidateWhenType = (excluded: Set<object>, candidate: OxcNode | undefined): void => {
  if (candidate === undefined) return
  addIdentifierCandidate(excluded, candidate)
}

const addIdentifierCandidate = (excluded: Set<object>, candidate: OxcNode): void => {
  if (candidate.type === 'Identifier') excluded.add(candidate)
}

const addQualifiedCandidate = (excluded: Set<object>, candidate: OxcNode): void => {
  if (candidate.type !== 'TSQualifiedName') return
  addExcludedIdCandidate(excluded, nodeField(candidate, 'left'))
  addExcludedIdCandidate(excluded, nodeField(candidate, 'right'))
}

const addExcludedIdCandidate = (excluded: Set<object>, candidate: OxcNode | undefined): void => {
  if (candidate === undefined) return
  addIdentifierCandidate(excluded, candidate)
  addQualifiedCandidate(excluded, candidate)
}

const addIdExclusions = (excluded: Set<object>, node: OxcNode): void => {
  if (!isIdExcludingNode(node)) return
  addExcludedIdCandidate(excluded, nodeField(node, 'id'))
}

const hasIdentifierAnnotation = (node: OxcNode): boolean =>
  node.type === 'Identifier' && nodeField(node, 'typeAnnotation') !== undefined

const addIdentifierAnnotationExclusion = (excluded: Set<object>, node: OxcNode): void => {
  if (hasIdentifierAnnotation(node)) excluded.add(node)
}

const restArgumentOf = (node: OxcNode): OxcNode | undefined => nodeField(node, 'argument') ?? nodeField(node, 'value')

const addRestExclusion = (excluded: Set<object>, node: OxcNode): void => {
  if (node.type === 'RestElement') addNodeWhenDefined(excluded, restArgumentOf(node))
}

const addIdentifierNodeExclusion = (excluded: Set<object>, candidate: OxcNode | undefined): void =>
  addIdentifierCandidateWhenType(excluded, candidate)

const addTypePredicateExclusion = (excluded: Set<object>, node: OxcNode): void => {
  if (node.type === 'TSTypePredicate') addIdentifierNodeExclusion(excluded, nodeField(node, 'parameterName'))
}

const addParameterIdentifierExclusion = (excluded: Set<object>, parameter: OxcNode): void =>
  addIdentifierCandidate(excluded, parameter)

const addParamExclusions = (excluded: Set<object>, node: OxcNode): void => {
  if (!isJsonArray(fieldOf(node, 'params'))) return
  nodeArray(node, 'params').forEach((parameter) => addParameterIdentifierExclusion(excluded, parameter))
}

const visitExcluded = (excluded: Set<object>) => (node: OxcNode): void => {
  addTypeParameterExclusion(excluded, node)
  addIdExclusions(excluded, node)
  addIdentifierAnnotationExclusion(excluded, node)
  addRestExclusion(excluded, node)
  addTypePredicateExclusion(excluded, node)
  addParamExclusions(excluded, node)
  directChildNodes(node).forEach(visitExcluded(excluded))
}

const collectExcluded = (root: OxcNode): Set<object> => {
  const excluded = new Set<object>()
  visitExcluded(excluded)(root)
  return excluded
}

type ReferenceTokenContext = {
  readonly request: DocModelSourceRequest
  readonly refScope: RefScope
  readonly rootStart: number
  readonly rootEnd: number
  readonly excluded: ReadonlySet<object>
  readonly replacements: ReadonlyArray<Replacement>
  readonly found: Array<ReferenceToken>
}

const tokenAtNode = (scope: FileScope, node: OxcNode, canonicalReference: string): ReferenceToken => ({
  start: node.start,
  end: node.end,
  text: scope.text.slice(node.start, node.end),
  canonicalReference,
})

const importTypeTokenOf = (context: ReferenceTokenContext, node: OxcNode): ReferenceToken | undefined =>
  Option.match(Option.fromNullishOr(importTypeReference(context.request, context.refScope, node)), {
    onNone: () => undefined,
    onSome: (imported) => ({
      start: imported.qualifier.start,
      end: imported.qualifier.end,
      text: context.refScope.scope.text.slice(imported.qualifier.start, imported.qualifier.end),
      canonicalReference: imported.canonical,
    }),
  })

const qualifiedTokenOf = (context: ReferenceTokenContext, node: OxcNode): ReferenceToken | undefined =>
  Option.match(Option.fromNullishOr(qualifiedReference(context.request, context.refScope, node)), {
    onNone: () => undefined,
    onSome: (qualified) => tokenAtNode(context.refScope.scope, node, qualified.canonical),
  })

const typePredicateParameterOf = (node: OxcNode): Option.Option<readonly [OxcNode, string]> =>
  Option.fromNullishOr(nodeField(node, 'parameterName')).pipe(
    Option.flatMap((parameterName) =>
      Option.map(Option.fromNullishOr(identifierNameOf(parameterName)), (name) => [parameterName, name] as const)),
  )

const typePredicateTokenOf = (context: ReferenceTokenContext, node: OxcNode): ReferenceToken | undefined =>
  Option.match(typePredicateParameterOf(node), {
    onNone: () => undefined,
    onSome: ([parameterName, name]) =>
      tokenAtNode(context.refScope.scope, parameterName, `${context.request.packageName}!~${name}`),
  })

const identifierIsExcluded = (context: ReferenceTokenContext, node: OxcNode): boolean =>
  context.excluded.has(node) || rangeContains(context.replacements, node)

const identifierTokenOf = (context: ReferenceTokenContext, node: OxcNode, expression: boolean): ReferenceToken | undefined =>
  Option.match(Option.fromNullishOr(identifierNameOf(node)), {
    onNone: () => undefined,
    onSome: (name) =>
      Option.match(Option.fromNullishOr(identifierReference(context.request, context.refScope, name, expression)), {
        onNone: () => undefined,
        onSome: (canonicalReference) => ({ start: node.start, end: node.end, text: name, canonicalReference }),
      }),
  })

const genericReferenceChildren = (context: ReferenceTokenContext, node: OxcNode, expression: boolean): void =>
  directChildNodes(node, skipKeyArgumentOf(node)).forEach((child) =>
    visitReferenceNode(context)(child, childExpressionAt(node, expression)))

const visitIdentifierNode = (context: ReferenceTokenContext, node: OxcNode, expression: boolean): void => {
  if (!identifierIsExcluded(context, node)) {
    Option.map(Option.fromNullishOr(identifierTokenOf(context, node, expression)), (token) => context.found.push(token))
  }
  directChildNodes(node).forEach((child) => visitReferenceNode(context)(child, false))
}

const memberPartsOf = (node: OxcNode): Option.Option<readonly [OxcNode, OxcNode]> =>
  Option.all([Option.fromNullishOr(nodeField(node, 'object')), Option.fromNullishOr(nodeField(node, 'property'))])

const identifierMemberPartsOf = (node: OxcNode): Option.Option<readonly [OxcNode, OxcNode]> =>
  memberPartsOf(node).pipe(
    Option.filter(([object, property]) => object.type === 'Identifier' && property.type === 'Identifier'),
  )

const identifierMemberNamesOf = (node: OxcNode): Option.Option<readonly [string, string]> =>
  identifierMemberPartsOf(node).pipe(
    Option.flatMap(([object, property]) =>
      Option.all([
        Option.fromNullishOr(identifierNameOf(object)),
        Option.fromNullishOr(identifierNameOf(property)),
      ])),
  )

const symbolMemberTokenFor = (
  context: ReferenceTokenContext,
  node: OxcNode,
  propertyName: string,
): ReferenceToken | undefined =>
  Option.match(Option.fromNullishOr(WELL_KNOWN_SYMBOLS[propertyName]), {
    onNone: () => undefined,
    onSome: (canonicalReference) => tokenAtNode(context.refScope.scope, node, canonicalReference),
  })

const symbolMemberTokenOf = (context: ReferenceTokenContext, node: OxcNode): ReferenceToken | undefined =>
  Option.match(identifierMemberNamesOf(node), {
    onNone: () => undefined,
    onSome: ([objectName, propertyName]) =>
      Match.value(objectName).pipe(
        Match.when('Symbol', () => symbolMemberTokenFor(context, node, propertyName)),
        Match.orElse(() => undefined),
      ),
  })

const visitMemberNode = (context: ReferenceTokenContext, node: OxcNode, expression: boolean): void =>
  Option.match(Option.fromNullishOr(symbolMemberTokenOf(context, node)), {
    onNone: () => genericReferenceChildren(context, node, expression),
    onSome: (token) => {
      context.found.push(token)
    },
  })

const visitQualifiedNode = (context: ReferenceTokenContext, node: OxcNode, expression: boolean): void =>
  Option.match(Option.fromNullishOr(qualifiedTokenOf(context, node)), {
    onNone: () => genericReferenceChildren(context, node, expression),
    onSome: (token) => {
      context.found.push(token)
    },
  })

const visitTypePredicateNode = (context: ReferenceTokenContext, node: OxcNode, expression: boolean): void => {
  Option.map(Option.fromNullishOr(typePredicateTokenOf(context, node)), (token) => context.found.push(token))
  genericReferenceChildren(context, node, expression)
}

const visitImportTypeNode = (context: ReferenceTokenContext, node: OxcNode): void => {
  Option.map(Option.fromNullishOr(importTypeTokenOf(context, node)), (token) => context.found.push(token))
}

const isTypeQueryNode = (node: OxcNode): boolean => node.type === 'TSTypeQuery' || node.type === 'TSQuery'

const childExpressionAt = (node: OxcNode, expression: boolean): boolean => isTypeQueryNode(node) || expression

const hasKeyField = (node: OxcNode): boolean => nodeField(node, 'key') !== undefined

const keyIsUncomputed = (node: OxcNode): boolean => hasKeyField(node) && !booleanField(node, 'computed')

const isNotMemberExpression = (node: OxcNode): boolean => node.type !== 'MemberExpression'

const skipsKeyOf = (node: OxcNode): boolean => keyIsUncomputed(node) && isNotMemberExpression(node)

const skipKeyArgumentOf = (node: OxcNode): string | undefined => (skipsKeyOf(node) ? 'key' : undefined)

const nodeOverlapsRange = (rootStart: number, rootEnd: number) => (node: OxcNode): boolean =>
  node.start < rootEnd && node.end > rootStart

const visitReferenceNode = (context: ReferenceTokenContext) => (node: OxcNode, expression: boolean): void => {
  if (!nodeOverlapsRange(context.rootStart, context.rootEnd)(node)) return
  Match.value(node.type).pipe(
    Match.when('TSImportType', () => visitImportTypeNode(context, node)),
    Match.when('TSQualifiedName', () => visitQualifiedNode(context, node, expression)),
    Match.when('TSTypePredicate', () => visitTypePredicateNode(context, node, expression)),
    Match.when('Identifier', () => visitIdentifierNode(context, node, expression)),
    Match.when('MemberExpression', () => visitMemberNode(context, node, expression)),
    Match.orElse(() => genericReferenceChildren(context, node, expression)),
  )
}

const referencesInNode = (
  request: DocModelSourceRequest,
  root: OxcNode,
  rootStart: number,
  rootEnd: number,
  excluded: ReadonlySet<object>,
  replacements: ReadonlyArray<Replacement>,
  refScope: RefScope,
): ReadonlyArray<ReferenceToken> => {
  const found: Array<ReferenceToken> = []
  const context: ReferenceTokenContext = { request, refScope, rootStart, rootEnd, excluded, replacements, found }
  visitReferenceNode(context)(root, false)
  return found
}

const commentOverlapsRange = (rootStart: number, rootEnd: number) => (comment: CommentRecord): boolean =>
  comment.end > rootStart && comment.start < rootEnd

const lineStartOfComment = (scope: FileScope, comment: CommentRecord): number =>
  scope.text.lastIndexOf('\n', comment.start - 1) + 1

const commentNewlineIndex = (scope: FileScope, comment: CommentRecord): number => scope.text.indexOf('\n', comment.end)

const lineEndAt = (scope: FileScope, newlineIndex: number): number =>
  newlineIndex === -1 ? scope.text.length : newlineIndex + 1

const afterCommentEnd = (scope: FileScope, comment: CommentRecord, newlineIndex: number): string =>
  scope.text.slice(comment.end, newlineIndex === -1 ? scope.text.length : newlineIndex)

const isBlankText = (text: string): boolean => /^[ \t]*$/.test(text)

const isBlankBeforeAndAfter = (before: string, after: string): boolean => isBlankText(before) && isBlankText(after)

const commentRangeOf = (scope: FileScope) => (comment: CommentRecord): { readonly start: number; readonly end: number } => {
  const lineStart = lineStartOfComment(scope, comment)
  const newlineIndex = commentNewlineIndex(scope, comment)
  const before = scope.text.slice(lineStart, comment.start)
  const after = afterCommentEnd(scope, comment, newlineIndex)
  return isBlankBeforeAndAfter(before, after)
    ? { start: lineStart, end: lineEndAt(scope, newlineIndex) }
    : { start: comment.start, end: comment.end }
}

const commentSkipRanges = (
  scope: FileScope,
  rootStart: number,
  rootEnd: number,
): ReadonlyArray<{ readonly start: number; readonly end: number }> =>
  scope.comments.filter(commentOverlapsRange(rootStart, rootEnd)).map(commentRangeOf(scope))

type ExcerptAtom = {
  readonly start: number
  readonly end: number
  readonly kind: 'Content' | 'Reference'
  readonly text: string
  readonly canonicalReference?: string
}

type CombinedAtom = {
  readonly kind: 'Content' | 'Reference'
  start: number
  end: number
  text: string
  canonicalReference?: string
  tokenStart: number
  tokenEnd: number
}

type RangeRecord = { readonly start: number; readonly end: number }

const withinRootRange = (rootStart: number, rootEnd: number) => (range: RangeRecord): boolean =>
  range.start >= rootStart && range.end <= rootEnd

const referenceRangeOrder = (left: ReferenceToken, right: ReferenceToken): number =>
  left.start - right.start || left.end - right.end

const pushUniqueReference = (refs: Array<ReferenceToken>, cursor: ReferenceCursor) => (token: ReferenceToken): void => {
  if (token.start < cursor.lastEnd) return
  refs.push(token)
  cursor.lastEnd = token.end
}

type ReferenceCursor = { lastEnd: number }

const activeCapturesOf = (
  captures: ReadonlyArray<CaptureDescriptor>,
  rootStart: number,
  rootEnd: number,
): ReadonlyArray<CaptureDescriptor> => {
  const latest = new Map<OxcNode, CaptureDescriptor>()
  captures.forEach((capture) => latest.set(capture.node, capture))
  return [...latest.values()].filter((capture) => withinRootRange(rootStart, rootEnd)({
    start: capture.node.start,
    end: capture.node.end,
  }))
}

const addSpanCuts = (cuts: Set<number>, span: RangeRecord): void => {
  cuts.add(span.start)
  cuts.add(span.end)
}

const addBoundedReplacementCuts = (
  cuts: Set<number>,
  rootStart: number,
  rootEnd: number,
) => (replacement: Replacement): void => {
  if (withinRootRange(rootStart, rootEnd)(replacement)) addSpanCuts(cuts, replacement)
}

const cutPointsOf = (
  rootStart: number,
  rootEnd: number,
  activeCaptures: ReadonlyArray<CaptureDescriptor>,
  skippedRanges: ReadonlyArray<RangeRecord>,
  replacements: ReadonlyArray<Replacement>,
  refs: ReadonlyArray<ReferenceToken>,
): ReadonlyArray<number> => {
  const cuts = new Set<number>([rootStart, rootEnd])
  skippedRanges.forEach((range) => addSpanCuts(cuts, range))
  activeCaptures.forEach((capture) => addSpanCuts(cuts, { start: capture.node.start, end: capture.node.end }))
  replacements.forEach(addBoundedReplacementCuts(cuts, rootStart, rootEnd))
  refs.forEach((token) => addSpanCuts(cuts, token))
  return [...cuts].filter((cut) => cut >= rootStart && cut <= rootEnd).sort((left, right) => left - right)
}

const protectedCutsOf = (activeCaptures: ReadonlyArray<CaptureDescriptor>): Set<number> => {
  const cuts = new Set<number>()
  activeCaptures.forEach((capture) => addSpanCuts(cuts, { start: capture.node.start, end: capture.node.end }))
  return cuts
}

const rangeKeyOf = (start: number, end: number): string => `${start}:${end}`

const replacementsSortedOf = (replacements: ReadonlyArray<Replacement>): ReadonlyArray<Replacement> =>
  [...replacements].sort((left, right) => left.start - right.start)

const replacementAtIn = (sorted: ReadonlyArray<Replacement>) => (start: number, end: number): Replacement | undefined =>
  sorted.find((replacement) => replacement.start === start && replacement.end === end)

const replacementContainingIn = (sorted: ReadonlyArray<Replacement>) => (start: number, end: number): Replacement | undefined =>
  sorted.find((replacement) => start >= replacement.start && end <= replacement.end)

type AtomBuildContext = {
  readonly scope: FileScope
  readonly refByRange: ReadonlyMap<string, ReferenceToken>
  readonly replacementAt: (start: number, end: number) => Replacement | undefined
  readonly replacementContaining: (start: number, end: number) => Replacement | undefined
  readonly coveredReplacement: Set<number>
  readonly skippedRanges: ReadonlyArray<RangeRecord>
}

const referenceAtomAt = (
  context: AtomBuildContext,
  start: number,
  end: number,
): ExcerptAtom | undefined =>
  Option.match(Option.fromNullishOr(context.refByRange.get(rangeKeyOf(start, end))), {
    onNone: () => undefined,
    onSome: (ref) => ({ start, end, kind: 'Reference', text: ref.text, canonicalReference: ref.canonicalReference }),
  })

const addCoveredReplacementAtom = (
  context: AtomBuildContext,
  exact: Replacement,
  start: number,
  end: number,
): ExcerptAtom => {
  context.coveredReplacement.add(exact.start)
  return { start, end, kind: 'Content', text: exact.text }
}

const exactReplacementAtomAt = (
  context: AtomBuildContext,
  exact: Replacement,
  start: number,
  end: number,
): ExcerptAtom | undefined =>
  context.coveredReplacement.has(exact.start) ? undefined : addCoveredReplacementAtom(context, exact, start, end)

const isWithinAnyReplacement = (context: AtomBuildContext, start: number, end: number): boolean =>
  context.replacementContaining(start, end) !== undefined

const isWithinSkippedRange = (context: AtomBuildContext, start: number, end: number): boolean =>
  context.skippedRanges.some((range) => start >= range.start && end <= range.end)

const passesContentFilters = (context: AtomBuildContext, start: number, end: number): boolean =>
  !isWithinAnyReplacement(context, start, end) && !isWithinSkippedRange(context, start, end)

const contentTextAt = (context: AtomBuildContext, start: number, end: number): string | undefined => {
  const text = context.scope.text.slice(start, end)
  return text === '' ? undefined : text
}

const contentAtomAt = (context: AtomBuildContext, start: number, end: number): ExcerptAtom | undefined =>
  passesContentFilters(context, start, end)
    ? Option.match(Option.fromNullishOr(contentTextAt(context, start, end)), {
        onNone: () => undefined,
        onSome: (text) => ({ start, end, kind: 'Content', text }),
      })
    : undefined

const nonExactAtomAt = (context: AtomBuildContext, start: number, end: number): ExcerptAtom | undefined =>
  Option.getOrElse(Option.fromNullishOr(referenceAtomAt(context, start, end)), () =>
    contentAtomAt(context, start, end))

const atomAfterExactCheck = (
  context: AtomBuildContext,
  exact: Replacement | undefined,
  start: number,
  end: number,
): ExcerptAtom | undefined =>
  exact === undefined ? nonExactAtomAt(context, start, end) : exactReplacementAtomAt(context, exact, start, end)

const sliceAtomOf = (context: AtomBuildContext, start: number, end: number): ExcerptAtom | undefined =>
  atomAfterExactCheck(context, context.replacementAt(start, end), start, end)

const atomListOf = (atom: ExcerptAtom | undefined): ReadonlyArray<ExcerptAtom> =>
  atom === undefined ? [] : [atom]

const validSliceAtoms = (context: AtomBuildContext, start: number, end: number): ReadonlyArray<ExcerptAtom> =>
  end <= start ? [] : atomListOf(sliceAtomOf(context, start, end))

const sliceContribution = (
  context: AtomBuildContext,
  start: number,
  end: number | undefined,
): ReadonlyArray<ExcerptAtom> =>
  end === undefined ? [] : validSliceAtoms(context, start, end)

const atomsFromCuts = (context: AtomBuildContext, cuts: ReadonlyArray<number>): ReadonlyArray<ExcerptAtom> =>
  cuts.slice(0, -1).flatMap((start, index) => sliceContribution(context, start, cuts[index + 1]))

const isContentAtom = (atom: ExcerptAtom): boolean => atom.kind === 'Content'

const bothContentAtoms = (left: ExcerptAtom, right: ExcerptAtom): boolean =>
  isContentAtom(left) && isContentAtom(right)

const previousAndAtomContent = (previous: CombinedAtom | undefined, atom: ExcerptAtom): boolean =>
  previous !== undefined && bothContentAtoms(previous, atom)

const canMergeAtom = (
  previous: CombinedAtom | undefined,
  atom: ExcerptAtom,
  protectedCuts: ReadonlySet<number>,
): boolean => previousAndAtomContent(previous, atom) && !protectedCuts.has(atom.start)

const mergeContentAtom = (
  previous: CombinedAtom | undefined,
  atom: ExcerptAtom,
  protectedCuts: ReadonlySet<number>,
): previous is CombinedAtom =>
  Match.value(previous).pipe(
    Match.when(undefined, () => false),
    Match.when((present) => canMergeAtom(present, atom, protectedCuts), (present) => {
      present.end = atom.end
      present.tokenEnd = atom.end
      present.text += atom.text
      return true
    }),
    Match.orElse(() => false),
  )

const combinedAtomOf = (atom: ExcerptAtom): CombinedAtom => ({
  ...atom,
  tokenStart: atom.start,
  tokenEnd: atom.end,
})

const combinedAtomsOf = (
  atoms: ReadonlyArray<ExcerptAtom>,
  protectedCuts: ReadonlySet<number>,
): ReadonlyArray<CombinedAtom> => {
  const combined: Array<CombinedAtom> = []
  atoms.forEach((atom) => {
    const previous = combined[combined.length - 1]
    if (mergeContentAtom(previous, atom, protectedCuts)) return
    combined.push(combinedAtomOf(atom))
  })
  return combined
}

const captureBoundaryIndex = (combined: ReadonlyArray<CombinedAtom>, position: number): number => {
  const index = combined.findIndex((atom) => atom.tokenStart >= position)
  return index === -1 ? combined.length : index
}

const assignCaptureBoundaries = (
  activeCaptures: ReadonlyArray<CaptureDescriptor>,
  combined: ReadonlyArray<CombinedAtom>,
): void => {
  activeCaptures.forEach((capture) => {
    capture.range.startIndex = captureBoundaryIndex(combined, capture.node.start)
    capture.range.endIndex = captureBoundaryIndex(combined, capture.node.end)
  })
}

const canonicalReferenceOf = (atom: CombinedAtom): string =>
  Option.getOrElse(Option.fromNullishOr(atom.canonicalReference), () => '')

const excerptJsonOf = (atom: CombinedAtom): JsonRecord =>
  Match.value(atom.kind).pipe(
    Match.when('Reference', () => ({ kind: 'Reference', text: atom.text, canonicalReference: canonicalReferenceOf(atom) })),
    Match.orElse(() => ({ kind: 'Content', text: atom.text })),
  )

const buildExcerpt = (
  request: DocModelSourceRequest,
  scope: FileScope,
  root: OxcNode,
  rootStart: number,
  rootEnd: number,
  captures: ReadonlyArray<CaptureDescriptor>,
  replacements: ReadonlyArray<Replacement>,
  refScope: RefScope,
): ReadonlyArray<JsonRecord> => {
  if (rootEnd <= rootStart) return []
  const excluded = collectExcluded(root)
  const skippedRanges = commentSkipRanges(scope, rootStart, rootEnd)
  const rawRefs = referencesInNode(request, root, rootStart, rootEnd, excluded, replacements, refScope)
    .filter((token) => token.start >= rootStart && token.end <= rootEnd)
    .filter((token) => !rangeContains(replacements, token))
    .sort(referenceRangeOrder)
  const refs: Array<ReferenceToken> = []
  const cursor: ReferenceCursor = { lastEnd: -1 }
  rawRefs.forEach(pushUniqueReference(refs, cursor))
  const activeCaptures = activeCapturesOf(captures, rootStart, rootEnd)
  const cuts = cutPointsOf(rootStart, rootEnd, activeCaptures, skippedRanges, replacements, refs)
  const protectedCuts = protectedCutsOf(activeCaptures)
  const replacementsSorted = replacementsSortedOf(replacements)
  const context: AtomBuildContext = {
    scope,
    refByRange: new Map(refs.map((token) => [rangeKeyOf(token.start, token.end), token] as const)),
    replacementAt: replacementAtIn(replacementsSorted),
    replacementContaining: replacementContainingIn(replacementsSorted),
    coveredReplacement: new Set<number>(),
    skippedRanges,
  }
  const combined = combinedAtomsOf(atomsFromCuts(context, cuts), protectedCuts)
  assignCaptureBoundaries(activeCaptures, combined)
  return combined.map(excerptJsonOf)
}

const isContentJson = (token: JsonRecord | undefined): token is JsonRecord =>
  token !== undefined && token['kind'] === 'Content'

const textOfJson = (token: JsonRecord): string => {
  const value = token['text']
  return typeof value === 'string' ? value : ''
}

const appendContentSeparator = (tokens: Array<JsonRecord>): void => {
  const separator = '\n\n'
  const last = tokens[tokens.length - 1]
  if (isContentJson(last)) {
    last['text'] = `${textOfJson(last)}${separator}`
    return
  }
  tokens.push({ kind: 'Content', text: separator })
}

const appendableContentToken = (previous: JsonRecord | undefined, token: JsonRecord): boolean =>
  isContentJson(previous) && isContentJson(token)

const appendExtraToken = (tokens: Array<JsonRecord>) => (token: JsonRecord): void => {
  const previous = tokens[tokens.length - 1]
  Option.match(
    Option.fromNullishOr(previous).pipe(Option.filter((present) => appendableContentToken(present, token))),
    {
      onNone: () => {
        tokens.push({ ...token })
        return undefined
      },
      onSome: (present) => {
        present['text'] = `${textOfJson(present)}${textOfJson(token)}`
        return undefined
      },
    },
  )
}

const appendExcerpt = (tokens: Array<JsonRecord>, extra: ReadonlyArray<JsonRecord>): void => {
  appendContentSeparator(tokens)
  extra.forEach(appendExtraToken(tokens))
}

const identifierParameterName = (argument: OxcNode): string | undefined =>
  Match.value(argument.type).pipe(
    Match.when('Identifier', () => Option.getOrElse(Option.fromNullishOr(identifierNameOf(argument)), () => '')),
    Match.orElse(() => undefined),
  )

const restElementIdentifierName = (node: OxcNode): string | undefined =>
  Option.match(Option.fromNullishOr(nodeField(node, 'argument') ?? nodeField(node, 'value')).pipe(Option.filter(isNode)), {
    onNone: () => undefined,
    onSome: identifierParameterName,
  })


const parameterPatternSlice = (scope: FileScope, node: OxcNode): string => {
  const typeAnnotation = nodeField(node, 'typeAnnotation')
  const patternEnd = Option.match(Option.fromNullishOr(typeAnnotation), {
    onNone: () => node.end,
    onSome: (annotation) => annotation.end,
  })
  const colon = isNode(typeAnnotation) ? typeAnnotation.start : patternEnd
  return scope.text.slice(node.start, colon).trim()
}

const parameterNodeName = (scope: FileScope, node: OxcNode): string =>
  Match.value(node.type).pipe(
    Match.when('Identifier', () => identifierNameOf(node) ?? ''),
    Match.when('RestElement', () => restElementIdentifierName(node) ?? parameterPatternSlice(scope, node)),
    Match.orElse(() => parameterPatternSlice(scope, node)),
  )

const isBindingPattern = (node: OxcNode): boolean =>
  node.type === 'ObjectPattern' || node.type === 'ArrayPattern'

const patternReplacementEnd = (node: OxcNode): number => {
  const typeAnnotation = nodeField(node, 'typeAnnotation')
  return isNode(typeAnnotation) ? typeAnnotation.start : node.end
}

const patternReplacementOf = (node: OxcNode, text: string): Replacement => ({
  start: node.start,
  end: patternReplacementEnd(node),
  text,
})

type ParameterEntry = {
  readonly name: string
  readonly typeNode?: OxcNode
  readonly capture: MutableCapture
  readonly optional: boolean
}

type ParameterAction = { readonly parameter: OxcNode; readonly synthetic?: string; readonly rawOnly?: boolean }

const firstBindingPatternIndex = (params: ReadonlyArray<OxcNode>): number =>
  params.findIndex(isBindingPattern)

const prefixActionsOf = (params: ReadonlyArray<OxcNode>, firstPattern: number): ReadonlyArray<ParameterAction> =>
  params.slice(0, firstPattern).map((parameter) => ({ parameter }))

const usedParameterNamesOf = (scope: FileScope, params: ReadonlyArray<OxcNode>): Array<string> =>
  params.filter((parameter) => !isBindingPattern(parameter)).map((parameter) => parameterNodeName(scope, parameter).trim())

const uniqueSyntheticName = (used: ReadonlyArray<string>): string => {
  let counter = 2
  let synthetic = 'input'
  while (used.includes(synthetic)) {
    synthetic = `input${counter}`
    counter += 1
  }
  return synthetic
}

const syntheticActionOf = (used: Array<string>) => (parameter: OxcNode): ParameterAction => {
  if (!isBindingPattern(parameter)) return { parameter }
  const synthetic = uniqueSyntheticName(used)
  used.push(synthetic)
  return { parameter, synthetic }
}

const suffixActionsOf = (params: ReadonlyArray<OxcNode>, used: Array<string>): ReadonlyArray<ParameterAction> =>
  params.map(syntheticActionOf(used))

const rawFirstPatternActionsOf = (params: ReadonlyArray<OxcNode>, firstPattern: number): ReadonlyArray<ParameterAction> =>
  Option.match(Option.fromNullishOr(params[firstPattern]), {
    onNone: () => [],
    onSome: (parameter) => [{ parameter, rawOnly: true }],
  })

const parameterActionsOf = (scope: FileScope, params: ReadonlyArray<OxcNode>): ReadonlyArray<ParameterAction> => {
  const firstPattern = firstBindingPatternIndex(params)
  if (firstPattern === -1) return params.map((parameter) => ({ parameter }))
  const prefix = prefixActionsOf(params, firstPattern)
  const used = usedParameterNamesOf(scope, params)
  return [...prefix, ...rawFirstPatternActionsOf(params, firstPattern), ...suffixActionsOf(params.slice(firstPattern), used)]
}

type MutableParameterEntry = {
  name: string
  typeNode?: OxcNode
  capture: MutableCapture
  optional: boolean
}

const parameterOptionalOf = (parameter: OxcNode): boolean =>
  booleanField(parameter, 'optional') || parameter.type === 'AssignmentPattern'

const addOptionalParameterType = (entry: MutableParameterEntry, typeNode: OxcNode | undefined): void => {
  if (typeNode !== undefined) entry.typeNode = typeNode
}

const addParameterCapture = (result: { readonly entry: ParameterEntry; capture?: CaptureDescriptor }, descriptor: CaptureDescriptor | undefined): void => {
  if (descriptor !== undefined) result.capture = descriptor
}

const parameterActionName = (scope: FileScope, action: ParameterAction): string =>
  Option.getOrElse(Option.fromNullishOr(action.synthetic), () => parameterNodeName(scope, action.parameter))

const parameterTypeNodeOf = (action: ParameterAction): OxcNode | undefined =>
  action.rawOnly === true ? undefined : typeNodeFromField(action.parameter, 'typeAnnotation')

const parameterEntryOf = (scope: FileScope, action: ParameterAction): { readonly entry: ParameterEntry; capture?: CaptureDescriptor } => {
  const typeNode = parameterTypeNodeOf(action)
  const capture = emptyCapture()
  const entry: MutableParameterEntry = {
    name: parameterActionName(scope, action),
    capture,
    optional: parameterOptionalOf(action.parameter),
  }
  addOptionalParameterType(entry, typeNode)
  const result: { readonly entry: ParameterEntry; capture?: CaptureDescriptor } = { entry }
  const descriptor = typeNode === undefined ? undefined : { node: typeNode, range: capture }
  addParameterCapture(result, descriptor)
  return result
}

const hasSyntheticBindingPattern = (action: ParameterAction): action is ParameterAction & { readonly synthetic: string } =>
  action.synthetic !== undefined && isBindingPattern(action.parameter)

const actionReplacementOf = (action: ParameterAction): ReadonlyArray<Replacement> =>
  hasSyntheticBindingPattern(action) ? [patternReplacementOf(action.parameter, action.synthetic)] : []

const captureListOf = (entry: { readonly capture?: CaptureDescriptor }): ReadonlyArray<CaptureDescriptor> =>
  Option.match(Option.fromNullishOr(entry.capture), {
    onNone: () => [],
    onSome: (capture) => [capture],
  })

const buildParameters = (
  scope: FileScope,
  params: ReadonlyArray<OxcNode>,
): {
  readonly parameters: ReadonlyArray<ParameterEntry>
  readonly captures: ReadonlyArray<CaptureDescriptor>
  readonly replacements: ReadonlyArray<Replacement>
} => {
  if (params.length === 0) return { parameters: [], captures: [], replacements: [] }
  const actions = parameterActionsOf(scope, params)
  const entries = actions.map((action) => parameterEntryOf(scope, action))
  return {
    parameters: entries.map((entry) => entry.entry),
    captures: entries.flatMap(captureListOf),
    replacements: actions.flatMap(actionReplacementOf),
  }
}

const typeParametersFromValue = (value: OxcNode | undefined): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(value), {
    onNone: () => undefined,
    onSome: (present) => nodeField(present, 'typeParameters'),
  })

const typeParametersNodeOf = (node: OxcNode): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(nodeField(node, 'typeParameters')), {
    onNone: () => typeParametersFromValue(nodeField(node, 'value')),
    onSome: (direct) => direct,
  })

type TypeParameterEntry = {
  readonly name: string
  readonly constraint?: MutableCapture
  readonly defaultType?: MutableCapture
}

const typeParameterNameOf = (parameter: OxcNode): string =>
  Option.match(Option.fromNullishOr(nodeField(parameter, 'name')), {
    onNone: () => stringField(parameter, 'name') ?? '',
    onSome: (nameNode) => identifierNameOf(nameNode) ?? '',
  })

type OptionalNodeCapture = { readonly capture: MutableCapture; readonly descriptor: CaptureDescriptor }

const optionalNodeCaptureOf = (node: OxcNode | undefined): OptionalNodeCapture | undefined => {
  if (node === undefined) return undefined
  const capture = emptyCapture()
  return { capture, descriptor: { node, range: capture } }
}

const captureDescriptorsOf = (captures: ReadonlyArray<OptionalNodeCapture | undefined>): ReadonlyArray<CaptureDescriptor> =>
  captures.flatMap((capture) =>
    Option.match(Option.fromNullishOr(capture), {
      onNone: () => [],
      onSome: (present) => [present.descriptor],
    }),
  )

type MutableTypeParameterEntry = {
  readonly name: string
  constraint?: MutableCapture
  defaultType?: MutableCapture
}

const assignConstraint = (entry: MutableTypeParameterEntry, capture: OptionalNodeCapture | undefined): MutableTypeParameterEntry => {
  if (capture !== undefined) entry.constraint = capture.capture
  return entry
}

const assignDefaultType = (entry: MutableTypeParameterEntry, capture: OptionalNodeCapture | undefined): MutableTypeParameterEntry => {
  if (capture !== undefined) entry.defaultType = capture.capture
  return entry
}

const typeParameterEntryOf = (parameter: OxcNode): {
  readonly entry: TypeParameterEntry
  readonly captures: ReadonlyArray<CaptureDescriptor>
} => {
  const constraint = optionalNodeCaptureOf(typeNodeOf(nodeField(parameter, 'constraint')))
  const defaultType = optionalNodeCaptureOf(typeNodeOf(nodeField(parameter, 'default')))
  const entry = assignDefaultType(
    assignConstraint({ name: typeParameterNameOf(parameter) }, constraint),
    defaultType,
  )
  return {
    entry,
    captures: captureDescriptorsOf([constraint, defaultType]),
  }
}

const typeParameterData = (
  node: OxcNode,
): {
  readonly captures: ReadonlyArray<CaptureDescriptor>
  readonly entries: ReadonlyArray<TypeParameterEntry>
  readonly names: ReadonlyArray<string>
} => {
  const declaration = typeParametersNodeOf(node)
  if (declaration === undefined) return { captures: [], entries: [], names: [] }
  const entries = nodeArray(declaration, 'params').map(typeParameterEntryOf)
  return {
    captures: entries.flatMap((entry) => entry.captures),
    entries: entries.map((entry) => entry.entry),
    names: entries.map((entry) => entry.entry.name),
  }
}

const captureJsonOrEmpty = (capture: MutableCapture | undefined): Json =>
  captureJson(Option.getOrElse(Option.fromNullishOr(capture), () => emptyCapture()))

const typeParameterJsonOf = (entries: ReadonlyArray<TypeParameterEntry>): ReadonlyArray<JsonRecord> =>
  entries.map((entry) =>
    jsonObject({
      typeParameterName: entry.name,
      constraintTokenRange: captureJsonOrEmpty(entry.constraint),
      defaultTypeTokenRange: captureJsonOrEmpty(entry.defaultType),
    }),
  )

type BuildContext = {
  readonly request: DocModelSourceRequest
  readonly references: ExportReferenceTable
  readonly projectFolder: string
  readonly enumMemberOrder: 'by-name' | 'preserve'
}

const docCommentOf = (
  context: BuildContext,
  scope: FileScope,
  position: number,
  parentTag: ReleaseTag | undefined,
): { readonly rendered: string; readonly tag: ReleaseTag } => {
  const comment = attachedCommentOf(scope, position, context.request.tsdocConfiguration)
  return Option.match(Option.fromNullishOr(comment), {
    onNone: () => ({ rendered: '', tag: effectiveTag('none', parentTag) }),
    onSome: (present) => ({ rendered: present.rendered, tag: effectiveTag(present.declaredTag, parentTag) }),
  })
}

const hasReadonlyTag = (scale: FileScope, position: number): boolean => {
  const text = attachedCommentTextOf(scale, position)
  return text !== undefined && /@readonly(?![\w-])/.test(text)
}

const collationWeightOf = (char: string): readonly [number, number] => {
  const lowered = char.toLowerCase()
  return Option.getOrElse(Option.fromNullishOr(letterCollationWeightOf(lowered)), () =>
    Option.getOrElse(Option.fromNullishOr(digitCollationWeightOf(char)), () => [0, char.charCodeAt(0)]))
}

const isAsciiLower = (char: string): boolean => char >= 'a' && char <= 'z'

const isAsciiDigit = (char: string): boolean => char >= '0' && char <= '9'

const letterCollationWeightOf = (lowered: string): readonly [number, number] | undefined =>
  isAsciiLower(lowered) ? [2, lowered.charCodeAt(0)] : undefined

const digitCollationWeightOf = (char: string): readonly [number, number] | undefined =>
  isAsciiDigit(char) ? [1, char.charCodeAt(0)] : undefined

const caseWeightForChar = (char: string): number => (char === char.toLowerCase() ? 0 : 1)

const caseCollationWeightOf = (char: string): number =>
  collationWeightOf(char)[0] !== 2 ? 0 : caseWeightForChar(char)

const primaryCollationDiff = (leftChar: string, rightChar: string): number => {
  const leftWeight = collationWeightOf(leftChar)
  const rightWeight = collationWeightOf(rightChar)
  const classDiff = leftWeight[0] - rightWeight[0]
  return classDiff !== 0 ? classDiff : leftWeight[1] - rightWeight[1]
}

const tertiaryCollationDiff = (leftChar: string, rightChar: string): number =>
  caseCollationWeightOf(leftChar) - caseCollationWeightOf(rightChar)

const charAtOrEmpty = (chars: ReadonlyArray<string>, index: number): string =>
  Option.getOrElse(Option.fromNullishOr(chars[index]), () => '')

const firstMismatchDiff = (
  leftChars: ReadonlyArray<string>,
  rightChars: ReadonlyArray<string>,
  diffOf: (leftChar: string, rightChar: string) => number,
): number | undefined => {
  const index = leftChars.findIndex((char, position) => diffOf(char, charAtOrEmpty(rightChars, position)) !== 0)
  return index === -1
    ? undefined
    : diffOf(charAtOrEmpty(leftChars, index), charAtOrEmpty(rightChars, index))
}

const collationFallback = (leftChars: ReadonlyArray<string>, rightChars: ReadonlyArray<string>): number => {
  const lengthDiff = leftChars.length - rightChars.length
  return lengthDiff !== 0
    ? lengthDiff
    : Option.getOrElse(Option.fromNullishOr(firstMismatchDiff(leftChars, rightChars, tertiaryCollationDiff)), () => 0)
}

const compareCollated = (left: string, right: string): number => {
  const leftChars = Array.from(left)
  const rightChars = Array.from(right)
  return Option.getOrElse(Option.fromNullishOr(firstMismatchDiff(leftChars, rightChars, primaryCollationDiff)), () =>
    collationFallback(leftChars, rightChars))
}

const itemSortKey = (name: string, kind: string): string => `${name}|${kind}`

const overloadSortKey = (name: string, kind: string, index: number): string => `${name}|${kind}|${index}`

const staticLabelOf = (staticMember: boolean): string => (staticMember ? 'static' : 'instance')

const propertySortKey = (name: string, staticMember: boolean): string =>
  `${name}|Property|${staticLabelOf(staticMember)}`

const methodSortKey = (name: string, staticMember: boolean, overloadIndex: number): string =>
  `${name}|Method|${staticLabelOf(staticMember)}|${overloadIndex}`

const methodSignatureSortKey = (name: string, overloadIndex: number): string =>
  `${name}|MethodSignature|${overloadIndex}`

const memberSortKey = (
  name: string,
  kind: string,
  staticMember: boolean,
  overloadIndex: number = 1,
): string =>
  Match.value(kind).pipe(
    Match.when('Property', () => propertySortKey(name, staticMember)),
    Match.when('PropertySignature', () => `${name}|PropertySignature`),
    Match.when('Method', () => methodSortKey(name, staticMember, overloadIndex)),
    Match.when('MethodSignature', () => methodSignatureSortKey(name, overloadIndex)),
    Match.orElse(() => `${name}|${kind}`),
  )

const LITERAL_KEY_TYPES = new Set(['StringLiteral', 'Literal', 'NumericLiteral'])
const IDENTIFIER_KEY_TYPES = new Set(['Identifier', 'PrivateIdentifier'])

const isLiteralKeyNode = (key: OxcNode): boolean => LITERAL_KEY_TYPES.has(key.type)

const stringLiteralValue = (value: Json | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined

const numberLiteralValue = (value: Json | undefined): string | undefined =>
  typeof value === 'number' ? String(value) : undefined

const literalKeyText = (key: OxcNode, quoteStrings: boolean): string | undefined => {
  const literal = fieldOf(key, 'value')
  return Option.match(Option.fromNullishOr(stringLiteralValue(literal)), {
    onNone: () => numberLiteralValue(literal),
    onSome: (value) => (quoteStrings ? jsonText(value) : value),
  })
}

const computedMemberKeyOf = (scope: FileScope, key: OxcNode): string =>
  isLiteralKeyNode(key)
    ? Option.getOrElse(Option.fromNullishOr(literalKeyText(key, false)), () => `[${scope.text.slice(key.start, key.end)}]`)
    : `[${scope.text.slice(key.start, key.end)}]`

const identifierKeyNameOf = (key: OxcNode): string | undefined =>
  IDENTIFIER_KEY_TYPES.has(key.type)
    ? Option.getOrElse(Option.fromNullishOr(stringField(key, 'name')), () => '')
    : undefined

const nonComputedMemberKeyOf = (scope: FileScope, key: OxcNode): string =>
  Option.getOrElse(
    Option.fromNullishOr(identifierKeyNameOf(key)).pipe(Option.orElse(() => Option.fromNullishOr(literalKeyText(key, true)))),
    () => scope.text.slice(key.start, key.end),
  )

const memberKeyOf = (scope: FileScope, node: OxcNode): string =>
  Option.match(Option.fromNullishOr(nodeField(node, 'key')), {
    onNone: () => '',
    onSome: (key) =>
      booleanField(node, 'computed') ? computedMemberKeyOf(scope, key) : nonComputedMemberKeyOf(scope, key),
  })

const memberRefBase = (containerBaseRef: string, name: string, staticMember: boolean): string =>
  `${containerBaseRef}${staticMember ? '.' : '#'}${name}`

const makeRefScope = (
  context: BuildContext,
  scope: FileScope,
  typeParameters?: ReadonlySet<string>,
  localRefs?: ReadonlyMap<string, string>,
  parent?: RefScope,
): RefScope => ({
  file: scope.path,
  scope,
  typeParameters: Option.getOrElse(Option.fromNullishOr(typeParameters), () => new Set()),
  localRefs: Option.getOrElse(Option.fromNullishOr(localRefs), () => new Map()),
  references: context.references,
  ...(parent === undefined ? {} : { parent }),
})

const isMethodAccessorNode = (node: OxcNode): boolean =>
  node.type === 'MethodDefinition' || node.type === 'TSMethodSignature'

const isGetterNode = (node: OxcNode): boolean => stringField(node, 'kind') === 'get'

const getterWithoutAncillary = (node: OxcNode, ancillary: OxcNode | undefined): boolean =>
  isGetterNode(node) && ancillary === undefined

const getterMakesReadonly = (node: OxcNode, ancillary: OxcNode | undefined): boolean =>
  isMethodAccessorNode(node) && getterWithoutAncillary(node, ancillary)

const isReadonlyProperty = (scope: FileScope, node: OxcNode, ancillary: OxcNode | undefined): boolean =>
  [booleanField(node, 'readonly'), hasReadonlyTag(scope, node.start), getterMakesReadonly(node, ancillary)].some(Boolean)

const isProtectedMember = (node: OxcNode): boolean => stringField(node, 'accessibility') === 'protected'

const isAbstractProperty = (node: OxcNode): boolean =>
  fieldOf(node, 'abstract') === true || node.type === 'TSAbstractPropertyDefinition'

const isAbstractMethod = (node: OxcNode): boolean =>
  node.type === 'TSAbstractMethodDefinition' || fieldOf(node, 'abstract') === true

const setterParamTypeNodeOf = (node: OxcNode): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(nodeArray(node, 'params')[0]), {
    onNone: () => undefined,
    onSome: (first) => typeNodeFromField(first, 'typeAnnotation'),
  })

const methodDefinitionTypeNodeOf = (node: OxcNode): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(nodeField(node, 'value')), {
    onNone: () => undefined,
    onSome: (value) =>
      Match.value(stringField(node, 'kind')).pipe(
        Match.when('set', () => setterParamTypeNodeOf(value)),
        Match.orElse(() => typeNodeFromField(value, 'returnType')),
      ),
  })

const tsMethodSignatureTypeNodeOf = (node: OxcNode): OxcNode | undefined =>
  Match.value(stringField(node, 'kind')).pipe(
    Match.when('set', () => setterParamTypeNodeOf(node)),
    Match.orElse(() => typeNodeFromField(node, 'returnType')),
  )

const propertyTypeNodeOf = (node: OxcNode): OxcNode | undefined =>
  Match.value(node.type).pipe(
    Match.when('MethodDefinition', () => methodDefinitionTypeNodeOf(node)),
    Match.when('TSMethodSignature', () => tsMethodSignatureTypeNodeOf(node)),
    Match.orElse(() => typeNodeFromField(node, 'typeAnnotation')),
  )

const isPropertyDefinitionNode = (node: OxcNode): boolean =>
  node.type === 'PropertyDefinition' || node.type === 'TSAbstractPropertyDefinition'

const propertyInitializerOf = (node: OxcNode): OxcNode | undefined =>
  isPropertyDefinitionNode(node) ? nodeField(node, 'value') : undefined

const captureDescriptorOf = (
  node: OxcNode | undefined,
  capture: MutableCapture,
): ReadonlyArray<CaptureDescriptor> =>
  Option.match(Option.fromNullishOr(node), {
    onNone: () => [],
    onSome: (present) => [{ node: present, range: capture }],
  })

const propertyCapturesOf = (
  typeCapture: MutableCapture,
  typeNode: OxcNode | undefined,
  initializer: OptionalNodeCapture | undefined,
): ReadonlyArray<CaptureDescriptor> => [
  ...captureDescriptorOf(typeNode, typeCapture),
  ...captureDescriptorsOf([initializer]),
]

const initializerFieldOf = (initializer: OptionalNodeCapture | undefined): JsonRecord =>
  Option.match(Option.fromNullishOr(initializer), {
    onNone: () => ({}),
    onSome: (present) => ({ initializerTokenRange: captureJson(present.capture) }),
  })

const propertyFlagsFieldOf = (
  kind: 'Property' | 'PropertySignature',
  staticMember: boolean,
  isProtected: boolean,
  isAbstract: boolean,
): JsonRecord =>
  kind === 'Property'
    ? jsonObject({ isStatic: staticMember, isProtected, isAbstract })
    : {}

const methodFlagsFieldOf = (kind: 'Method' | 'MethodSignature', staticMember: boolean, isProtected: boolean, isAbstract: boolean): JsonRecord =>
  kind === 'Method'
    ? jsonObject({ isStatic: staticMember, isProtected, isAbstract })
    : {}

const appendNonEmptyExcerpt = (primary: Array<JsonRecord>, extra: ReadonlyArray<JsonRecord>): void => {
  if (extra.length === 0) return
  appendExcerpt(primary, extra)
}

const appendAncillaryExcerpt = (
  request: DocModelSourceRequest,
  scope: FileScope,
  primary: Array<JsonRecord>,
  refScope: RefScope,
  ancillary: OxcNode | undefined,
): void => {
  Option.match(Option.fromNullishOr(ancillary), {
    onNone: () => undefined,
    onSome: (present) =>
      appendNonEmptyExcerpt(primary, buildExcerpt(request, scope, present, present.start, present.end, [], [], refScope)),
  })
}

const buildItemExcerpt = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  captures: ReadonlyArray<CaptureDescriptor>,
  replacements: ReadonlyArray<Replacement>,
  refScope: RefScope,
  ancillary?: OxcNode,
): Array<JsonRecord> => {
  const primary = [
    ...buildExcerpt(context.request, scope, node, node.start, node.end, captures, replacements, refScope),
  ]
  appendAncillaryExcerpt(context.request, scope, primary, refScope, ancillary)
  return primary
}

const parametersJsonOf = (parameters: ReadonlyArray<ParameterEntry>): ReadonlyArray<Json> =>
  parameters.map(parameterJsonOf)

const parameterJsonOf = (parameter: ParameterEntry): Json =>
  jsonObject({
    parameterName: parameter.name,
    parameterTypeTokenRange: captureJson(parameter.capture),
    isOptional: parameter.optional,
  })

const typeParametersFieldOf = (entries: ReadonlyArray<TypeParameterEntry>): JsonRecord =>
  Option.match(
    Option.fromNullishOr(entries).pipe(Option.filter((list) => list.length > 0)),
    {
      onNone: () => ({}),
      onSome: (list) => ({ typeParameters: typeParameterJsonOf(list) }),
    },
  )

const memberItemForProperty = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  kind: 'Property' | 'PropertySignature',
  containerBaseRef: string,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
  ancillary?: OxcNode,
): BuiltNode => {
  const name = memberKeyOf(scope, node)
  const staticMember = booleanField(node, 'static')
  const typeNode = propertyTypeNodeOf(node)
  const typeCapture = emptyCapture()
  const initializer = optionalNodeCaptureOf(propertyInitializerOf(node))
  const captures = propertyCapturesOf(typeCapture, typeNode, initializer)
  const comment = docCommentOf(context, scope, node.start, parentTag)
  const refScope = makeRefScope(context, scope, new Set(), localRefs, parentRef)
  const excerptTokens = buildItemExcerpt(context, scope, node, captures, [], refScope, ancillary)
  const fields = jsonObject({
    kind,
    canonicalReference: `${memberRefBase(containerBaseRef, name, staticMember)}:member`,
    docComment: comment.rendered,
    excerptTokens,
    isReadonly: isReadonlyProperty(scope, node, ancillary),
    isOptional: booleanField(node, 'optional'),
    releaseTag: releaseNameOf(comment.tag),
    name,
    propertyTypeTokenRange: captureJson(typeCapture),
    ...initializerFieldOf(initializer),
    ...propertyFlagsFieldOf(kind, staticMember, isProtectedMember(node), isAbstractProperty(node)),
  })
  return { sortKey: memberSortKey(name, kind, staticMember), fields }
}

const methodItemFor = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  kind: 'Method' | 'MethodSignature',
  containerBaseRef: string,
  staticMember: boolean,
  overloadIndex: number,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): BuiltNode => {
  const name = memberKeyOf(scope, node)
  const paramsNode = methodParamsNodeOf(node)
  const params = nodeArray(paramsNode, 'params')
  const returnTypeNode = typeNodeFromField(paramsNode, 'returnType')
  const returnCapture = emptyCapture()
  const typeParams = typeParameterData(node)
  const { parameters, captures: paramCaptures, replacements } = buildParameters(scope, params)
  const captures = [
    ...captureDescriptorOf(returnTypeNode, returnCapture),
    ...typeParams.captures,
    ...paramCaptures,
  ]
  const comment = docCommentOf(context, scope, node.start, parentTag)
  const refScope = makeRefScope(context, scope, new Set(typeParams.names), localRefs, parentRef)
  const excerptTokens = buildExcerpt(context.request, scope, node, node.start, node.end, captures, replacements, refScope)
  const fields = jsonObject({
    kind,
    canonicalReference: `${memberRefBase(containerBaseRef, name, staticMember)}:member(${overloadIndex})`,
    docComment: comment.rendered,
    excerptTokens,
    ...methodFlagsFieldOf(kind, staticMember, isProtectedMember(node), isAbstractMethod(node)),
    returnTypeTokenRange: captureJson(returnCapture),
    releaseTag: releaseNameOf(comment.tag),
    overloadIndex,
    parameters: parametersJsonOf(parameters),
    isOptional: booleanField(node, 'optional'),
    name,
    ...typeParametersFieldOf(typeParams.entries),
  })
  return { sortKey: memberSortKey(name, kind, staticMember, overloadIndex), fields }
}

const isMethodDefinitionNode = (node: OxcNode): boolean =>
  node.type === 'MethodDefinition' || node.type === 'TSAbstractMethodDefinition'

const methodValueNodeOf = (node: OxcNode): OxcNode =>
  Option.getOrElse(Option.fromNullishOr(nodeField(node, 'value')), () => node)

const methodParamsNodeOf = (node: OxcNode): OxcNode =>
  isMethodDefinitionNode(node) ? methodValueNodeOf(node) : node

const classNameOf = (containerBaseRef: string): string =>
  Option.getOrElse(
    Option.fromNullishOr(containerBaseRef.slice(containerBaseRef.lastIndexOf('!') + 1).split('.').at(-1)),
    () => '',
  )

const constructorCommentOf = (comment: { readonly rendered: string } | undefined, className: string): string =>
  Option.match(Option.fromNullishOr(comment), {
    onNone: () => `/**\n * Constructs a new instance of the \`${className}\` class\n */\n`,
    onSome: (present) => present.rendered,
  })

const constructorTagOf = (
  comment: { readonly declaredTag: ReleaseTag } | undefined,
  parentTag: ReleaseTag,
): ReleaseTag =>
  Option.match(Option.fromNullishOr(comment), {
    onNone: () => effectiveTag('none', parentTag),
    onSome: (present) => effectiveTag(present.declaredTag, parentTag),
  })

const constructorItemFor = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  containerBaseRef: string,
  overloadIndex: number,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): BuiltNode => {
  const valueNode = nodeField(node, 'value') ?? node
  const params = nodeArray(valueNode, 'params')
  const { parameters, captures: paramCaptures, replacements } = buildParameters(scope, params)
  const comment = attachedCommentOf(scope, node.start, context.request.tsdocConfiguration)
  const className = classNameOf(containerBaseRef)
  const renderedComment = constructorCommentOf(comment, className)
  const tag = constructorTagOf(comment, parentTag)
  const refScope = makeRefScope(context, scope, new Set(), localRefs, parentRef)
  const excerptTokens = buildExcerpt(context.request, scope, node, node.start, node.end, paramCaptures, replacements, refScope)
  const fields = jsonObject({
    kind: 'Constructor',
    canonicalReference: `${containerBaseRef}:constructor(${overloadIndex})`,
    docComment: renderedComment,
    excerptTokens,
    releaseTag: releaseNameOf(tag),
    isProtected: isProtectedMember(node),
    overloadIndex,
    parameters: parametersJsonOf(parameters),
  })
  return { sortKey: `|Constructor|${overloadIndex}`, fields }
}

const signatureMeaningOf = (kind: 'CallSignature' | 'ConstructSignature'): string =>
  kind === 'CallSignature' ? 'call' : 'new'

const signatureSortKeyOf = (kind: 'CallSignature' | 'ConstructSignature', overloadIndex: number): string =>
  kind === 'CallSignature' ? `|CallSignature|${overloadIndex}` : `|ConstructSignature|${overloadIndex}`

const signatureItemFor = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  kind: 'CallSignature' | 'ConstructSignature',
  containerBaseRef: string,
  overloadIndex: number,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): BuiltNode => {
  const params = nodeArray(node, 'params')
  const returnTypeNode = typeNodeFromField(node, 'returnType')
  const returnCapture = emptyCapture()
  const typeParams = typeParameterData(node)
  const { parameters, captures: paramCaptures, replacements } = buildParameters(scope, params)
  const captures = [
    ...captureDescriptorOf(returnTypeNode, returnCapture),
    ...typeParams.captures,
    ...paramCaptures,
  ]
  const comment = docCommentOf(context, scope, node.start, parentTag)
  const refScope = makeRefScope(context, scope, new Set(typeParams.names), localRefs, parentRef)
  const excerptTokens = buildExcerpt(context.request, scope, node, node.start, node.end, captures, replacements, refScope)
  const meaning = signatureMeaningOf(kind)
  const fields = jsonObject({
    kind,
    canonicalReference: `${containerBaseRef}:${meaning}(${overloadIndex})`,
    docComment: comment.rendered,
    excerptTokens,
    returnTypeTokenRange: captureJson(returnCapture),
    releaseTag: releaseNameOf(comment.tag),
    overloadIndex,
    parameters: parametersJsonOf(parameters),
    ...typeParametersFieldOf(typeParams.entries),
  })
  return { sortKey: signatureSortKeyOf(kind, overloadIndex), fields }
}

const indexSignatureItemFor = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  containerBaseRef: string,
  overloadIndex: number,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): BuiltNode => {
  const params = nodeArray(node, 'parameters')
  const returnTypeNode = typeNodeFromField(node, 'typeAnnotation')
  const returnCapture = emptyCapture()
  const captures = captureDescriptorOf(returnTypeNode, returnCapture)
  const { parameters, captures: paramCaptures, replacements } = buildParameters(scope, params)
  const allCaptures = [...captures, ...paramCaptures]
  const comment = docCommentOf(context, scope, node.start, parentTag)
  const refScope = makeRefScope(context, scope, new Set(), localRefs, parentRef)
  const excerptTokens = buildExcerpt(context.request, scope, node, node.start, node.end, allCaptures, replacements, refScope)
  const fields = jsonObject({
    kind: 'IndexSignature',
    canonicalReference: `${containerBaseRef}:index(${overloadIndex})`,
    docComment: comment.rendered,
    excerptTokens,
    isReadonly: booleanField(node, 'readonly'),
    returnTypeTokenRange: captureJson(returnCapture),
    releaseTag: releaseNameOf(comment.tag),
    overloadIndex,
    parameters: parametersJsonOf(parameters),
  })
  return { sortKey: `|IndexSignature|${overloadIndex}`, fields }
}

type MemberBuildState = {
  readonly context: BuildContext
  readonly scope: FileScope
  readonly containerBaseRef: string
  readonly parentTag: ReleaseTag
  readonly localRefs: ReadonlyMap<string, string>
  readonly parentRef?: RefScope
  readonly items: Array<BuiltNode>
  readonly overloadCounts: Map<string, number>
  readonly setters: ReadonlyMap<string, OxcNode>
  readonly emittedAccessors: Set<string>
}

const nextOverloadCount = (counts: Map<string, number>, key: string): number => {
  const next = (counts.get(key) ?? 0) + 1
  counts.set(key, next)
  return next
}

const ACCESSOR_MEMBER_NODE_TYPES = new Set(['MethodDefinition', 'TSAbstractMethodDefinition', 'TSMethodSignature'])

const accessorKeyOf = (name: string, staticMember: boolean): string => `${name}:${staticLabelOf(staticMember)}`

const recordSetterIfAbsent = (setters: Map<string, OxcNode>, key: string, node: OxcNode): void => {
  if (!setters.has(key)) setters.set(key, node)
}

const collectSetter = (scope: FileScope, setters: Map<string, OxcNode>, node: OxcNode): void => {
  if (stringField(node, 'kind') !== 'set') return
  recordSetterIfAbsent(setters, accessorKeyOf(memberKeyOf(scope, node), booleanField(node, 'static')), node)
}

const collectSetterIfAccessor = (scope: FileScope, setters: Map<string, OxcNode>, node: OxcNode): void => {
  if (!ACCESSOR_MEMBER_NODE_TYPES.has(node.type)) return
  collectSetter(scope, setters, node)
}

const settersOf = (scope: FileScope, bodies: ReadonlyArray<ReadonlyArray<OxcNode>>): Map<string, OxcNode> => {
  const setters = new Map<string, OxcNode>()
  bodies.forEach((body) => body.forEach((node) => collectSetterIfAccessor(scope, setters, node)))
  return setters
}

const hasPrivateKey = (node: OxcNode): boolean =>
  Option.match(Option.fromNullishOr(nodeField(node, 'key')), {
    onNone: () => false,
    onSome: (key) => key.type === 'PrivateIdentifier',
  })

const isPrivatePropertyDefinition = (node: OxcNode): boolean =>
  stringField(node, 'accessibility') === 'private' || hasPrivateKey(node)

const pushPropertyDefinition = (state: MemberBuildState, node: OxcNode): void => {
  if (isPrivatePropertyDefinition(node)) return
  state.items.push(
    memberItemForProperty(state.context, state.scope, node, 'Property', state.containerBaseRef, state.parentTag, state.localRefs, state.parentRef),
  )
}

const pushPropertySignature = (state: MemberBuildState, node: OxcNode): void => {
  state.items.push(
    memberItemForProperty(state.context, state.scope, node, 'PropertySignature', state.containerBaseRef, state.parentTag, state.localRefs, state.parentRef),
  )
}

const emitAccessorIfUnseen = (state: MemberBuildState, node: OxcNode, key: string): void => {
  if (state.emittedAccessors.has(key)) return
  state.emittedAccessors.add(key)
  state.items.push(
    memberItemForProperty(
      state.context,
      state.scope,
      node,
      'Property',
      state.containerBaseRef,
      state.parentTag,
      state.localRefs,
      state.parentRef,
      state.setters.get(key),
    ),
  )
}

const isAccessorMethodKind = (kind: string | undefined): kind is 'get' | 'set' =>
  kind === 'get' || kind === 'set'

const pushTsAccessor = (state: MemberBuildState, node: OxcNode, methodKind: 'get' | 'set'): void => {
  if (methodKind === 'set') return
  emitAccessorIfUnseen(state, node, accessorKeyOf(memberKeyOf(state.scope, node), false))
}

const pushSignatureMethod = (state: MemberBuildState, node: OxcNode): void => {
  const name = memberKeyOf(state.scope, node)
  const overloadIndex = nextOverloadCount(state.overloadCounts, `method:${name}:instance`)
  state.items.push(
    methodItemFor(
      state.context,
      state.scope,
      node,
      'MethodSignature',
      state.containerBaseRef,
      false,
      overloadIndex,
      state.parentTag,
      state.localRefs,
      state.parentRef,
    ),
  )
}

const pushMethodSignature = (state: MemberBuildState, node: OxcNode): void => {
  const methodKind = stringField(node, 'kind')
  return isAccessorMethodKind(methodKind)
    ? pushTsAccessor(state, node, methodKind)
    : pushSignatureMethod(state, node)
}

const pushClassAccessor = (
  state: MemberBuildState,
  node: OxcNode,
  methodKind: 'get' | 'set',
  staticMember: boolean,
): void => {
  if (methodKind === 'set') return
  emitAccessorIfUnseen(state, node, accessorKeyOf(memberKeyOf(state.scope, node), staticMember))
}

const pushConstructorItem = (state: MemberBuildState, node: OxcNode): void => {
  const overloadIndex = nextOverloadCount(state.overloadCounts, 'constructor')
  state.items.push(
    constructorItemFor(state.context, state.scope, node, state.containerBaseRef, overloadIndex, state.parentTag, state.localRefs, state.parentRef),
  )
}

const pushMethodItem = (state: MemberBuildState, node: OxcNode, staticMember: boolean): void => {
  const name = memberKeyOf(state.scope, node)
  const overloadIndex = nextOverloadCount(state.overloadCounts, `method:${name}:${staticLabelOf(staticMember)}`)
  state.items.push(
    methodItemFor(
      state.context,
      state.scope,
      node,
      'Method',
      state.containerBaseRef,
      staticMember,
      overloadIndex,
      state.parentTag,
      state.localRefs,
      state.parentRef,
    ),
  )
}

type MethodKindHandler = (state: MemberBuildState, node: OxcNode, staticMember: boolean) => void

const METHOD_KIND_HANDLERS: ReadonlyMap<string, MethodKindHandler> = new Map([
  ['constructor', (state, node) => pushConstructorItem(state, node)],
  ['get', (state, node, staticMember) => pushClassAccessor(state, node, 'get', staticMember)],
  ['set', (state, node, staticMember) => pushClassAccessor(state, node, 'set', staticMember)],
])

const methodKindOf = (node: OxcNode): string =>
  Option.getOrElse(Option.fromNullishOr(stringField(node, 'kind')), () => 'method')

const dispatchMethodKind = (
  state: MemberBuildState,
  node: OxcNode,
  methodKind: string,
  staticMember: boolean,
): void => {
  const handler = METHOD_KIND_HANDLERS.get(methodKind)
  if (handler === undefined) {
    pushMethodItem(state, node, staticMember)
    return
  }
  handler(state, node, staticMember)
}

const pushMethodDefinition = (state: MemberBuildState, node: OxcNode): void => {
  if (stringField(node, 'accessibility') === 'private') return
  dispatchMethodKind(state, node, methodKindOf(node), booleanField(node, 'static'))
}

const pushIndexSignature = (state: MemberBuildState, node: OxcNode): void => {
  const overloadIndex = nextOverloadCount(state.overloadCounts, 'index')
  state.items.push(
    indexSignatureItemFor(state.context, state.scope, node, state.containerBaseRef, overloadIndex, state.parentTag, state.localRefs, state.parentRef),
  )
}

const pushCallSignature = (state: MemberBuildState, node: OxcNode): void => {
  const overloadIndex = nextOverloadCount(state.overloadCounts, 'call')
  state.items.push(
    signatureItemFor(state.context, state.scope, node, 'CallSignature', state.containerBaseRef, overloadIndex, state.parentTag, state.localRefs, state.parentRef),
  )
}

const pushConstructSignature = (state: MemberBuildState, node: OxcNode): void => {
  const overloadIndex = nextOverloadCount(state.overloadCounts, 'construct')
  state.items.push(
    signatureItemFor(state.context, state.scope, node, 'ConstructSignature', state.containerBaseRef, overloadIndex, state.parentTag, state.localRefs, state.parentRef),
  )
}

type MemberNodeHandler = (state: MemberBuildState, node: OxcNode) => void

const MEMBER_NODE_HANDLERS: ReadonlyMap<string, MemberNodeHandler> = new Map([
  ['PropertyDefinition', pushPropertyDefinition],
  ['TSAbstractPropertyDefinition', pushPropertyDefinition],
  ['TSPropertySignature', pushPropertySignature],
  ['TSMethodSignature', pushMethodSignature],
  ['MethodDefinition', pushMethodDefinition],
  ['TSAbstractMethodDefinition', pushMethodDefinition],
  ['TSIndexSignature', pushIndexSignature],
  ['TSCallSignatureDeclaration', pushCallSignature],
  ['TSConstructSignatureDeclaration', pushConstructSignature],
])

const visitBuiltMemberNode = (state: MemberBuildState, node: OxcNode): void => {
  const handler = MEMBER_NODE_HANDLERS.get(node.type)
  if (handler === undefined) return
  handler(state, node)
}

const buildMembers = (
  context: BuildContext,
  scope: FileScope,
  bodies: ReadonlyArray<ReadonlyArray<OxcNode>>,
  containerBaseRef: string,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): ReadonlyArray<BuiltNode> => {
  const state: MemberBuildState = {
    context,
    scope,
    containerBaseRef,
    parentTag,
    localRefs,
    ...(parentRef === undefined ? {} : { parentRef }),
    items: [],
    overloadCounts: new Map(),
    setters: settersOf(scope, bodies),
    emittedAccessors: new Set(),
  }
  bodies.forEach((body) => body.forEach((node) => visitBuiltMemberNode(state, node)))
  return state.items
}

const requiredFirstDeclaration = (declarations: ReadonlyArray<DeclarationLike>, message: string): DeclarationLike =>
  Option.match(Option.fromNullishOr(declarations[0]), {
    onNone: () => {
      throw new Error(message)
    },
    onSome: (declaration) => declaration,
  })

const declarationRootEndOf = (node: OxcNode): number =>
  Option.match(Option.fromNullishOr(nodeField(node, 'body')), {
    onNone: () => node.end,
    onSome: (body) => body.start,
  })

const superClassRangeEndOf = (superClass: OxcNode, typeArgs: OxcNode | undefined): number =>
  Option.match(Option.fromNullishOr(typeArgs), {
    onNone: () => superClass.end,
    onSome: (args) => args.end,
  })

const superClassRangeNodeOf = (node: OxcNode): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(nodeField(node, 'superClass')), {
    onNone: () => undefined,
    onSome: (superClass) => ({
      type: 'SuperClassRange',
      start: superClass.start,
      end: superClassRangeEndOf(superClass, nodeField(node, 'superTypeArguments')),
    }),
  })

const pushHeritageCapture = (
  captures: Array<CaptureDescriptor>,
  ranges: Array<MutableCapture>,
  node: OxcNode,
): void => {
  const capture = emptyCapture()
  captures.push({ node, range: capture })
  ranges.push(capture)
}

const addClassHeritage = (
  node: OxcNode,
  captures: Array<CaptureDescriptor>,
  extendsRanges: Array<MutableCapture>,
  implementsRanges: Array<MutableCapture>,
): void => {
  Option.match(Option.fromNullishOr(superClassRangeNodeOf(node)), {
    onNone: () => undefined,
    onSome: (rangeNode) => pushHeritageCapture(captures, extendsRanges, rangeNode),
  })
  nodeArray(node, 'implements').forEach((heritage) => pushHeritageCapture(captures, implementsRanges, heritage))
}

const addInterfaceHeritage = (
  node: OxcNode,
  captures: Array<CaptureDescriptor>,
  extendsRanges: Array<MutableCapture>,
): void => {
  nodeArray(node, 'extends').forEach((heritage) => pushHeritageCapture(captures, extendsRanges, heritage))
}

const addHeritageForKind = (
  kind: 'class' | 'interface',
  node: OxcNode,
  captures: Array<CaptureDescriptor>,
  extendsRanges: Array<MutableCapture>,
  implementsRanges: Array<MutableCapture>,
): void => {
  if (kind === 'class') {
    addClassHeritage(node, captures, extendsRanges, implementsRanges)
    return
  }
  addInterfaceHeritage(node, captures, extendsRanges)
}

const declarationBodiesOf = (declaration: DeclarationLike): ReadonlyArray<ReadonlyArray<OxcNode>> =>
  Option.match(Option.fromNullishOr(nodeField(declaredNodeOf(declaration), 'body')), {
    onNone: () => [],
    onSome: (body) => [nodeArray(body, 'body')],
  })

const kindLabelOf = (kind: 'class' | 'interface'): string => (kind === 'class' ? 'Class' : 'Interface')

const classAbstractFieldOf = (kind: 'class' | 'interface', node: OxcNode): JsonRecord =>
  kind === 'class' ? jsonObject({ isAbstract: booleanField(node, 'abstract') }) : {}

const heritageListFieldOf = (
  kind: 'class' | 'interface',
  extendsRanges: ReadonlyArray<MutableCapture>,
  implementsRanges: ReadonlyArray<MutableCapture>,
): JsonRecord =>
  kind === 'class'
    ? jsonObject({ implementsTokenRanges: implementsRanges.map(captureJson) })
    : jsonObject({ extendsTokenRanges: extendsRanges.map(captureJson) })

const extendsRangeFieldOf = (capture: MutableCapture | undefined): JsonRecord =>
  Option.match(Option.fromNullishOr(capture), {
    onNone: () => ({}),
    onSome: (present) => ({ extendsTokenRange: captureJson(present) }),
  })

const classExtendsRangeFieldOf = (
  kind: 'class' | 'interface',
  extendsRanges: ReadonlyArray<MutableCapture>,
): JsonRecord => (kind === 'class' ? extendsRangeFieldOf(extendsRanges[0]) : {})

const classOrInterfaceItem = (
  context: BuildContext,
  scope: FileScope,
  declarations: ReadonlyArray<DeclarationLike>,
  kind: 'class' | 'interface',
  name: string,
  containerBaseRef: string,
  parentTag: ReleaseTag | undefined,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): BuiltNode => {
  const declaration = requiredFirstDeclaration(declarations, `missing declaration for ${name}`)
  const node = declaredNodeOf(declaration)
  const rootEnd = declarationRootEndOf(node)
  const typeParams = typeParameterData(node)
  const captures: Array<CaptureDescriptor> = [...typeParams.captures]
  const extendsRanges: Array<MutableCapture> = []
  const implementsRanges: Array<MutableCapture> = []
  addHeritageForKind(kind, node, captures, extendsRanges, implementsRanges)
  const comment = docCommentOf(context, scope, declaration.statementStart, parentTag)
  const refScope = makeRefScope(context, scope, new Set(typeParams.names), localRefs, parentRef)
  const excerptTokens = buildExcerpt(
    context.request,
    scope,
    node,
    declaration.statementStart,
    rootEnd,
    captures,
    [],
    refScope,
  )
  const bodies = declarations.flatMap(declarationBodiesOf)
  const childItems = buildMembers(context, scope, bodies, containerBaseRef, comment.tag, localRefs, refScope)
  const fields = jsonObject({
    kind: kindLabelOf(kind),
    canonicalReference: `${containerBaseRef}:${kind}`,
    docComment: comment.rendered,
    excerptTokens,
    fileUrlPath: relativeFileUrlPath(context.projectFolder, scope.path),
    releaseTag: releaseNameOf(comment.tag),
    ...classAbstractFieldOf(kind, node),
    name,
    preserveMemberOrder: false,
    ...heritageListFieldOf(kind, extendsRanges, implementsRanges),
    ...classExtendsRangeFieldOf(kind, extendsRanges),
    ...typeParametersFieldOf(typeParams.entries),
  })
  return { sortKey: itemSortKey(name, kindLabelOf(kind)), fields, children: childItems }
}

const identifierFieldTextOf = (node: OxcNode | undefined): string =>
  Option.match(Option.fromNullishOr(node), {
    onNone: () => '',
    onSome: (present) => Option.getOrElse(Option.fromNullishOr(identifierNameOf(present)), () => ''),
  })

const enumMemberItem = (
  context: BuildContext,
  scope: FileScope,
  node: OxcNode,
  containerBaseRef: string,
  parentTag: ReleaseTag,
  localRefs: ReadonlyMap<string, string>,
  parentRef?: RefScope,
): BuiltNode => {
  const name = identifierFieldTextOf(nodeField(node, 'id'))
  const initializer = optionalNodeCaptureOf(nodeField(node, 'initializer'))
  const captures = captureDescriptorsOf([initializer])
  const comment = docCommentOf(context, scope, node.start, parentTag)
  const refScope = makeRefScope(context, scope, new Set(), localRefs, parentRef)
  const excerptTokens = buildExcerpt(context.request, scope, node, node.start, node.end, captures, [], refScope)
  const fields = jsonObject({
    kind: 'EnumMember',
    canonicalReference: `${containerBaseRef}.${name}:member`,
    docComment: comment.rendered,
    excerptTokens,
    ...initializerFieldOf(initializer),
    releaseTag: releaseNameOf(comment.tag),
    name,
  })
  return { sortKey: `${name}|EnumMember`, fields }
}

const enumBodyMembersOf = (declaration: DeclarationLike): ReadonlyArray<OxcNode> =>
  Option.match(Option.fromNullishOr(nodeField(declaredNodeOf(declaration), 'body')), {
    onNone: () => [],
    onSome: (body) => nodeArray(body, 'members'),
  })

const enumItem = (
  context: BuildContext,
  scope: FileScope,
  declarations: ReadonlyArray<DeclarationLike>,
  name: string,
  containerBaseRef: string,
  parentTag: ReleaseTag | undefined,
): BuiltNode => {
  const declaration = requiredFirstDeclaration(declarations, `missing enum declaration for ${name}`)
  const node = declaredNodeOf(declaration)
  const rootEnd = declarationRootEndOf(node)
  const comment = docCommentOf(context, scope, declaration.statementStart, parentTag)
  const refScope = makeRefScope(context, scope)
  const excerptTokens = buildExcerpt(
    context.request,
    scope,
    node,
    declaration.statementStart,
    rootEnd,
    [],
    [],
    refScope,
  )
  const members = declarations
    .flatMap(enumBodyMembersOf)
    .map((member) => enumMemberItem(context, scope, member, containerBaseRef, comment.tag, new Map(), refScope))
  const preserve = context.enumMemberOrder === 'preserve'
  const ordered = preserve ? members : members.slice().sort((left, right) => compareCollated(left.sortKey, right.sortKey))
  const fields = jsonObject({
    kind: 'Enum',
    canonicalReference: `${containerBaseRef}:enum`,
    docComment: comment.rendered,
    excerptTokens,
    fileUrlPath: relativeFileUrlPath(context.projectFolder, scope.path),
    releaseTag: releaseNameOf(comment.tag),
    name,
    preserveMemberOrder: preserve,
  })
  return { sortKey: itemSortKey(name, 'Enum'), fields, children: ordered }
}

const typeAliasItem = (
  context: BuildContext,
  scope: FileScope,
  declaration: DeclarationLike,
  name: string,
  containerBaseRef: string,
  parentTag: ReleaseTag | undefined,
): BuiltNode => {
  const node = declaredNodeOf(declaration)
  const typeNode = typeNodeOf(nodeField(node, 'typeAnnotation'))
  const typeCapture = emptyCapture()
  const typeParams = typeParameterData(node)
  const captures = [...captureDescriptorOf(typeNode, typeCapture), ...typeParams.captures]
  const comment = docCommentOf(context, scope, declaration.statementStart, parentTag)
  const refScope = makeRefScope(context, scope, new Set(typeParams.names))
  const excerptTokens = buildExcerpt(
    context.request,
    scope,
    node,
    declaration.statementStart,
    node.end,
    captures,
    [],
    refScope,
  )
  const fields = jsonObject({
    kind: 'TypeAlias',
    canonicalReference: `${containerBaseRef}:type`,
    docComment: comment.rendered,
    excerptTokens,
    fileUrlPath: relativeFileUrlPath(context.projectFolder, scope.path),
    releaseTag: releaseNameOf(comment.tag),
    name,
    ...typeParametersFieldOf(typeParams.entries),
    typeTokenRange: captureJson(typeCapture),
  })
  return { sortKey: itemSortKey(name, 'TypeAlias'), fields }
}

const variableTypeNodeOf = (declarator: OxcNode): OxcNode | undefined =>
  Option.match(Option.fromNullishOr(nodeField(declarator, 'id')), {
    onNone: () => undefined,
    onSome: (id) => typeNodeFromField(id, 'typeAnnotation'),
  })

const variableIsReadonly = (declaration: DeclarationLike, scope: FileScope): boolean =>
  declaration.declared.constant === true || hasReadonlyTag(scope, declaration.statementStart)

const variableItem = (
  context: BuildContext,
  scope: FileScope,
  declaration: DeclarationLike,
  name: string,
  containerBaseRef: string,
  parentTag: ReleaseTag | undefined,
): BuiltNode => {
  if (declaration.declared.kind !== 'variable') throw new Error(`expected variable declaration for ${name}`)
  const declarator = declaredNodeOf(declaration)
  const typeNode = variableTypeNodeOf(declarator)
  const typeCapture = emptyCapture()
  const initCapture = optionalNodeCaptureOf(nodeField(declarator, 'init'))
  const captures = [...captureDescriptorOf(typeNode, typeCapture), ...captureDescriptorsOf([initCapture])]
  const comment = docCommentOf(context, scope, declaration.statementStart, parentTag)
  const refScope = makeRefScope(context, scope)
  const excerptTokens = buildExcerpt(
    context.request,
    scope,
    declarator,
    declarator.start,
    declarator.end,
    captures,
    [],
    refScope,
  )
  const fields = jsonObject({
    kind: 'Variable',
    canonicalReference: `${containerBaseRef}:var`,
    docComment: comment.rendered,
    excerptTokens,
    fileUrlPath: relativeFileUrlPath(context.projectFolder, scope.path),
    isReadonly: variableIsReadonly(declaration, scope),
    releaseTag: releaseNameOf(comment.tag),
    name,
    ...initializerFieldOf(initCapture),
    variableTypeTokenRange: captureJson(typeCapture),
  })
  return { sortKey: itemSortKey(name, 'Variable'), fields }
}

const functionItem = (
  context: BuildContext,
  scope: FileScope,
  declaration: DeclarationLike,
  name: string,
  containerBaseRef: string,
  overloadIndex: number,
  parentTag: ReleaseTag | undefined,
): BuiltNode => {
  const node = declaredNodeOf(declaration)
  const params = nodeArray(node, 'params')
  const returnTypeNode = typeNodeFromField(node, 'returnType')
  const returnCapture = emptyCapture()
  const typeParams = typeParameterData(node)
  const { parameters, captures: paramCaptures, replacements } = buildParameters(scope, params)
  const captures = [
    ...captureDescriptorOf(returnTypeNode, returnCapture),
    ...typeParams.captures,
    ...paramCaptures,
  ]
  const comment = docCommentOf(context, scope, declaration.statementStart, parentTag)
  const refScope = makeRefScope(context, scope, new Set(typeParams.names))
  const excerptTokens = buildExcerpt(
    context.request,
    scope,
    node,
    declaration.statementStart,
    node.end,
    captures,
    replacements,
    refScope,
  )
  const fields = jsonObject({
    kind: 'Function',
    canonicalReference: `${containerBaseRef}:function(${overloadIndex})`,
    docComment: comment.rendered,
    excerptTokens,
    fileUrlPath: relativeFileUrlPath(context.projectFolder, scope.path),
    returnTypeTokenRange: captureJson(returnCapture),
    releaseTag: releaseNameOf(comment.tag),
    overloadIndex,
    parameters: parametersJsonOf(parameters),
    name,
    ...typeParametersFieldOf(typeParams.entries),
  })
  return { sortKey: overloadSortKey(name, 'Function', overloadIndex), fields }
}

type NamespaceSegment = {
  readonly name: string
  readonly start: number
  readonly end: number
}

const identifierNamespaceSegmentOf = (id: OxcNode): ReadonlyArray<NamespaceSegment> =>
  Option.match(Option.fromNullishOr(identifierNameOf(id)), {
    onNone: () => [],
    onSome: (name) => [{ name, start: id.start, end: id.end }],
  })

const qualifiedNamespaceSegmentsOf = (id: OxcNode): ReadonlyArray<NamespaceSegment> =>
  id.type === 'TSQualifiedName'
    ? [...namespaceSegmentsOf(nodeField(id, 'left')), ...namespaceSegmentsOf(nodeField(id, 'right'))]
    : []

const namespaceSegmentsOf = (id: OxcNode | undefined): ReadonlyArray<NamespaceSegment> =>
  Option.match(Option.fromNullishOr(id), {
    onNone: () => [],
    onSome: (present) =>
      present.type === 'Identifier' ? identifierNamespaceSegmentOf(present) : qualifiedNamespaceSegmentsOf(present),
  })

type NamespaceDeclaration = {
  readonly node: OxcNode
  readonly segments: ReadonlyArray<NamespaceSegment>
  readonly statementStart: number
  readonly bodyNode: OxcNode | undefined
}

const resolvedNamespaceSegments = (
  segments: ReadonlyArray<NamespaceSegment>,
  fallbackName: string,
  node: OxcNode,
): ReadonlyArray<NamespaceSegment> =>
  segments.length > 0
    ? segments
    : [{ name: fallbackName, start: node.start, end: node.start + fallbackName.length }]

const namespaceDeclarationOf = (declaration: DeclarationLike, fallbackName: string): NamespaceDeclaration => {
  const node = declaredNodeOf(declaration)
  const segments = namespaceSegmentsOf(nodeField(node, 'id'))
  return {
    node,
    segments: resolvedNamespaceSegments(segments, fallbackName, node),
    statementStart: declaration.statementStart,
    bodyNode: nodeField(node, 'body'),
  }
}

const namespaceRootEndOf = (entry: NamespaceDeclaration): number =>
  Option.match(Option.fromNullishOr(entry.bodyNode), {
    onNone: () => entry.node.end,
    onSome: (bodyNode) => bodyNode.start,
  })

const firstNamespaceDeclaration = (
  exact: ReadonlyArray<NamespaceDeclaration>,
  deeper: ReadonlyArray<NamespaceDeclaration>,
): NamespaceDeclaration | undefined => exact[0] ?? deeper[0]

const requiredNamespaceRepresentative = (
  exact: ReadonlyArray<NamespaceDeclaration>,
  deeper: ReadonlyArray<NamespaceDeclaration>,
  name: string,
): NamespaceDeclaration =>
  Option.match(Option.fromNullishOr(firstNamespaceDeclaration(exact, deeper)), {
    onNone: () => {
      throw new Error(`missing namespace declaration for ${name}`)
    },
    onSome: (representative) => representative,
  })

const namespaceCommentOf = (
  context: BuildContext,
  scope: FileScope,
  representative: NamespaceDeclaration,
  parentTag: ReleaseTag | undefined,
  isRoot: boolean,
): { readonly rendered: string; readonly tag: ReleaseTag } =>
  isRoot
    ? docCommentOf(context, scope, representative.statementStart, parentTag)
    : { rendered: '', tag: effectiveTag('none', parentTag) }

const requiredNamespaceEntry = (
  entries: ReadonlyArray<NamespaceDeclaration>,
  name: string,
): NamespaceDeclaration =>
  Option.match(Option.fromNullishOr(entries[0]), {
    onNone: () => {
      throw new Error(`missing namespace declaration for ${name}`)
    },
    onSome: (entry) => entry,
  })

const namespaceSegmentStartOf = (entry: NamespaceDeclaration, depth: number): number =>
  Option.match(Option.fromNullishOr(entry.segments[depth - 1]), {
    onNone: () => entry.node.start,
    onSome: (segment) => segment.start,
  })

const exactNamespaceExcerptOf = (
  context: BuildContext,
  scope: FileScope,
  entry: NamespaceDeclaration,
  isRoot: boolean,
  depth: number,
  refScope: RefScope,
): ReadonlyArray<JsonRecord> => {
  const rootEnd = namespaceRootEndOf(entry)
  return isRoot
    ? buildExcerpt(context.request, scope, entry.node, entry.statementStart, rootEnd, [], [], refScope)
    : [{ kind: 'Content', text: scope.text.slice(namespaceSegmentStartOf(entry, depth), rootEnd) }]
}

const deeperNamespaceExcerptOf = (
  context: BuildContext,
  scope: FileScope,
  entry: NamespaceDeclaration,
  isRoot: boolean,
  depth: number,
  refScope: RefScope,
): ReadonlyArray<JsonRecord> => {
  if (isRoot) {
    return buildExcerpt(context.request, scope, entry.node, entry.statementStart, entry.node.end, [], [], refScope)
  }
  return buildExcerpt(
    context.request,
    scope,
    entry.node,
    namespaceSegmentStartOf(entry, depth),
    entry.node.end,
    [],
    [],
    refScope,
  )
}

const namespaceExcerptTokensOf = (
  context: BuildContext,
  scope: FileScope,
  exact: ReadonlyArray<NamespaceDeclaration>,
  deeper: ReadonlyArray<NamespaceDeclaration>,
  name: string,
  isRoot: boolean,
  depth: number,
  refScope: RefScope,
): ReadonlyArray<JsonRecord> =>
  exact.length > 0
    ? exactNamespaceExcerptOf(context, scope, requiredNamespaceEntry(exact, name), isRoot, depth, refScope)
    : deeperNamespaceExcerptOf(context, scope, requiredNamespaceEntry(deeper, name), isRoot, depth, refScope)

const namespaceBodyStatementsOf = (entry: NamespaceDeclaration): ReadonlyArray<OxcNode> =>
  Option.match(Option.fromNullishOr(entry.bodyNode), {
    onNone: () => [],
    onSome: (bodyNode) => (bodyNode.type === 'TSModuleBlock' ? nodeArray(bodyNode, 'body') : []),
  })

const childNamespaceGroupFor = (
  groups: Map<string, Array<NamespaceDeclaration>>,
  name: string,
): Array<NamespaceDeclaration> => {
  const existing = groups.get(name)
  if (existing !== undefined) return existing
  const created: Array<NamespaceDeclaration> = []
  groups.set(name, created)
  return created
}

const addChildNamespaceGroup = (
  groups: Map<string, Array<NamespaceDeclaration>>,
  entry: NamespaceDeclaration,
  depth: number,
): void => {
  const next = entry.segments[depth]
  if (next === undefined) return
  childNamespaceGroupFor(groups, next.name).push(entry)
}

const isChildNamespaceNamed = (name: string) => (child: BuiltNode): boolean =>
  child.fields['kind'] === 'Namespace' && child.fields['name'] === name

const findExistingChildNamespaceIndex = (items: ReadonlyArray<BuiltNode>, name: string): number =>
  items.findIndex(isChildNamespaceNamed(name))

const existingChildAt = (items: ReadonlyArray<BuiltNode>, index: number): BuiltNode | undefined =>
  index === -1 ? undefined : items[index]

const optionalChildrenOf = (children: ReadonlyArray<BuiltNode> | undefined): ReadonlyArray<BuiltNode> =>
  children === undefined ? [] : children

const mergedNamespaceChildren = (existing: BuiltNode, nested: BuiltNode): ReadonlyArray<BuiltNode> => [
  ...optionalChildrenOf(existing.children),
  ...optionalChildrenOf(nested.children),
]

const pushOrMergeChildNamespace = (
  items: Array<BuiltNode>,
  index: number,
  nested: BuiltNode,
): void => {
  Option.match(Option.fromNullishOr(existingChildAt(items, index)), {
    onNone: () => {
      items.push(nested)
      return undefined
    },
    onSome: (existing) => {
      items[index] = { ...existing, children: mergedNamespaceChildren(existing, nested) }
      return undefined
    },
  })
}

const addNamespaceMemberItems = (
  childItems: Array<BuiltNode>,
  context: BuildContext,
  scope: FileScope,
  statements: ReadonlyArray<OxcNode>,
  containerBaseRef: string,
  parentTag: ReleaseTag,
  localRefs: Map<string, string>,
  refScope: RefScope,
): void => {
  if (statements.length === 0) return
  childItems.push(...buildNamespaceMembers(context, scope, statements, containerBaseRef, parentTag, localRefs, refScope))
}

const buildNamespaceItem = (
  context: BuildContext,
  scope: FileScope,
  declarations: ReadonlyArray<NamespaceDeclaration>,
  name: string,
  depth: number,
  containerBaseRef: string,
  parentTag: ReleaseTag | undefined,
  parentRef?: RefScope,
): BuiltNode => {
  const exact = declarations.filter((entry) => entry.segments.length === depth)
  const deeper = declarations.filter((entry) => entry.segments.length > depth)
  const representative = requiredNamespaceRepresentative(exact, deeper, name)
  const isRoot = depth === 1
  const comment = namespaceCommentOf(context, scope, representative, parentTag, isRoot)
  const refScope = makeRefScope(context, scope, new Set(), new Map(), parentRef)
  const excerptTokens = namespaceExcerptTokensOf(context, scope, exact, deeper, name, isRoot, depth, refScope)
  const localRefs = new Map<string, string>()
  const childItems: Array<BuiltNode> = []
  const statements = exact.flatMap(namespaceBodyStatementsOf)
  addNamespaceMemberItems(childItems, context, scope, statements, containerBaseRef, comment.tag, localRefs, refScope)
  const childGroups = new Map<string, Array<NamespaceDeclaration>>()
  deeper.forEach((entry) => addChildNamespaceGroup(childGroups, entry, depth))
  childGroups.forEach((childDeclarations, childName) => {
    const childBaseRef = `${containerBaseRef}.${childName}`
    localRefs.set(childName, `${childBaseRef}:namespace`)
    const nested = buildNamespaceItem(
      context,
      scope,
      childDeclarations,
      childName,
      depth + 1,
      childBaseRef,
      comment.tag,
      refScope,
    )
    pushOrMergeChildNamespace(childItems, findExistingChildNamespaceIndex(childItems, childName), nested)
  })
  const fields = jsonObject({
    kind: 'Namespace',
    canonicalReference: `${containerBaseRef}:namespace`,
    docComment: comment.rendered,
    excerptTokens,
    fileUrlPath: relativeFileUrlPath(context.projectFolder, scope.path),
    releaseTag: releaseNameOf(comment.tag),
    name,
    preserveMemberOrder: false,
  })
  return { sortKey: itemSortKey(name, 'Namespace'), fields, children: childItems }
}

const namespaceItem = (
  context: BuildContext,
  scope: FileScope,
  declarations: ReadonlyArray<DeclarationLike>,
  name: string,
  containerBaseRef: string,
  parentTag: ReleaseTag | undefined,
  parentRef?: RefScope,
): BuiltNode =>
  buildNamespaceItem(
    context,
    scope,
    declarations.map((declaration) => namespaceDeclarationOf(declaration, name)),
    name,
    1,
    containerBaseRef,
    parentTag,
    parentRef,
  )

type NamespaceEntry = { readonly node: OxcNode; readonly statementStart: number }

const exportDeclarationOf = (statement: OxcNode): OxcNode | undefined =>
  statement.type === 'ExportNamedDeclaration' ? nodeField(statement, 'declaration') : undefined

const namespaceEntryOf = (statement: OxcNode): NamespaceEntry =>
  Option.match(Option.fromNullishOr(exportDeclarationOf(statement)), {
    onNone: () => ({ node: statement, statementStart: statement.start }),
    onSome: (declaration) => ({ node: declaration, statementStart: statement.start }),
  })

const NAMESPACE_DECLARATION_KINDS: ReadonlyMap<string, string> = new Map([
  ['ClassDeclaration', 'class'],
  ['TSInterfaceDeclaration', 'interface'],
  ['TSEnumDeclaration', 'enum'],
  ['TSModuleDeclaration', 'namespace'],
  ['TSTypeAliasDeclaration', 'typeAlias'],
  ['TSDeclareFunction', 'function'],
  ['FunctionDeclaration', 'function'],
])

const firstNamespaceSegmentName = (id: OxcNode | undefined): string | undefined =>
  Option.match(Option.fromNullishOr(namespaceSegmentsOf(id)[0]), {
    onNone: () => undefined,
    onSome: (segment) => segment.name,
  })

const namespaceDeclarationNameOf = (node: OxcNode, kind: string): string => {
  const id = nodeField(node, 'id')
  return kind === 'namespace'
    ? Option.getOrElse(Option.fromNullishOr(firstNamespaceSegmentName(id)), () => identifierFieldTextOf(id))
    : identifierFieldTextOf(id)
}

type AddGroupedDeclaration = (kind: string, name: string, declaration: DeclarationLike) => void

const addGroupedDeclaration = (
  groups: Map<string, Array<DeclarationLike>>,
  key: string,
  declaration: DeclarationLike,
): void => {
  const list = groups.get(key) ?? []
  list.push(declaration)
  groups.set(key, list)
}

const addVariableDeclaration = (
  addGrouped: AddGroupedDeclaration,
  entry: NamespaceEntry,
  constant: boolean,
) => (declarator: OxcNode): void => {
  const name = identifierFieldTextOf(nodeField(declarator, 'id'))
  addGrouped('variable', name, {
    declared: { kind: 'variable', constant, node: declarator, name },
    statementStart: entry.statementStart,
  })
}

const addVariableDeclarations = (
  addGrouped: AddGroupedDeclaration,
  entry: NamespaceEntry,
  node: OxcNode,
): void => {
  if (node.type !== 'VariableDeclaration') return
  const constant = stringField(node, 'kind') === 'const'
  nodeArray(node, 'declarations').forEach(addVariableDeclaration(addGrouped, entry, constant))
}

const addNamespaceNodeEntry = (addGrouped: AddGroupedDeclaration, entry: NamespaceEntry): void => {
  const node = entry.node
  const kind = NAMESPACE_DECLARATION_KINDS.get(node.type)
  if (kind === undefined) {
    addVariableDeclarations(addGrouped, entry, node)
    return
  }
  const name = namespaceDeclarationNameOf(node, kind)
  addGrouped(kind, name, {
    declared: { kind, node, name },
    statementStart: entry.statementStart,
  })
}

const groupedNamespaceDeclarations = (entries: ReadonlyArray<NamespaceEntry>): Map<string, Array<DeclarationLike>> => {
  const grouped = new Map<string, Array<DeclarationLike>>()
  const addGrouped: AddGroupedDeclaration = (kind, name, declaration) =>
    addGroupedDeclaration(grouped, `${kind}\u0000${name}`, declaration)
  entries.forEach((entry) => addNamespaceNodeEntry(addGrouped, entry))
  return grouped
}

type GroupedItemsCommon = {
  readonly context: BuildContext
  readonly items: Array<BuiltNode>
  readonly overloadCounts: Map<string, number>
}

const groupedItemsCommonOf = (context: BuildContext): GroupedItemsCommon => ({
  context,
  items: [],
  overloadCounts: new Map(),
})

type GroupedItemsState = {
  readonly context: BuildContext
  readonly items: Array<BuiltNode>
  readonly overloadCounts: Map<string, number>
  readonly scope: FileScope
  readonly declarations: ReadonlyArray<DeclarationLike>
  readonly name: string
  readonly baseRef: string
  readonly parentTag: ReleaseTag | undefined
  readonly localRefs: Map<string, string>
  readonly parentRef: RefScope | undefined
}

const groupedItemsStateOf = (
  common: GroupedItemsCommon,
  scope: FileScope,
  declarations: ReadonlyArray<DeclarationLike>,
  name: string,
  baseRef: string,
  parentTag: ReleaseTag | undefined,
  localRefs: Map<string, string>,
  parentRef: RefScope | undefined,
): GroupedItemsState => ({
  context: common.context,
  items: common.items,
  overloadCounts: common.overloadCounts,
  scope,
  declarations,
  name,
  baseRef,
  parentTag,
  localRefs,
  parentRef,
})

const pushClassGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:class`)
  state.items.push(
    classOrInterfaceItem(state.context, state.scope, state.declarations, 'class', state.name, state.baseRef, state.parentTag, state.localRefs, state.parentRef),
  )
}

const pushInterfaceGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:interface`)
  state.items.push(
    classOrInterfaceItem(state.context, state.scope, state.declarations, 'interface', state.name, state.baseRef, state.parentTag, state.localRefs, state.parentRef),
  )
}

const pushEnumGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:enum`)
  state.items.push(enumItem(state.context, state.scope, state.declarations, state.name, state.baseRef, state.parentTag))
}

const pushNamespaceGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:namespace`)
  state.items.push(
    namespaceItem(state.context, state.scope, state.declarations, state.name, state.baseRef, state.parentTag, state.parentRef),
  )
}

const pushTypeAliasGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:type`)
  Option.match(Option.fromNullishOr(state.declarations[0]), {
    onNone: () => undefined,
    onSome: (first) => {
      state.items.push(typeAliasItem(state.context, state.scope, first, state.name, state.baseRef, state.parentTag))
      return undefined
    },
  })
}

const pushVariableGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:var`)
  Option.match(Option.fromNullishOr(state.declarations[0]), {
    onNone: () => undefined,
    onSome: (first) => {
      state.items.push(variableItem(state.context, state.scope, first, state.name, state.baseRef, state.parentTag))
      return undefined
    },
  })
}

const pushFunctionGroupedItem = (state: GroupedItemsState): void => {
  state.localRefs.set(state.name, `${state.baseRef}:function(1)`)
  state.declarations.forEach((declaration) => {
    const overloadIndex = nextOverloadCount(state.overloadCounts, state.name)
    state.items.push(
      functionItem(state.context, state.scope, declaration, state.name, state.baseRef, overloadIndex, state.parentTag),
    )
  })
}

const GROUPED_DECLARATION_HANDLERS: ReadonlyMap<string, (state: GroupedItemsState) => void> = new Map([
  ['class', pushClassGroupedItem],
  ['interface', pushInterfaceGroupedItem],
  ['enum', pushEnumGroupedItem],
  ['namespace', pushNamespaceGroupedItem],
  ['typeAlias', pushTypeAliasGroupedItem],
  ['variable', pushVariableGroupedItem],
  ['function', pushFunctionGroupedItem],
])

const applyGroupedDeclaration = (state: GroupedItemsState, kind: string): void => {
  const handler = GROUPED_DECLARATION_HANDLERS.get(kind)
  if (handler === undefined) return
  handler(state)
}

const groupedKeyPartsOf = (key: string): Option.Option<readonly [string, string]> => {
  const [kind, name] = key.split('\u0000')
  return Option.all([Option.fromNullishOr(kind), Option.fromNullishOr(name)])
}

type BaseRefOf = (name: string) => string

const buildGroupedDeclarationItems = (
  grouped: ReadonlyMap<string, ReadonlyArray<DeclarationLike>>,
  common: GroupedItemsCommon,
  scope: FileScope,
  baseRefOf: BaseRefOf,
  parentTag: ReleaseTag | undefined,
  localRefsOf: () => Map<string, string>,
  parentRef: RefScope | undefined,
): void => {
  grouped.forEach((declarations, key) => {
    Option.match(groupedKeyPartsOf(key), {
      onNone: () => undefined,
      onSome: ([kind, name]) => {
        const state = groupedItemsStateOf(
          common,
          scope,
          declarations,
          name,
          baseRefOf(name),
          parentTag,
          localRefsOf(),
          parentRef,
        )
        applyGroupedDeclaration(state, kind)
        return undefined
      },
    })
  })
}

const buildNamespaceMembers = (
  context: BuildContext,
  scope: FileScope,
  statements: ReadonlyArray<OxcNode>,
  containerBaseRef: string,
  parentTag: ReleaseTag,
  localRefs: Map<string, string>,
  parentRef: RefScope,
): ReadonlyArray<BuiltNode> => {
  const entries = statements.map(namespaceEntryOf)
  const grouped = groupedNamespaceDeclarations(entries)
  const common = groupedItemsCommonOf(context)
  const baseRefOf: BaseRefOf = (name) => `${containerBaseRef}.${name}`
  buildGroupedDeclarationItems(grouped, common, scope, baseRefOf, parentTag, () => localRefs, parentRef)
  return common.items
}

const pushOptionalNamespaceNode = (items: Array<BuiltNode>, item: BuiltNode | undefined): void => {
  Option.match(Option.fromNullishOr(item), {
    onNone: () => undefined,
    onSome: (present) => {
      items.push(present)
      return undefined
    },
  })
}

const appendModuleSymbolItems = (
  common: GroupedItemsCommon,
  scope: FileScope,
  containerBaseRef: string,
  targetFile: string,
  exportName: string,
  symbol: ResolvedSymbol,
): void => {
  if (symbol.kind === 'namespace') {
    pushOptionalNamespaceNode(
      common.items,
      moduleNamespaceItem(common.context, symbol.file, exportName, `${containerBaseRef}.${exportName}`, targetFile),
    )
    return
  }
  appendModuleLocalSymbolItems(common, scope, containerBaseRef, exportName, symbol)
}

const appendModuleLocalSymbolItems = (
  common: GroupedItemsCommon,
  scope: FileScope,
  containerBaseRef: string,
  exportName: string,
  symbol: ResolvedSymbol,
): void => {
  if (symbol.kind !== 'local') return
  const grouped = new Map<string, Array<DeclarationLike>>()
  symbol.declarations.forEach((declaration) =>
    addGroupedDeclaration(grouped, `${declaration.declared.kind}\u0000${exportName}`, declaration))
  const baseRefOf: BaseRefOf = (name) => `${containerBaseRef}.${name}`
  buildGroupedDeclarationItems(grouped, common, scope, baseRefOf, undefined, () => new Map(), undefined)
}

const moduleNamespaceChildren = (
  context: BuildContext,
  targetFile: string,
  containerBaseRef: string,
): ReadonlyArray<BuiltNode> => {
  const common = groupedItemsCommonOf(context)
  Option.match(HashMap.get(context.request.graph.files, targetFile), {
    onNone: () => undefined,
    onSome: (scope) => {
      exportedNames(context.request.graph, targetFile).forEach((exportName) => {
        Option.match(exportedSymbol(context.request.graph, targetFile, exportName), {
          onNone: () => undefined,
          onSome: (symbol) =>
            appendModuleSymbolItems(common, scope, containerBaseRef, targetFile, exportName, symbol),
        })
      })
      return undefined
    },
  })
  return common.items
}

const moduleNamespaceItem = (
  context: BuildContext,
  targetFile: string,
  namespaceName: string,
  containerBaseRef: string,
  sourceFile: string,
): BuiltNode | undefined => {
  const targetScope = HashMap.get(context.request.graph.files, targetFile)
  if (Option.isNone(targetScope)) return undefined
  const fields = jsonObject({
    kind: 'Namespace',
    canonicalReference: `${containerBaseRef}:namespace`,
    docComment: '',
    excerptTokens: [],
    fileUrlPath: relativeFileUrlPath(context.projectFolder, sourceFile),
    releaseTag: 'None',
    name: namespaceName,
    preserveMemberOrder: false,
  })
  return {
    sortKey: itemSortKey(namespaceName, 'Namespace'),
    fields,
    children: moduleNamespaceChildren(context, targetFile, containerBaseRef),
  }
}

const isNonDefaultNamedDefault = (exportName: string, symbolName: string): boolean =>
  exportName === 'default' && symbolName !== 'default'

const exportItemNameOf = (exportName: string, symbolName: string): string =>
  isNonDefaultNamedDefault(exportName, symbolName) ? symbolName : exportName

const appendEntrySymbolItems = (
  common: GroupedItemsCommon,
  declarationFile: string,
  exportName: string,
  symbol: ResolvedSymbol,
): void => {
  if (symbol.kind === 'namespace') {
    pushOptionalNamespaceNode(
      common.items,
      moduleNamespaceItem(
        common.context,
        symbol.file,
        exportName,
        `${common.context.request.packageName}!${exportName}`,
        declarationFile,
      ),
    )
    return
  }
  appendEntryLocalSymbolItems(common, exportName, symbol)
}

const appendEntryLocalSymbolItems = (
  common: GroupedItemsCommon,
  exportName: string,
  symbol: ResolvedSymbol,
): void => {
  if (symbol.kind !== 'local') return
  Option.match(HashMap.get(common.context.request.graph.files, symbol.file), {
    onNone: () => undefined,
    onSome: (scope) => {
      const itemName = exportItemNameOf(exportName, symbol.name)
      const grouped = new Map<string, Array<DeclarationLike>>()
      symbol.declarations.forEach((declaration) =>
        addGroupedDeclaration(grouped, `${declaration.declared.kind}\u0000${itemName}`, declaration))
      const baseRefOf: BaseRefOf = (name) => `${common.context.request.packageName}!${name}`
      buildGroupedDeclarationItems(grouped, common, scope, baseRefOf, undefined, () => new Map(), undefined)
      return undefined
    },
  })
}

const entryItems = (context: BuildContext, declarationFile: string): ReadonlyArray<BuiltNode> => {
  const common = groupedItemsCommonOf(context)
  exportedNames(context.request.graph, declarationFile).forEach((exportName) => {
    Option.match(exportedSymbol(context.request.graph, declarationFile, exportName), {
      onNone: () => undefined,
      onSome: (symbol) => appendEntrySymbolItems(common, declarationFile, exportName, symbol),
    })
  })
  return common.items
}

const firstStatementStartOf = (scope: FileScope): number =>
  Option.match(Option.fromNullishOr(scope.program.body[0]), {
    onNone: () => scope.text.length,
    onSome: (statement) => statement.start,
  })

const commentEndsBefore = (comment: FileScope['comments'][number], start: number): boolean =>
  comment.start >= 0 && comment.end <= start

const commentBeforeStart = (start: number) => (comment: FileScope['comments'][number]): boolean =>
  commentEndsBefore(comment, start) && isDocComment(comment)

const packageCommentOf = (scope: FileScope, start: number) =>
  scope.comments
    .filter(commentBeforeStart(start))
    .slice()
    .sort((left, right) => left.start - right.start)
    .find((comment) => /@packageDocumentation/i.test(comment.value))

const packageDocCommentFromScope = (scope: FileScope, request: DocModelSourceRequest): string => {
  const packageComment = packageCommentOf(scope, firstStatementStartOf(scope))
  return Option.match(Option.fromNullishOr(packageComment), {
    onNone: () => '',
    onSome: (present) => renderDocCommentOf(present.value, request.tsdocConfiguration),
  })
}

const packageDocCommentOf = (request: DocModelSourceRequest): string => {
  const entry = request.graph.entryPoints[0]
  if (entry === undefined) return ''
  return Option.match(HashMap.get(request.graph.files, entry.declarationFile), {
    onNone: () => '',
    onSome: (scope) => packageDocCommentFromScope(scope, request),
  })
}

export const docModelSourceOf = (request: DocModelSourceRequest): DocModelSource => {
  const entryPoints = request.graph.entryPoints.map((entry) => {
    const references = buildEntryReferences(request, entry.declarationFile)
    const context: BuildContext = {
      request,
      references,
      projectFolder: request.projectFolder,
      enumMemberOrder: request.enumMemberOrder,
    }
    const items = entryItems(context, entry.declarationFile)
    return {
      path: entry.exportPath,
      members: items
        .slice()
        .sort((left, right) => compareCollated(left.sortKey, right.sortKey))
        .map((item) => toJson(item)),
    }
  })
  return { packageDocComment: packageDocCommentOf(request), entryPoints }
}

