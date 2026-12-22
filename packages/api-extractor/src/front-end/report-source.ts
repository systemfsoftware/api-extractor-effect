// Derived from microsoft/rushstack: apps/api-extractor/src/generators/ApiReportGenerator.ts
// at commit fa0eae45d388bf7cbe139007edbbec420b1cab7f.
import { type TSDocConfiguration } from '@microsoft/tsdoc'
import { Array as Arr, HashMap, Match, Option, Order, Predicate, Schema } from 'effect'
import type { Comment, Statement } from 'oxc-parser'
import { jsonText, type Json } from '../canonical-json.schema.js'
import type { ReleaseTag } from '../model/doc-comment.schema.js'
import { sortKeyIgnoringUnderscore } from '../model/member-order.js'
import type { ReportVariant } from '../output/api-report.js'
import {
  type Declaration,
  type DeclarationGraph,
  type FileScope,
  exportedNames,
  exportedSymbol,
  type ResolvedSymbol,
  resolveFile,
  resolveName,
} from './declaration-graph.js'
import { isDocComment, reportCommentMetaOf, type ReportCommentMeta } from './doc-comment.js'
import { normalizedPatternNames } from './parameter-names.js'

export type SourceReportWarning = {
  readonly item: string
  readonly text: string
  readonly unassociated?: boolean
  readonly location?: string
}

export type ReportSourceBlock = {
  readonly name: string
  readonly text: string
}

export type ReportSourceImport = {
  readonly local: string
  readonly imported: string
  readonly module: string
  readonly kind: 'named' | 'default' | 'namespace'
  readonly typeOnly: boolean
}

export type ReportSourceEntry = {
  readonly path: string
  readonly blocks: ReadonlyMap<string, ReadonlyArray<ReportSourceBlock>>
  readonly imports: ReadonlyArray<ReportSourceImport>
}

export type ReportSourceRequest = {
  readonly graph: DeclarationGraph
  readonly variant: ReportVariant
  readonly warnings: ReadonlyArray<SourceReportWarning>
  readonly tagsToReport: Readonly<Record<string, boolean>>
  readonly tsdocConfiguration?: TSDocConfiguration
  readonly includeForgottenExports?: boolean
}

type OxcNode = {
  readonly type: string
  readonly start: number
  readonly end: number
} & Schema.JsonObject

const isJsonObjectValue = (value: Json | object | undefined): value is Schema.JsonObject =>
  Predicate.isObject(value) && !Array.isArray(value)

const isNodeType = (value: Schema.JsonObject): boolean => typeof value['type'] === 'string'
const isNodeStart = (value: Schema.JsonObject): boolean => typeof value['start'] === 'number'
const isNodeEnd = (value: Schema.JsonObject): boolean => typeof value['end'] === 'number'
const isNodeShape = (value: Schema.JsonObject): boolean =>
  [isNodeType, isNodeStart, isNodeEnd].every((check) => check(value))

const isOxcNode = (value: Json | object | undefined): value is OxcNode =>
  isJsonObjectValue(value) && isNodeShape(value)

const propOf = (node: OxcNode, key: string): Json | undefined => node[key]

const VARIANT_RANK: Readonly<Record<ReportVariant, number>> = { complete: -1, alpha: 1, beta: 2, public: 3 }

const TAG_RANK: Readonly<Record<ReleaseTag, number>> = { internal: 0, alpha: 1, beta: 2, public: 3, none: 3 }

const TAG_NAMES: Readonly<Record<ReleaseTag, string>> = {
  internal: '@internal',
  alpha: '@alpha',
  beta: '@beta',
  public: '@public',
  none: '',
}

const includedInVariant = (tag: ReleaseTag, variant: ReportVariant): boolean =>
  variant === 'complete' || TAG_RANK[tag] >= VARIANT_RANK[variant]

const scopeOf = (graph: DeclarationGraph, file: string): Option.Option<FileScope> => HashMap.get(graph.files, file)

const whitespaceOnlyText = (text: string, start: number, end: number): boolean => /^\s*$/.test(text.slice(start, end))

const indentOnlyText = (text: string, comment: Comment): boolean => {
  const lineStart = text.lastIndexOf('\n', comment.start - 1) + 1
  return /^[ \t]*$/.test(text.slice(lineStart, comment.start))
}

const commentFitsAttached = (scope: FileScope, comment: Comment, cursor: number): boolean =>
  [comment.end <= cursor, whitespaceOnlyText(scope.text, comment.end, cursor), indentOnlyText(scope.text, comment)].every(Boolean)

const attachedBefore = (scope: FileScope, comments: ReadonlyArray<Comment>, cursor: number): ReadonlyArray<Comment> =>
  Match.value(comments[comments.length - 1]).pipe(
    Match.when(undefined, () => []),
    Match.when((comment) => !commentFitsAttached(scope, comment, cursor), () => []),
    Match.orElse((comment) => [...attachedBefore(scope, comments.slice(0, -1), comment.start), comment]),
  )

const attachedDocComments = (scope: FileScope, position: number): ReadonlyArray<Comment> => {
  const ordered = scope.comments
    .filter((comment) => isDocComment(comment) && comment.end <= position)
    .slice()
    .sort((left, right) => left.start - right.start)
  return attachedBefore(scope, ordered, position)
}

type CommentMetaAt = { readonly text: string; readonly meta: ReportCommentMeta }

const commentMetaFor = (text: string, tsdocConfiguration?: TSDocConfiguration): CommentMetaAt => ({
  text,
  meta: reportCommentMetaOf(tsdocConfiguration)(text),
})

const commentMetaAt = (
  graph: DeclarationGraph,
  file: string,
  position: number,
  tsdocConfiguration?: TSDocConfiguration,
): CommentMetaAt | undefined =>
  Option.getOrUndefined(
    Option.flatMap(scopeOf(graph, file), (scope) => {
      const comments = attachedDocComments(scope, position)
      return Option.map(Option.fromNullishOr(comments[comments.length - 1]), (comment) => commentMetaFor(comment.value, tsdocConfiguration))
    }),
  )

const referenceRootOf = (reference: string): string =>
  reference
    .trim()
    .replace(/^[%({]+/, '')
    .replace(/:(?:class|interface|function|namespace|enum|type|variable|member|\d+)/g, '')
    .split(/[).:!#~(\s]+/)
    .map((segment) => segment.trim())
    .find((segment) => segment !== '') ?? ''

const declarationDocumented = (
  graph: DeclarationGraph,
  tsdocConfiguration: TSDocConfiguration | undefined,
  depth: number,
) => (file: string) => (declaration: Declaration): boolean => {
  const target = commentMetaAt(graph, file, declaration.statementStart, tsdocConfiguration)
  return documentedAt(graph, file, target, tsdocConfiguration, depth + 1)
}

const documentedViaSymbol = (
  graph: DeclarationGraph,
  tsdocConfiguration: TSDocConfiguration | undefined,
  depth: number,
) => (symbol: ResolvedSymbol): boolean =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'local' }, (local) => local.declarations.some(declarationDocumented(graph, tsdocConfiguration, depth)(local.file))),
    Match.orElse(() => false),
  )

const documentedFromReference = (
  graph: DeclarationGraph,
  file: string,
  reference: string,
  tsdocConfiguration: TSDocConfiguration | undefined,
  depth: number,
): boolean => {
  const root = referenceRootOf(reference)
  return root === ''
    ? false
    : Option.match(resolveName(graph, file, root), {
        onNone: () => false,
        onSome: documentedViaSymbol(graph, tsdocConfiguration, depth),
      })
}

const documentedAt = (
  graph: DeclarationGraph,
  file: string,
  comment: CommentMetaAt | undefined,
  tsdocConfiguration: TSDocConfiguration | undefined,
  depth: number,
): boolean =>
  Match.value(comment).pipe(
    Match.when(undefined, () => false),
    Match.when((present) => present.meta.documentedBySummary, () => true),
    Match.when((present) => present.meta.inheritDocReference === undefined || depth >= 8, () => false),
    Match.orElse((present) => documentedFromReference(graph, file, present.meta.inheritDocReference ?? '', tsdocConfiguration, depth)),
  )

const parentReleaseTag = (parent: ReleaseTag | undefined): ReleaseTag => parent ?? 'public'

const effectiveReleaseTag = (declared: ReleaseTag, parent: ReleaseTag | undefined): ReleaseTag =>
  declared === 'none' ? parentReleaseTag(parent) : declared

const sameReleaseTag = (parent: ReleaseTag | undefined, effective: ReleaseTag): boolean =>
  parent !== undefined && parent === effective

const effectiveTagOf = (declared: ReleaseTag, parent: ReleaseTag | undefined): { readonly effective: ReleaseTag; readonly sameAsParent: boolean } => {
  const effective = effectiveReleaseTag(declared, parent)
  return { effective, sameAsParent: sameReleaseTag(parent, effective) }
}

const hasTag = (text: string | undefined, tag: string): boolean =>
  text !== undefined && new RegExp(`${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(text)

const STANDARD_TAGS = new Set(['@sealed', '@virtual', '@override', '@eventProperty', '@deprecated'])

const STANDARD_MODIFIER_TAGS: ReadonlyArray<readonly [string, 'sealed' | 'virtual' | 'override' | 'eventProperty' | 'deprecated']> = [
  ['@sealed', 'sealed'],
  ['@virtual', 'virtual'],
  ['@override', 'override'],
  ['@eventProperty', 'eventProperty'],
  ['@deprecated', 'deprecated'],
]

const releaseTagPartsOf = (effective: ReleaseTag, sameAsParent: boolean): ReadonlyArray<string> =>
  sameAsParent ? [] : [TAG_NAMES[effective]].filter((name) => name !== '')

const modifierReported = (
  tagsToReport: Readonly<Record<string, boolean>>,
  meta: ReportCommentMeta | undefined,
  tag: string,
  field: keyof ReportCommentMeta,
): boolean => [tagsToReport[tag] === true, meta?.[field] === true].every(Boolean)

const standardModifierPartsOf = (
  comment: CommentMetaAt | undefined,
  tagsToReport: Readonly<Record<string, boolean>>,
): ReadonlyArray<string> => {
  const meta = comment?.meta
  return STANDARD_MODIFIER_TAGS.filter(([tag, field]) => modifierReported(tagsToReport, meta, tag, field)).map(([tag]) => tag)
}

const customModifierPartsOf = (comment: CommentMetaAt | undefined, tagsToReport: Readonly<Record<string, boolean>>): ReadonlyArray<string> =>
  Object.entries(tagsToReport)
    .filter(([tag, report]) => [report === true, !STANDARD_TAGS.has(tag), hasTag(comment?.text, tag)].every(Boolean))
    .map(([tag]) => tag)

const tagPartsOf = (
  comment: CommentMetaAt | undefined,
  effective: ReleaseTag,
  sameAsParent: boolean,
  tagsToReport: Readonly<Record<string, boolean>>,
): ReadonlyArray<string> => [
  ...releaseTagPartsOf(effective, sameAsParent),
  ...standardModifierPartsOf(comment, tagsToReport),
  ...customModifierPartsOf(comment, tagsToReport),
]

type SynopsisInput = {
  readonly path: string
  readonly warnings: ReadonlyArray<SourceReportWarning>
  readonly tagParts: ReadonlyArray<string>
  readonly documented: boolean
  readonly ancillary: boolean
}

const synopsisWarningsOf = (input: SynopsisInput): ReadonlyArray<string> =>
  input.warnings
    .filter((warning) => warning.unassociated !== true && warning.item === input.path)
    .map((warning) => `// Warning: ${warning.text}`)

const synopsisLinesText = (lines: ReadonlyArray<string>): string => (lines.length === 0 ? '' : `${lines.join('\n')}\n`)

const synopsisFooterOf = (parts: ReadonlyArray<string>): ReadonlyArray<string> =>
  parts.length === 0 ? [] : [`// ${parts.join(' ')}`]

const hasEntries = (lines: ReadonlyArray<string>): boolean => lines.length > 0

const bothHaveEntries = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean =>
  hasEntries(left) && hasEntries(right)

const synopsisSeparatorOf = (warnings: ReadonlyArray<string>, footer: ReadonlyArray<string>): ReadonlyArray<string> =>
  bothHaveEntries(warnings, footer) ? ['//'] : []

const synopsisDocumentedPartsOf = (input: SynopsisInput): ReadonlyArray<string> => [
  ...input.tagParts,
  ...(input.documented ? [] : ['(undocumented)']),
]

const synopsisOf = (input: SynopsisInput): string => {
  const warnings = synopsisWarningsOf(input)
  if (input.ancillary) return synopsisLinesText(warnings)
  const footer = synopsisFooterOf(synopsisDocumentedPartsOf(input))
  return synopsisLinesText([...warnings, ...synopsisSeparatorOf(warnings, footer), ...footer])
}

const API_KIND_OF: Readonly<Record<string, string>> = {
  ClassDeclaration: 'class',
  TSInterfaceDeclaration: 'interface',
  TSEnumDeclaration: 'enum',
  TSModuleDeclaration: 'namespace',
  TSTypeAliasDeclaration: 'typeAlias',
  TSDeclareFunction: 'function',
  FunctionDeclaration: 'function',
  VariableDeclaration: 'variable',
  MethodDefinition: 'method',
  PropertyDefinition: 'property',
  AccessorProperty: 'accessor',
  TSAbstractMethodDefinition: 'method',
  TSAbstractPropertyDefinition: 'property',
  TSAbstractAccessorProperty: 'accessor',
  TSIndexSignature: 'index',
  TSPropertySignature: 'property',
  TSMethodSignature: 'method',
  TSCallSignatureDeclaration: 'call',
  TSConstructSignatureDeclaration: 'construct',
  TSEnumMember: 'enumMember',
}

const SORTABLE_BODY_TYPES = new Set(['ClassBody', 'TSInterfaceBody', 'TSEnumBody', 'TSModuleBlock'])

const KEYWORDS = new Set([
  'export',
  'default',
  'declare',
  'abstract',
  'accessor',
  'async',
  'class',
  'interface',
  'enum',
  'namespace',
  'module',
  'type',
  'function',
  'const',
  'let',
  'var',
  'public',
  'protected',
  'private',
  'readonly',
  'static',
  'override',
  'get',
  'set',
])

const EXPORT_TARGET_KEYWORDS = ['abstract', 'async', 'const', 'let', 'var', 'class', 'interface', 'enum', 'namespace', 'module', 'type', 'function']

const isNullish = (value: Json | undefined): boolean => value === null || value === undefined

const isEmptyExportNode = (node: OxcNode): boolean =>
  [node.type === 'ExportNamedDeclaration', isNullish(propOf(node, 'declaration'))].every(Boolean)

const isEmptyExportDeclaration = (node: OxcNode | undefined): boolean => (node === undefined ? false : isEmptyExportNode(node))

const isModuleBlockSpan = (span: SpanNode): boolean => span.node?.type === 'TSModuleBlock'

const ancestorStep = (span: SpanNode): boolean => {
  if (isModuleBlockSpan(span)) return true
  return ancestorIsModuleBlock(span.parent)
}

const ancestorIsModuleBlock = (span: SpanNode | undefined): boolean =>
  span === undefined ? false : ancestorStep(span)

const parentNodeOfSpan = (span: SpanNode): OxcNode | undefined => span.parent?.node

const grandparentOfSpan = (span: SpanNode): SpanNode | undefined => span.parent?.parent

const isPreservedNamespaceExport = (span: SpanNode): boolean =>
  isEmptyExportDeclaration(parentNodeOfSpan(span)) && ancestorIsModuleBlock(grandparentOfSpan(span))

type IndentedWriter = {
  readonly output: Array<string>
  readonly indentStack: Array<string>
  indentText: string
  atStartOfLine: boolean
  previousLineIsBlank: boolean
  currentLineIsBlank: boolean
  latestChunk: string | undefined
  previousChunk: string | undefined
}

const newWriter = (): IndentedWriter => ({
  output: [],
  indentStack: [],
  indentText: '',
  atStartOfLine: true,
  previousLineIsBlank: true,
  currentLineIsBlank: true,
  latestChunk: undefined,
  previousChunk: undefined,
})

const writerWriteRaw = (writer: IndentedWriter, text: string): void => {
  writer.previousChunk = writer.latestChunk
  writer.latestChunk = text
  writer.output.push(text)
}

const writerIncreaseIndent = (writer: IndentedWriter, prefix = '    '): void => {
  writer.indentStack.push(prefix)
  writer.indentText = writer.indentStack.join('')
}

const writerDecreaseIndent = (writer: IndentedWriter): void => {
  writer.indentStack.pop()
  writer.indentText = writer.indentStack.join('')
}

const linePartOf = (writer: IndentedWriter, message: string): string =>
  writer.atStartOfLine ? message.replace(/^ +/, '') : message

const needsIndent = (writer: IndentedWriter): boolean => writer.atStartOfLine && writer.indentText.length > 0

const writeIndentIfNeeded = (writer: IndentedWriter): void => {
  if (needsIndent(writer)) writerWriteRaw(writer, writer.indentText)
}

const contentPresent = (text: string): boolean => /\S/.test(text)

const blankLineNeedsClearing = (writer: IndentedWriter, text: string): boolean => writer.currentLineIsBlank && contentPresent(text)

const clearBlankLine = (writer: IndentedWriter): void => {
  writer.currentLineIsBlank = false
}

const writeLineContent = (writer: IndentedWriter, trimmed: string): void => {
  writeIndentIfNeeded(writer)
  writerWriteRaw(writer, trimmed)
  if (blankLineNeedsClearing(writer, trimmed)) clearBlankLine(writer)
  writer.atStartOfLine = false
}

const writerWriteLinePart = (writer: IndentedWriter, message: string): void => {
  const trimmed = linePartOf(writer, message)
  if (trimmed.length === 0) return
  writeLineContent(writer, trimmed)
}

const writerWriteNewLine = (writer: IndentedWriter): void => {
  writer.previousLineIsBlank = writer.currentLineIsBlank
  writerWriteRaw(writer, '\n')
  writer.currentLineIsBlank = true
  writer.atStartOfLine = true
}

const hasLineBreak = (message: string): boolean => /[\r\n]/.test(message)

const writeNewLineAt = (writer: IndentedWriter, index: number): void => {
  if (index > 0) writerWriteNewLine(writer)
}

const writeCleanedPart = (writer: IndentedWriter, part: string): void => {
  const cleaned = part.replace(/\r/g, '')
  if (cleaned.length > 0) writerWriteLinePart(writer, cleaned)
}

const writeSplitPart = (writer: IndentedWriter, part: string, index: number): void => {
  writeNewLineAt(writer, index)
  writeCleanedPart(writer, part)
}

const writerWriteNonEmpty = (writer: IndentedWriter, message: string): void =>
  hasLineBreak(message)
    ? message.split('\n').forEach((part, index) => writeSplitPart(writer, part, index))
    : writerWriteLinePart(writer, message)

const writerWrite = (writer: IndentedWriter, message: string): void => {
  if (message.length === 0) return
  writerWriteNonEmpty(writer, message)
}

type SpanNode = {
  readonly kind: string
  readonly node?: OxcNode
  start: number
  end: number
  readonly children: Array<SpanNode>
  parent?: SpanNode
  previousSibling?: SpanNode
  nextSibling?: SpanNode
  separatorStart: number
  separatorEnd: number
  prefixMod?: string
  suffixMod?: string
  omitChildren: boolean
  omitSeparatorAfter: boolean
  sortChildren: boolean
  sortKey?: string
  readonly attachedDocs: ReadonlyArray<Comment>
  docPosition: number
  readonly suppressSynopsis?: boolean
  apiInfo?: ApiInfo
  initialSkip?: boolean
  inlineExport?: boolean
  forceExport?: boolean
  suppressExport?: boolean
  preapproved?: boolean
  preserveExports?: boolean
  variableSynopsis?: string
}

type ApiInfo = {
  readonly name: string
  readonly path: string
  readonly effective: ReleaseTag
  readonly sameAsParent: boolean
  readonly documented: boolean
  readonly ancillary: boolean
  readonly included: boolean
  readonly privateMember: boolean
  readonly synopsis: string
  readonly preapproved: boolean
}

type SpanOptions = {
  readonly node?: OxcNode
  readonly attachedDocs?: ReadonlyArray<Comment>
  readonly docPosition?: number
  readonly suppressSynopsis?: boolean
}

const nodeOptionOf = (node: OxcNode | undefined): { readonly node?: OxcNode } =>
  node === undefined ? {} : { node }

const docsOf = (options: SpanOptions): ReadonlyArray<Comment> => options.attachedDocs ?? []

const docPositionOf = (options: SpanOptions, start: number): number => options.docPosition ?? start

const createSpan = (
  kind: string,
  start: number,
  end: number,
  children: Array<SpanNode>,
  options: SpanOptions,
): SpanNode => ({
  kind,
  ...nodeOptionOf(options.node),
  start,
  end,
  children,
  separatorStart: 0,
  separatorEnd: 0,
  omitChildren: false,
  omitSeparatorAfter: false,
  sortChildren: false,
   attachedDocs: docsOf(options),
   docPosition: docPositionOf(options, start),
   suppressSynopsis: options.suppressSynopsis === true,
})

const compareSpanOrder = (left: SpanNode, right: SpanNode): number => left.start - right.start || right.end - left.end

const smallestStart = (first: SpanNode | undefined, fallback: number): number => (first === undefined ? fallback : Math.min(first.start, fallback))

const largestEnd = (last: SpanNode | undefined, fallback: number): number => (last === undefined ? fallback : Math.max(last.end, fallback))

const updateSpanBounds = (span: SpanNode, children: Array<SpanNode>): void => {
  span.start = smallestStart(children[0], span.start)
  span.end = largestEnd(children[children.length - 1], span.end)
}

const childEndsAtSpanEnd = (child: SpanNode | undefined, span: SpanNode): child is SpanNode =>
  child !== undefined && child.end === span.end

const deepestLastChild = (span: SpanNode): SpanNode => {
  const last = span.children[span.children.length - 1]
  return childEndsAtSpanEnd(last, span) ? deepestLastChild(last) : span
}

const separatorNeedsPromotion = (span: SpanNode, deepest: SpanNode): boolean =>
  [deepest !== span, span.separatorStart === 0, span.separatorEnd === 0].every(Boolean)

const promoteDeepestSeparator = (span: SpanNode): void => {
  const deepest = deepestLastChild(span)
  if (!separatorNeedsPromotion(span, deepest)) return
  span.separatorStart = deepest.separatorStart
  span.separatorEnd = deepest.separatorEnd
}

const attachSeparatorTo = (previous: SpanNode, child: SpanNode): void => {
  const recipient = deepestLastChild(previous)
  recipient.separatorStart = previous.end
  recipient.separatorEnd = child.start
}

const attachSeparatorIfNeeded = (previous: SpanNode | undefined, child: SpanNode): void =>
  Match.value(previous).pipe(
    Match.when(undefined, () => undefined),
    Match.when((present) => present.end < child.start, (present) => attachSeparatorTo(present, child)),
    Match.orElse(() => undefined),
  )

const linkChild = (span: SpanNode, child: SpanNode, previous: SpanNode | undefined): void => {
  child.parent = span
  if (previous !== undefined) {
    child.previousSibling = previous
    previous.nextSibling = child
  }
  attachSeparatorIfNeeded(previous, child)
}

const linkChildren = (span: SpanNode, children: Array<SpanNode>): void => {
  let previous: SpanNode | undefined
  children.forEach((child) => {
    linkChild(span, child, previous)
    previous = child
  })
}

const newSpan = (
  kind: string,
  start: number,
  end: number,
  children: Array<SpanNode>,
  options: SpanOptions,
): SpanNode => {
  const span = createSpan(kind, start, end, children, options)
  if (children.length === 0) return span
  children.sort(compareSpanOrder)
  updateSpanBounds(span, children)
  linkChildren(span, children)
  return span
}

type JsonArray = ReadonlyArray<Json>

const isJsonArray = (value: Json | undefined): value is JsonArray => Array.isArray(value)

const isSkippedKey = (key: string): boolean => key === 'parent' || key === 'span'

const visitChildValues = (value: Schema.JsonObject, visit: (entry: Json) => void): void =>
  Object.entries(value).forEach(([key, entry]) => {
    if (isSkippedKey(key)) return
    visit(entry)
  })

const isDescendantNode = (parent: OxcNode, child: OxcNode): boolean =>
  [child !== parent, child.start >= parent.start, child.end <= parent.end].every(Boolean)

const visitOwnChildrenWhenNode = (node: OxcNode, value: OxcNode, visit: (entry: Json | undefined) => void): void => {
  if (value === node) visitChildValues(value, visit)
}

const collectOxcChild = (node: OxcNode, found: Array<OxcNode>, value: OxcNode, visit: (entry: Json | undefined) => void): void => {
  if (isDescendantNode(node, value)) found.push(value)
  else visitOwnChildrenWhenNode(node, value, visit)
}

const directVisit = (node: OxcNode, found: Array<OxcNode>) => (value: Json | undefined): void =>
  Match.value(value).pipe(
    Match.when(isJsonArray, (entries) => entries.forEach(directVisit(node, found))),
    Match.when((candidate): candidate is OxcNode => isOxcNode(candidate), (oxc) => collectOxcChild(node, found, oxc, directVisit(node, found))),
    Match.when(isJsonObjectValue, (record) => visitChildValues(record, directVisit(node, found))),
    Match.orElse(() => undefined),
  )

const compareNodeOrder = (left: OxcNode, right: OxcNode): number => left.start - right.start || right.end - left.end

const directChildren = (node: OxcNode): ReadonlyArray<OxcNode> => {
  const found: Array<OxcNode> = []
  visitChildValues(node, directVisit(node, found))
  const unique = new Map<string, OxcNode>()
  found.forEach((child) => unique.set(`${child.type}:${child.start}:${child.end}`, child))
  return [...unique.values()].sort(compareNodeOrder)
}

type ChildSpec = {
  readonly node: OxcNode
  readonly rangeStart: number
  readonly docPosition: number
  readonly suppressSynopsis?: boolean
}

const namespaceSegmentsOf = (id: Json | object | undefined): ReadonlyArray<OxcNode> =>
  Match.value(id).pipe(
    Match.when((value: Json | object | undefined): value is OxcNode => isOxcNode(value) && value.type === 'Identifier', (identifier) => [identifier]),
    Match.when((value: Json | object | undefined): value is OxcNode => isOxcNode(value) && value.type === 'TSQualifiedName', (qualified) => [
      ...namespaceSegmentsOf(propOf(qualified, 'left')),
      ...namespaceSegmentsOf(propOf(qualified, 'right')),
    ]),
    Match.orElse(() => []),
  )

const emptySegmentNode = (): OxcNode => ({ type: 'Identifier', name: '', start: 0, end: 0 })

const moduleBodyOf = (segments: ReadonlyArray<OxcNode>, index: number, body: Json | undefined): Json | undefined =>
  index === segments.length - 1 ? body : dottedModuleNode(segments, index + 1, body)

const moduleEndOf = (segment: OxcNode, body: Json | undefined): number =>
  isOxcNode(body) ? body.end : segment.end

const dottedModuleWithSegment = (segments: ReadonlyArray<OxcNode>, index: number, body: Json | undefined, segment: OxcNode): OxcNode => ({
  type: 'TSModuleDeclaration',
  id: segment,
  body: moduleBodyOf(segments, index, body) ?? null,
  kind: 'namespace',
  declare: false,
  global: false,
  start: segment.start,
  end: moduleEndOf(segment, body),
})

const dottedModuleNode = (segments: ReadonlyArray<OxcNode>, index: number, body: Json | undefined): OxcNode => {
  const segment = segments[index]
  return segment === undefined ? emptySegmentNode() : dottedModuleWithSegment(segments, index, body, segment)
}

const isModuleExportWrapper = (parent: OxcNode, child: OxcNode): boolean =>
  [parent.type === 'TSModuleBlock', child.type === 'ExportNamedDeclaration'].every(Boolean)

const wrappedDeclarationOf = (parent: OxcNode, child: OxcNode): Option.Option<OxcNode> => {
  const declaration = isModuleExportWrapper(parent, child) ? propOf(child, 'declaration') : undefined
  return Match.value(declaration).pipe(
    Match.when((value: Json | undefined): value is OxcNode => isOxcNode(value), (wrapped) => Option.some(wrapped)),
    Match.orElse(() => Option.none()),
  )
}

const childSpecOf = (parent: OxcNode) => (child: OxcNode): ChildSpec =>
  Option.match(wrappedDeclarationOf(parent, child), {
    onNone: () => ({ node: child, rangeStart: child.start, docPosition: child.start }),
    onSome: (declaration) => ({ node: declaration, rangeStart: child.start, docPosition: child.start }),
  })

const dottedNamespaceChildSpecs = (node: OxcNode): ReadonlyArray<ChildSpec> => {
  const segments = namespaceSegmentsOf(propOf(node, 'id'))
  const first = segments[0]
  return Match.value(first).pipe(
    Match.when(undefined, () => []),
    Match.when(() => segments.length <= 1, () => []),
    Match.orElse((segment) => {
      const nested = dottedModuleNode(segments, 1, propOf(node, 'body'))
      return [
        { node: segment, rangeStart: segment.start, docPosition: segment.start },
        { node: nested, rangeStart: nested.start, docPosition: nested.start },
      ]
    }),
  )
}

const dottedChildSpecsOf = (node: OxcNode): ReadonlyArray<ChildSpec> =>
  node.type === 'TSModuleDeclaration' ? dottedNamespaceChildSpecs(node) : []

const childSpecsOf = (node: OxcNode): ReadonlyArray<ChildSpec> => {
  const dotted = dottedChildSpecsOf(node)
  return dotted.length > 0 ? dotted : directChildren(node).map(childSpecOf(node))
}

type TokenMatch = { readonly start: number; readonly end: number; readonly text: string }

type ScanState = { readonly index: number; readonly token?: TokenMatch }

const charAt = (text: string, index: number): string => text[index] ?? ''
const isWhitespaceChar = (char: string): boolean => /\s/.test(char)
const isQuoteChar = (char: string): boolean => ["'", '"', '`'].includes(char)
const isBraceChar = (char: string): boolean => char === '{' || char === '}'
const isIdentifierStart = (char: string): boolean => /[A-Za-z_$]/.test(char)
const isWordChar = (char: string): boolean => /[\w$]/.test(char)

const lineCommentEnd = (text: string, index: number, end: number): number => {
  const newline = text.indexOf('\n', index)
  return newline === -1 ? end : Math.min(newline, end)
}

const blockCommentEnd = (text: string, index: number, end: number): number => {
  const close = text.indexOf('*/', index + 2)
  return close === -1 ? end : Math.min(close + 2, end)
}

const insideString = (text: string, end: number, quote: string) => (cursor: number): boolean =>
  cursor < end && text[cursor] !== quote

const advanceStringChar = (text: string, cursor: number): number =>
  text[cursor] === '\\' ? cursor + 2 : cursor + 1

const afterQuoteCursor = (cursor: number, end: number): number => (cursor < end ? cursor + 1 : end)

const quoteEnd = (text: string, end: number, index: number, quote: string): number => {
  let cursor = index + 1
  while (insideString(text, end, quote)(cursor)) cursor = advanceStringChar(text, cursor)
  return afterQuoteCursor(cursor, end)
}

const commentStateOf = (text: string, end: number, index: number): ScanState =>
  Match.value(text.slice(index, index + 2)).pipe(
    Match.when('//', () => ({ index: lineCommentEnd(text, index, end) })),
    Match.when('/*', () => ({ index: blockCommentEnd(text, index, end) })),
    Match.orElse(() => ({ index: index + 1 })),
  )

const wordCursor = (text: string, end: number) => (cursor: number): boolean =>
  cursor < end && isWordChar(charAt(text, cursor))

const wordTokenOf = (start: number, end: number, text: string): TokenMatch | undefined =>
  KEYWORDS.has(text) ? { start, end, text } : undefined

const wordScanState = (cursor: number, token: TokenMatch | undefined): ScanState =>
  token === undefined ? { index: cursor } : { index: cursor, token }

const wordStateOf = (text: string, end: number, index: number): ScanState => {
  let cursor = index + 1
  while (wordCursor(text, end)(cursor)) cursor += 1
  return wordScanState(cursor, wordTokenOf(index, cursor, text.slice(index, cursor)))
}

const nextTokenState = (text: string, end: number, index: number): ScanState => {
  const char = charAt(text, index)
  return Match.value(char).pipe(
    Match.when(isWhitespaceChar, () => ({ index: index + 1 })),
    Match.when((candidate) => candidate === '/', () => commentStateOf(text, end, index)),
    Match.when(isQuoteChar, () => ({ index: quoteEnd(text, end, index, char) })),
    Match.when(isBraceChar, () => ({ index: index + 1, token: { start: index, end: index + 1, text: char } })),
    Match.when(isIdentifierStart, () => wordStateOf(text, end, index)),
    Match.orElse(() => ({ index: index + 1 })),
  )
}

const appendToken = (tokens: Array<TokenMatch>, token: TokenMatch | undefined): void => {
  if (token !== undefined) tokens.push(token)
}

const tokensInRange = (text: string, start: number, end: number): ReadonlyArray<TokenMatch> => {
  const tokens: Array<TokenMatch> = []
  let index = start
  while (index < end) {
    const state = nextTokenState(text, end, index)
    appendToken(tokens, state.token)
    index = state.index
  }
  return tokens
}

type Interval = readonly [number, number]

const intervalOf = (start: number, end: number): Interval => [start, end]

const tokenWithinInterval = (token: TokenMatch, interval: Interval): boolean =>
  token.start >= interval[0] && token.end <= interval[1]

const tokenOutsideIntervals = (token: TokenMatch, intervals: ReadonlyArray<Interval>): boolean =>
  !intervals.some((interval) => tokenWithinInterval(token, interval))

const tokenSpansOf = (scope: FileScope, rangeStart: number, end: number, intervals: ReadonlyArray<Interval>): ReadonlyArray<SpanNode> =>
  tokensInRange(scope.text, rangeStart, end)
    .filter((token) => tokenOutsideIntervals(token, intervals))
    .map((token) => newSpan(token.text, token.start, token.end, [], {}))

const firstStartOf = (comments: ReadonlyArray<Comment>): number | undefined => comments[0]?.start

const earlierStart = (candidate: number | undefined, fallback: number): number =>
  candidate === undefined ? fallback : Math.min(candidate, fallback)

const docsSpansOf = (docs: ReadonlyArray<Comment>): ReadonlyArray<SpanNode> =>
  docs.map((comment) => newSpan('JSDocComment', comment.start, comment.end, [], {}))

const buildSpanChildren = (scope: FileScope, node: OxcNode, rangeStart: number): ReadonlyArray<SpanNode> => {
  const childSpans = childSpecsOf(node).map((spec) => buildSpan(scope, spec.node, spec))
  const intervals = childSpans.map((child) => intervalOf(child.start, child.end))
  return [...childSpans, ...tokenSpansOf(scope, rangeStart, node.end, intervals)]
}

const docsForNode = (scope: FileScope, node: OxcNode, docPosition: number): ReadonlyArray<Comment> =>
  API_KIND_OF[node.type] === undefined ? [] : attachedDocComments(scope, docPosition)

const preservesExports = (node: OxcNode): boolean =>
  node.type === 'ExportNamedDeclaration' && propOf(node, 'declaration') === null

const buildSpan = (
  scope: FileScope,
  node: OxcNode,
  options: { readonly rangeStart: number; readonly docPosition: number; readonly suppressSynopsis?: boolean },
): SpanNode => {
  const docs = docsForNode(scope, node, options.docPosition)
  const rangeStart = earlierStart(firstStartOf(docs), options.rangeStart)
  const childAndTokenSpans = buildSpanChildren(scope, node, rangeStart)
  const children = [...docsSpansOf(docs), ...childAndTokenSpans]
  const span = newSpan(node.type, rangeStart, node.end, children, {
    node,
    attachedDocs: docs,
    docPosition: options.docPosition,
    suppressSynopsis: options.suppressSynopsis === true,
  })
  if (preservesExports(node)) span.preserveExports = true
  return span
}

const UNQUOTED_MEMBER_NAME = /^[A-Za-z_$\u0080-\uffff][A-Za-z0-9_$\u0080-\uffff]*$/

const safeUnquotedMemberName = (name: string): boolean => UNQUOTED_MEMBER_NAME.test(name)

const stringPropertyOf = (node: OxcNode, key: string): string | undefined => {
  const value = propOf(node, key)
  return typeof value === 'string' ? value : undefined
}

const quotedMemberNameOf = (name: string): string => (safeUnquotedMemberName(name) ? name : jsonText(name))

const numericLiteralNameOf = (literal: Json | undefined): string | undefined =>
  typeof literal === 'number' ? String(literal) : undefined

const stringLiteralNameOf = (literal: Json | undefined): string =>
  typeof literal === 'string' ? quotedMemberNameOf(literal) : ''

const literalKeyNameOf = (key: OxcNode): string => {
  const literal = propOf(key, 'value')
  const numeric = numericLiteralNameOf(literal)
  return numeric === undefined ? stringLiteralNameOf(literal) : numeric
}

const keyNodeNameOf = (key: OxcNode): string =>
  Match.value(key.type).pipe(
    Match.whenOr('Identifier', 'PrivateIdentifier', () => stringPropertyOf(key, 'name') ?? ''),
    Match.whenOr('Literal', 'StringLiteral', 'NumericLiteral', () => literalKeyNameOf(key)),
    Match.orElse(() => ''),
  )

const keyNameOf = (key: Json | object | undefined): string => (isOxcNode(key) ? keyNodeNameOf(key) : '')

const isLiteralKeyType = (type: string): boolean => ['Literal', 'StringLiteral', 'NumericLiteral', 'Identifier'].includes(type)

const computedKeyIsRaw = (node: OxcNode, key: OxcNode): boolean =>
  [propOf(node, 'computed') === true, !isLiteralKeyType(key.type)].every(Boolean)

const memberNodeNameOf = (scope: FileScope, node: OxcNode, key: OxcNode): string =>
  computedKeyIsRaw(node, key) ? `[${scope.text.slice(key.start, key.end)}]` : keyNameOf(key)

const memberNameOf = (scope: FileScope, node: OxcNode): string => {
  const key = propOf(node, 'key')
  return isOxcNode(key) ? memberNodeNameOf(scope, node, key) : ''
}

const identifierNodeNameOf = (value: OxcNode): string => {
  const name = stringPropertyOf(value, 'name')
  return name === undefined ? keyNameOf(value) : name
}

const identifierNameOf = (value: Json | object | undefined): string =>
  isOxcNode(value) ? identifierNodeNameOf(value) : ''

const bindingNameOf = (id: OxcNode): string => {
  const idName = stringPropertyOf(id, 'name')
  return idName ?? ''
}

const BINDING_PATTERN_TYPES = new Set(['Identifier', 'ObjectPattern', 'ArrayPattern'])

const isBindingPattern = (value: Json | undefined): value is OxcNode =>
  isOxcNode(value) && BINDING_PATTERN_TYPES.has(value.type)

const bindingPatternNameOf = (value: Json | undefined): string => (isBindingPattern(value) ? bindingNameOf(value) : '')

const declarationsOf = (node: OxcNode): JsonArray => {
  const declarations = propOf(node, 'declarations')
  return isJsonArray(declarations) ? declarations : []
}

const firstDeclaratorNameOf = (node: OxcNode): string => {
  const declarations = declarationsOf(node)
  const first = declarations[0]
  return isOxcNode(first) ? bindingPatternNameOf(propOf(first, 'id')) : ''
}

const DECLARED_ID_NAME_TYPES = new Set([
  'ClassDeclaration',
  'TSInterfaceDeclaration',
  'TSEnumDeclaration',
  'TSTypeAliasDeclaration',
  'TSDeclareFunction',
  'FunctionDeclaration',
])

const MEMBER_NAME_TYPES = new Set([
  'PropertyDefinition',
  'AccessorProperty',
  'TSAbstractMethodDefinition',
  'TSAbstractPropertyDefinition',
  'TSAbstractAccessorProperty',
  'TSMethodSignature',
  'TSPropertySignature',
])

const namespaceNodeNameOf = (node: OxcNode): string => {
  const first = namespaceSegmentsOf(propOf(node, 'id'))[0]
  return first === undefined ? '' : identifierNameOf(first)
}

const methodNodeNameOf = (scope: FileScope, node: OxcNode): string =>
  propOf(node, 'kind') === 'constructor' ? '__constructor' : memberNameOf(scope, node)

const apiNameOf = (scope: FileScope, node: OxcNode): string =>
  Match.value(node.type).pipe(
    Match.when((type) => DECLARED_ID_NAME_TYPES.has(type), () => identifierNameOf(propOf(node, 'id'))),
    Match.when('TSModuleDeclaration', () => namespaceNodeNameOf(node)),
    Match.when('VariableDeclaration', () => firstDeclaratorNameOf(node)),
    Match.when('MethodDefinition', () => methodNodeNameOf(scope, node)),
    Match.when((type) => MEMBER_NAME_TYPES.has(type), () => memberNameOf(scope, node)),
    Match.when('TSIndexSignature', () => '__index'),
    Match.when('TSConstructSignatureDeclaration', () => '__new'),
    Match.when('TSCallSignatureDeclaration', () => '__call'),
    Match.when('TSEnumMember', () => identifierNameOf(propOf(node, 'id'))),
    Match.orElse(() => ''),
  )

const memberKeyOf = (scope: FileScope, node: OxcNode): string => {
  const name = apiNameOf(scope, node)
  const isStatic = propOf(node, 'static') === true
  return `${isStatic ? 'static' : 'instance'}:${name}`
}

const keyIsPrivateIdentifier = (key: Json | undefined): boolean =>
  isOxcNode(key) && key.type === 'PrivateIdentifier'

const isPrivateNode = (scope: FileScope, node: OxcNode): boolean =>
  [
    propOf(node, 'accessibility') === 'private',
    keyIsPrivateIdentifier(propOf(node, 'key')),
    apiNameOf(scope, node).startsWith('#'),
  ].some(Boolean)

const isGetterOf = (node: OxcNode): boolean => propOf(node, 'kind') === 'get'

const isSetterOf = (node: OxcNode): boolean => propOf(node, 'kind') === 'set'

const isTerminatingSemicolon = (scope: FileScope, declarator: OxcNode, semicolon: number): boolean =>
  semicolon !== -1 && whitespaceOnlyText(scope.text, declarator.end, semicolon)

const immediateSemicolonEndOf = (scope: FileScope, declarator: OxcNode): number | undefined => {
  const semicolon = scope.text.indexOf(';', declarator.end)
  return isTerminatingSemicolon(scope, declarator, semicolon) ? semicolon + 1 : undefined
}

const variableKeywordOf = (constant: boolean): 'const' | 'let' => (constant ? 'const' : 'let')

const assignPrefixSeparator = (last: SpanNode | undefined, firstDeclaratorStart: number): void => {
  if (last === undefined) return
  last.separatorStart = last.end
  last.separatorEnd = Math.max(last.end, firstDeclaratorStart)
}

const normalizePrefixSeparator = (prefixTokens: ReadonlyArray<SpanNode>, firstDeclaratorStart: number): void =>
  assignPrefixSeparator(prefixTokens[prefixTokens.length - 1], firstDeclaratorStart)

const variableStatementEndOf = (declarator: OxcNode, semicolonEnd: number | undefined): number =>
  semicolonEnd === undefined ? declarator.end : semicolonEnd

const missingSemicolonSuffixOf = (semicolonEnd: number | undefined): string | undefined =>
  semicolonEnd === undefined ? ';' : undefined

const buildVariableRootSpan = (
  scope: FileScope,
  declarator: OxcNode,
  constant: boolean,
  statementStart: number,
  firstDeclaratorStart: number,
): SpanNode => {
  const semicolonEnd = immediateSemicolonEndOf(scope, declarator)
  const statementEnd = variableStatementEndOf(declarator, semicolonEnd)
  const docs = attachedDocComments(scope, statementStart)
  const rangeStart = earlierStart(firstStartOf(docs), statementStart)
  const declaratorSpan = buildSpan(scope, declarator, { rangeStart: declarator.start, docPosition: declarator.start })
  const docIntervals = docs.map((comment) => intervalOf(comment.start, comment.end))
  const prefixTokens = tokenSpansOf(scope, rangeStart, firstDeclaratorStart, docIntervals)
  const children = [...docsSpansOf(docs), ...prefixTokens, declaratorSpan]
  const synthetic: OxcNode = {
    type: 'VariableDeclaration',
    start: statementStart,
    end: statementEnd,
    declarations: [declarator],
    kind: variableKeywordOf(constant),
  }
  const span = newSpan('VariableDeclaration', rangeStart, statementEnd, children, {
    node: synthetic,
    attachedDocs: docs,
    docPosition: statementStart,
  })
  normalizePrefixSeparator(prefixTokens, firstDeclaratorStart)
  const suffix = missingSemicolonSuffixOf(semicolonEnd)
  if (suffix !== undefined) span.suffixMod = suffix
  return span
}

type AnnotateState = {
  readonly path: string
  readonly parentEffective: ReleaseTag
  readonly insideTypeLiteral: boolean
  readonly memberContainer: boolean
  readonly getterKeys?: ReadonlySet<string>
}

const isApiNode = (node: OxcNode): boolean => API_KIND_OF[node.type] !== undefined

const isApiNodeValue = (node: OxcNode | undefined): node is OxcNode => node !== undefined && API_KIND_OF[node.type] !== undefined

const isApiSpan = (span: SpanNode): boolean => (span.node === undefined ? false : isApiNode(span.node))

const nodeTypeIs = (node: OxcNode | undefined, type: string): boolean => node !== undefined && node.type === type

const spanNodeType = (span: SpanNode): string | undefined => (span.node === undefined ? undefined : span.node.type)

const parentNodeType = (span: SpanNode): string | undefined => {
  const parent = parentNodeOfSpan(span)
  return parent === undefined ? undefined : parent.type
}

const isBodySpan = (span: SpanNode): boolean =>
  span.node !== undefined && SORTABLE_BODY_TYPES.has(span.node.type)

const isNamespaceVariableNode = (node: OxcNode, insideNamespaceBody: boolean): boolean =>
  node.type === 'VariableDeclaration' && insideNamespaceBody

const hasExportChild = (span: SpanNode): boolean => span.children.some((child) => child.kind === 'export')

const inlineExportFor = (node: OxcNode, insideNamespaceBody: boolean, exportChild: boolean): boolean =>
  [!isNamespaceVariableNode(node, insideNamespaceBody), insideNamespaceBody || exportChild].every(Boolean)

const setInlineExport = (span: SpanNode, node: OxcNode): void => {
  const insideNamespaceBody = parentNodeType(span) === 'TSModuleBlock'
  span.inlineExport = inlineExportFor(node, insideNamespaceBody, hasExportChild(span))
}

const applyInlineExportNode = (span: SpanNode, node: OxcNode | undefined): void => {
  if (node !== undefined) setInlineExport(span, node)
}

const applyInlineExport = (span: SpanNode): void => {
  if (isApiSpan(span)) applyInlineExportNode(span, span.node)
}

const markSortableBody = (span: SpanNode, isBody: boolean): void => {
  if (isBody) span.sortChildren = true
}

const insideTypeLiteralFor = (state: AnnotateState, span: SpanNode): boolean =>
  state.insideTypeLiteral || spanNodeType(span) === 'TSTypeLiteral'

const memberContainerFor = (state: AnnotateState, isBody: boolean): boolean => state.memberContainer || isBody

const getterKeyOfNode = (scope: FileScope, node: OxcNode): string | undefined =>
  isGetterOf(node) ? memberKeyOf(scope, node) : undefined

const getterKeyOfChild = (scope: FileScope, child: SpanNode): string | undefined =>
  child.node === undefined ? undefined : getterKeyOfNode(scope, child.node)

const getterKeysIn = (scope: FileScope, children: ReadonlyArray<SpanNode>): ReadonlySet<string> =>
  new Set(
    children.flatMap((child) => {
      const key = getterKeyOfChild(scope, child)
      return key === undefined ? [] : [key]
    }),
  )

const getterKeysFor = (scope: FileScope, span: SpanNode, isBody: boolean, state: AnnotateState): ReadonlySet<string> | undefined =>
  isBody ? getterKeysIn(scope, span.children) : state.getterKeys

const withGetterKeys = (getterKeys: ReadonlySet<string> | undefined): { readonly getterKeys?: ReadonlySet<string> } =>
  getterKeys === undefined ? {} : { getterKeys }

const childStateFor = (
  state: AnnotateState,
  parentEffective: ReleaseTag,
  insideTypeLiteral: boolean,
  getterKeys: ReadonlySet<string> | undefined,
): AnnotateState => ({
  path: state.path,
  parentEffective,
  insideTypeLiteral,
  memberContainer: false,
  ...withGetterKeys(getterKeys),
})

const annotatedChildStateFor = (
  path: string,
  parentEffective: ReleaseTag,
  insideTypeLiteral: boolean,
  getterKeys: ReadonlySet<string> | undefined,
): AnnotateState => ({
  path,
  parentEffective,
  insideTypeLiteral,
  memberContainer: false,
  ...withGetterKeys(getterKeys),
})

const memberPathOf = (basePath: string, name: string): string => (name === '' ? basePath : `${basePath}.${name}`)

const attachedCommentAt = (child: SpanNode, tsdocConfiguration: TSDocConfiguration | undefined): CommentMetaAt | undefined => {
  const last = child.attachedDocs[child.attachedDocs.length - 1]
  return last === undefined ? undefined : commentMetaFor(last.value, tsdocConfiguration)
}

const declaredTagOf = (comment: CommentMetaAt | undefined): ReleaseTag =>
  comment === undefined ? 'none' : comment.meta.declaredReleaseTag

const isConstructorNode = (node: OxcNode): boolean =>
  node.type === 'MethodDefinition' && propOf(node, 'kind') === 'constructor'

const documentedMemberOf = (
  context: RenderContext,
  scope: FileScope,
  comment: CommentMetaAt | undefined,
  node: OxcNode,
): boolean => isConstructorNode(node) || documentedAt(context.graph, scope.path, comment, context.tsdocConfiguration, 0)

const getterKeysContain = (getterKeys: ReadonlySet<string> | undefined, key: string): boolean =>
  getterKeys === undefined ? false : getterKeys.has(key)

const ancillaryMemberOf = (scope: FileScope, node: OxcNode, getterKeys: ReadonlySet<string> | undefined): boolean =>
  [isSetterOf(node), getterKeysContain(getterKeys, memberKeyOf(scope, node))].every(Boolean)

const includedMemberOf = (tag: ReleaseTag, variant: ReportVariant, privateMember: boolean): boolean =>
  includedInVariant(tag, variant) && !privateMember

const preapprovedCommentOf = (comment: CommentMetaAt | undefined): boolean =>
  comment === undefined ? false : /@preapproved(?![\w-])/.test(comment.text)

const namespaceVariableChild = (node: OxcNode, span: SpanNode): boolean =>
  isNamespaceVariableNode(node, spanNodeType(span) === 'TSModuleBlock')

const hasSortKeyOf = (name: string, node: OxcNode, span: SpanNode): boolean =>
  [name !== '', !namespaceVariableChild(node, span)].every(Boolean)

const assignSortKey = (child: SpanNode, name: string, node: OxcNode, span: SpanNode): void => {
  if (hasSortKeyOf(name, node, span)) child.sortKey = sortKeyIgnoringUnderscore(name)
}

const assignMemberSynopsis = (scope: FileScope, child: SpanNode, node: OxcNode, synopsis: string): void => {
  if (node.type === 'VariableDeclaration') child.variableSynopsis = synopsis
  else child.prefixMod = synopsis + prefixText(scope, child)
}

const assignSynopsisWhenTyped = (
  scope: FileScope,
  child: SpanNode,
  node: OxcNode,
  synopsis: string,
  insideTypeLiteral: boolean,
): void => {
  if ([insideTypeLiteral, child.suppressSynopsis === true].some(Boolean)) return
  assignMemberSynopsis(scope, child, node, synopsis)
}

const markPreapproved = (child: SpanNode, preapproved: boolean): void => {
  if (preapproved) child.preapproved = true
}

const applyIncludedInfo = (
  scope: FileScope,
  span: SpanNode,
  child: SpanNode,
  node: OxcNode,
  insideTypeLiteral: boolean,
  name: string,
  synopsis: string,
  preapproved: boolean,
): void => {
  assignSortKey(child, name, node, span)
  assignSynopsisWhenTyped(scope, child, node, synopsis, insideTypeLiteral)
  markPreapproved(child, preapproved)
}

const applyMemberInfo = (
  child: SpanNode,
  info: ApiInfo,
  scope: FileScope,
  span: SpanNode,
  node: OxcNode,
  insideTypeLiteral: boolean,
): void => {
  child.apiInfo = info
  if (info.included) applyIncludedInfo(scope, span, child, node, insideTypeLiteral, info.name, info.synopsis, info.preapproved)
  else child.initialSkip = true
}

const isMemberOrNested = (memberContainer: boolean, nestedModule: boolean): boolean => memberContainer || nestedModule

const isNestedModule = (span: SpanNode, node: OxcNode): boolean =>
  [nodeTypeIs(span.node, 'TSModuleDeclaration'), nodeTypeIs(node, 'TSModuleDeclaration')].every(Boolean)

const shouldAnnotateChild = (memberContainer: boolean, nestedModule: boolean, isApi: boolean): boolean =>
  [isMemberOrNested(memberContainer, nestedModule), isApi].every(Boolean)

const PREAPPROVED_DECLARATION_TYPES = new Set(['ClassDeclaration', 'TSEnumDeclaration', 'TSInterfaceDeclaration', 'TSModuleDeclaration'])

const preapprovedFor = (
  declared: ReleaseTag,
  comment: CommentMetaAt | undefined,
  node: OxcNode,
): boolean =>
  [PREAPPROVED_DECLARATION_TYPES.has(node.type), declared === 'internal', preapprovedCommentOf(comment)].every(Boolean)

const annotateApiChild = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  state: AnnotateState,
  child: SpanNode,
  node: OxcNode,
  insideTypeLiteral: boolean,
  memberContainer: boolean,
  getterKeys: ReadonlySet<string> | undefined,
): AnnotateState => {
  const shouldAnnotate = shouldAnnotateChild(memberContainer, isNestedModule(span, node), isApiNode(node))
  if (!shouldAnnotate) return childStateFor(state, state.parentEffective, insideTypeLiteral, getterKeys)
  const name = apiNameOf(scope, node)
  const path = memberPathOf(state.path, name)
  const comment = attachedCommentAt(child, context.tsdocConfiguration)
  const declared = declaredTagOf(comment)
  const tag = effectiveTagOf(declared, state.parentEffective)
  const documented = documentedMemberOf(context, scope, comment, node)
  const ancillary = ancillaryMemberOf(scope, node, getterKeys)
  const privateMember = isPrivateNode(scope, node)
  const included = includedMemberOf(tag.effective, context.variant, privateMember)
  const tagParts = tagPartsOf(comment, tag.effective, tag.sameAsParent, context.tagsToReport)
  const synopsis = synopsisOf({ path, warnings: context.warnings, tagParts, documented, ancillary })
  const preapproved = preapprovedFor(declared, comment, node)
  const info: ApiInfo = {
    name,
    path,
    effective: tag.effective,
    sameAsParent: tag.sameAsParent,
    documented,
    ancillary,
    included,
    privateMember,
    synopsis,
    preapproved,
  }
  applyMemberInfo(child, info, scope, span, node, insideTypeLiteral)
  return annotatedChildStateFor(path, tag.effective, insideTypeLiteral, getterKeys)
}

const annotateChild = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  state: AnnotateState,
  child: SpanNode,
  insideTypeLiteral: boolean,
  memberContainer: boolean,
  getterKeys: ReadonlySet<string> | undefined,
): void => {
  const node = child.node
  const childState = isApiNodeValue(node)
    ? annotateApiChild(context, scope, span, state, child, node, insideTypeLiteral, memberContainer, getterKeys)
    : childStateFor(state, state.parentEffective, insideTypeLiteral, getterKeys)
  annotateTree(context, scope, child, childState)
}

const annotateTree = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  state: AnnotateState,
): void => {
  applyInlineExport(span)
  const isBody = isBodySpan(span)
  markSortableBody(span, isBody)
  const insideTypeLiteral = insideTypeLiteralFor(state, span)
  const memberContainer = memberContainerFor(state, isBody)
  const getterKeys = getterKeysFor(scope, span, isBody, state)
  span.children.forEach((child) =>
    annotateChild(context, scope, span, state, child, insideTypeLiteral, memberContainer, getterKeys),
  )
}

const skipAll = (span: SpanNode): void => {
  span.prefixMod = ''
  span.suffixMod = ''
  span.omitChildren = true
  span.omitSeparatorAfter = true
}

const inlineImportModuleOf = (node: OxcNode): string | undefined => {
  const source = propOf(node, 'source')
  return isOxcNode(source) ? stringPropertyOf(source, 'value') : undefined
}

const inlineImportQualifierOf = (scope: FileScope, node: OxcNode): string => {
  const qualifierNode = propOf(node, 'qualifier')
  return isOxcNode(qualifierNode) ? scope.text.slice(qualifierNode.start, qualifierNode.end) : ''
}

const inlineImportOf = (
  scope: FileScope,
  node: OxcNode,
): { readonly module: string; readonly qualifier: string } | undefined => {
  const module = inlineImportModuleOf(node)
  return module === undefined ? undefined : { module, qualifier: inlineImportQualifierOf(scope, node) }
}

const topQualifierOf = (qualifier: string): string => {
  const dot = qualifier.indexOf('.')
  return dot < 0 ? qualifier : qualifier.slice(0, dot)
}

const applyParameterNames = (params: Json | undefined, names: Map<object, string>): void => {
  if (isJsonArray(params)) {
    const patterns = params.filter(isJsonObjectValue)
    normalizedPatternNames(patterns).forEach((name, pattern) => names.set(pattern, name))
  }
}

const collectParameterNames = (node: OxcNode, names: Map<object, string>): void => {
  applyParameterNames(propOf(node, 'params'), names)
  directChildren(node).forEach((child) => collectParameterNames(child, names))
}

const skippedByKind = (span: SpanNode): boolean =>
  [span.kind === 'JSDocComment', span.kind === 'default', span.kind === 'declare'].some(Boolean)

const skippedExport = (span: SpanNode): boolean => span.kind === 'export' && !isPreservedNamespaceExport(span)

const skipNodeIfNeeded = (span: SpanNode): boolean => {
  if ([span.initialSkip === true, skippedByKind(span), skippedExport(span)].some(Boolean)) {
    skipAll(span)
    return true
  }
  return false
}

const modifiedTypeArgumentsText = (
  context: RenderContext,
  scope: FileScope,
  node: OxcNode,
  replacements: NodeReplacements,
): string => {
  const typeArguments = propOf(node, 'typeArguments')
  if (!isOxcNode(typeArguments)) return ''
  const span = buildSpan(scope, typeArguments, { rangeStart: typeArguments.start, docPosition: typeArguments.start })
  modifyTree(context, scope, span, new Map(), new Map(), replacements, undefined)
  const writer = newWriter()
  writeModifiedText(scope, span, { writer, separatorOverride: undefined })
  return writer.output.join('')
}

const inlineLocalQualifierOf = (context: RenderContext, scope: FileScope, node: OxcNode): string | undefined =>
  Option.match(Option.fromNullishOr(localImportSymbolOf(context, scope, node)).pipe(Option.filter((present) => present.kind === 'local')), {
    onNone: () => undefined,
    onSome: (local) => canonicalNameOfSymbol(context, local),
  })

const inlineImportOfSpan = (scope: FileScope, span: SpanNode) =>
  Option.fromNullishOr(span.node).pipe(
    Option.filter((node) => node.type === 'TSImportType'),
    Option.flatMap((node) => Option.map(Option.fromNullishOr(inlineImportOf(scope, node)), (info) => ({ node, info }))),
    Option.filter((entry) => entry.info.qualifier !== ''),
  )

const inlineImportTypeTargetOf = (
  context: RenderContext,
  scope: FileScope,
  node: OxcNode,
): Option.Option<{ readonly host: OxcNode; readonly qualifier: string }> =>
  Option.fromNullishOr(inlineLocalQualifierOf(context, scope, node)).pipe(
    Option.map((qualifier) => ({ host: node, qualifier })),
    Option.orElse(() =>
      Option.fromNullishOr(inlineImportOf(scope, node)).pipe(
        Option.filter((info) => info.qualifier !== ''),
        Option.map((info) => ({ host: node, qualifier: info.qualifier })),
      ),
    ),
  )

const inlineTypeQueryTargetOf = (
  context: RenderContext,
  scope: FileScope,
  node: OxcNode,
): Option.Option<{ readonly host: OxcNode; readonly qualifier: string }> =>
  Option.fromNullishOr(propOf(node, 'exprName')).pipe(
    Option.filter(isOxcNode),
    Option.filter((expr) => expr.type === 'TSImportType'),
    Option.flatMap((expr) =>
      Option.fromNullishOr(inlineLocalQualifierOf(context, scope, expr)).pipe(
        Option.map((qualifier) => ({ host: expr, qualifier })),
      ),
    ),
  )

const inlineImportTargetOfSpan = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
): Option.Option<{ readonly host: OxcNode; readonly qualifier: string }> =>
  Option.fromNullishOr(span.node).pipe(
    Option.flatMap((node) =>
      Match.value(node.type).pipe(
        Match.when('TSImportType', () => inlineImportTypeTargetOf(context, scope, node)),
        Match.when('TSTypeQuery', () => inlineTypeQueryTargetOf(context, scope, node)),
        Match.orElse(() => Option.none()),
      ),
    ),
  )

const setInlineImportText = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  host: OxcNode,
  qualifier: string,
  replacements: NodeReplacements,
): void => {
  const top = topQualifierOf(qualifier)
  const nested = qualifier.slice(top.length)
  promoteDeepestSeparator(span)
  span.prefixMod = `${top}${nested}${modifiedTypeArgumentsText(context, scope, host, replacements)}`
  span.suffixMod = ''
  span.omitChildren = true
  span.omitSeparatorAfter = false
}

const applyInlineImportModification = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  replacements: NodeReplacements,
): boolean =>
  Option.match(inlineImportTargetOfSpan(context, scope, span), {
    onNone: () => false,
    onSome: ({ host, qualifier }) => {
      setInlineImportText(context, scope, span, host, qualifier, replacements)
      return true
    },
  })

type NodeReplacements = {
  readonly identifiers: ReadonlyMap<OxcNode, string>
}

const EMPTY_REPLACEMENTS: NodeReplacements = { identifiers: new Map() }

const applyTextReplacement = (span: SpanNode, replacement: string): boolean => {
  const hasChildren = span.children.length > 0
  span.prefixMod = replacement
  span.suffixMod = ''
  span.omitChildren = !hasChildren
  span.omitSeparatorAfter = false
  return true
}

const renameForTarget = (
  node: OxcNode,
  renameTarget: OxcNode | undefined,
  renames: ReadonlyMap<string, string>,
): string | undefined =>
  Option.match(Option.fromNullishOr(renameTarget).pipe(Option.filter((target) => target === node)), {
    onNone: () => undefined,
    onSome: () =>
      Option.getOrElse(
        Option.fromNullishOr(stringPropertyOf(node, 'name')).pipe(
          Option.flatMap((name) => Option.fromNullishOr(renames.get(name))),
        ),
        () => undefined,
      ),
  })

const applyRenameModification = (
  span: SpanNode,
  renames: ReadonlyMap<string, string>,
  replacements: ReadonlyMap<OxcNode, string>,
  renameTarget: OxcNode | undefined,
): boolean =>
  Option.match(
    Option.fromNullishOr(span.node).pipe(
      Option.filter((node) => node.type === 'Identifier'),
      Option.flatMap((node) =>
        Option.fromNullishOr(replacements.get(node)).pipe(
          Option.orElse(() => Option.fromNullishOr(renameForTarget(node, renameTarget, renames))),
        ),
      ),
    ),
    {
      onNone: () => false,
      onSome: (replacement) => applyTextReplacement(span, replacement),
    },
  )

const parameterNodeOf = (
  span: SpanNode,
  parameterNames: ReadonlyMap<object, string>,
): Option.Option<{ readonly node: OxcNode; readonly name: string }> =>
  Option.fromNullishOr(span.node).pipe(
    Option.filter((node) => parameterNames.has(node)),
    Option.map((node) => ({ node, name: parameterNames.get(node) ?? 'input' })),
  )

const annotationSpanOf = (span: SpanNode, node: OxcNode): SpanNode | undefined => {
  const annotation = propOf(node, 'typeAnnotation')
  return isOxcNode(annotation) ? span.children.find((child) => child.node === annotation) : undefined
}

const parameterPrefixOf = (node: OxcNode, name: string): string =>
  `${name}${propOf(node, 'optional') === true ? '?' : ''}`

const applyParameterModification = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  parameterNames: ReadonlyMap<object, string>,
  renames: ReadonlyMap<string, string>,
  replacements: NodeReplacements,
  renameTarget: OxcNode | undefined,
): boolean =>
  Option.match(parameterNodeOf(span, parameterNames), {
    onNone: () => false,
    onSome: ({ node, name }) => {
      const annotationSpan = annotationSpanOf(span, node)
      span.prefixMod = parameterPrefixOf(node, name)
      span.suffixMod = ''
      span.omitChildren = false
      span.omitSeparatorAfter = false
      span.children.forEach((child) => {
        if (child === annotationSpan) modifyTree(context, scope, child, parameterNames, renames, replacements, renameTarget)
        else skipAll(child)
      })
      return true
    },
  })

type PreapprovedAction = 'mark' | 'keep' | 'skip'

const PREAPPROVED_KEYWORD_KINDS = new Set(['class', 'interface', 'enum', 'namespace', 'module'])

const isIdentifierChild = (child: SpanNode): boolean => nodeTypeIs(child.node, 'Identifier')

const preapprovedActionFor = (passedName: boolean, child: SpanNode): PreapprovedAction =>
  Match.value(passedName).pipe(
    Match.when(true, () => 'skip' as const),
    Match.when(() => isIdentifierChild(child), () => 'mark' as const),
    Match.when(() => PREAPPROVED_KEYWORD_KINDS.has(child.kind), () => 'keep' as const),
    Match.orElse(() => 'skip' as const),
  )

const applyPreapprovedAction = (action: PreapprovedAction, child: SpanNode, state: { passedName: boolean }): void =>
  Match.value(action).pipe(
    Match.when('mark', () => {
      state.passedName = true
      child.suffixMod = ' { /* (preapproved) */ }'
      child.omitSeparatorAfter = true
    }),
    Match.when('keep', () => undefined),
    Match.orElse(() => skipAll(child)),
  )

const modifyPreapprovedChildren = (span: SpanNode): void => {
  const state = { passedName: false }
  span.children.forEach((child) => applyPreapprovedAction(preapprovedActionFor(state.passedName, child), child, state))
}

const applyPreapprovedModification = (span: SpanNode): boolean => {
  if (span.preapproved !== true) return false
  modifyPreapprovedChildren(span)
  return true
}

const shouldApplyExport = (span: SpanNode): boolean =>
  [span.inlineExport === true || span.forceExport === true, span.suppressExport !== true].every(Boolean)

const exportTargetOf = (span: SpanNode): SpanNode | undefined =>
  span.children.find((child) => EXPORT_TARGET_KEYWORDS.includes(child.kind))

const applyExportTarget = (scope: FileScope, target: SpanNode | undefined): void => {
  if (target !== undefined) target.prefixMod = `export ${prefixText(scope, target)}`
}

const applyExportModification = (scope: FileScope, span: SpanNode): void => {
  if (shouldApplyExport(span)) applyExportTarget(scope, exportTargetOf(span))
}

const VARIABLE_KEYWORDS = new Set(['const', 'let', 'var'])

const nextVariableKeywordChild = (span: SpanNode): SpanNode | undefined => {
  const index = span.children.findIndex((child) => VARIABLE_KEYWORDS.has(child.kind))
  return index < 0 ? undefined : span.children[index + 1]
}

const assignVariableSynopsis = (scope: FileScope, span: SpanNode, synopsis: string): void => {
  const next = nextVariableKeywordChild(span)
  if (next !== undefined) next.prefixMod = synopsis + prefixText(scope, next)
}

const applyVariableSynopsisModification = (scope: FileScope, span: SpanNode): void => {
  if (span.variableSynopsis !== undefined) assignVariableSynopsis(scope, span, span.variableSynopsis)
}

const applyExportAndSynopsisModifications = (scope: FileScope, span: SpanNode): void => {
  applyExportModification(scope, span)
  applyVariableSynopsisModification(scope, span)
}

const applyNonChildModifications = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  parameterNames: ReadonlyMap<object, string>,
  renames: ReadonlyMap<string, string>,
  replacements: NodeReplacements,
  renameTarget: OxcNode | undefined,
): boolean =>
  [
    () => applyPreapprovedModification(span),
    () => applyInlineImportModification(context, scope, span, replacements),
    () => applyRenameModification(span, renames, replacements.identifiers, renameTarget),
    () => applyParameterModification(context, scope, span, parameterNames, renames, replacements, renameTarget),
  ].some((handler) => handler())

const modifyNonSkippedTree = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  parameterNames: ReadonlyMap<object, string>,
  renames: ReadonlyMap<string, string>,
  replacements: NodeReplacements,
  renameTarget: OxcNode | undefined,
): void => {
  if (applyNonChildModifications(context, scope, span, parameterNames, renames, replacements, renameTarget)) return
  applyExportAndSynopsisModifications(scope, span)
  span.children.forEach((child) => modifyTree(context, scope, child, parameterNames, renames, replacements, renameTarget))
}

const modifyTree = (
  context: RenderContext,
  scope: FileScope,
  span: SpanNode,
  parameterNames: ReadonlyMap<object, string>,
  renames: ReadonlyMap<string, string>,
  replacements: NodeReplacements,
  renameTarget: OxcNode | undefined,
): void => {
  if (!skipNodeIfNeeded(span)) modifyNonSkippedTree(context, scope, span, parameterNames, renames, replacements, renameTarget)
}

const implicitPrefixText = (scope: FileScope, span: SpanNode): string => {
  const first = span.children[0]
  return first === undefined ? scope.text.slice(span.start, span.end) : scope.text.slice(span.start, first.start)
}

const prefixText = (scope: FileScope, span: SpanNode): string =>
  span.prefixMod === undefined ? implicitPrefixText(scope, span) : span.prefixMod

const suffixText = (scope: FileScope, span: SpanNode): string =>
  span.suffixMod !== undefined ? span.suffixMod : implicitSuffixText(scope, span)

const implicitSuffixText = (scope: FileScope, span: SpanNode): string => {
  const last = span.children[span.children.length - 1]
  return last === undefined ? '' : scope.text.slice(last.end, span.end)
}

const separatorText = (scope: FileScope, span: SpanNode): string =>
  span.separatorStart === span.separatorEnd ? '' : scope.text.slice(span.separatorStart, span.separatorEnd)

const childLastSeparator = (scope: FileScope, span: SpanNode): string => {
  const last = span.children[span.children.length - 1]
  return last === undefined ? '' : lastInnerSeparator(scope, last)
}

const lastInnerSeparator = (scope: FileScope, span: SpanNode): string => {
  const separator = separatorText(scope, span)
  return separator !== '' ? separator : childLastSeparator(scope, span)
}

type WriteOptions = { readonly writer: IndentedWriter; readonly separatorOverride: string | undefined }

const adjustWriterIndent = (writer: IndentedWriter, prefix: string): void =>
  Match.value(prefix).pipe(
    Match.when('{', () => writerIncreaseIndent(writer)),
    Match.when('}', () => writerDecreaseIndent(writer)),
    Match.orElse(() => undefined),
  )

const sortKeyOfChild = (child: SpanNode): string => child.sortKey ?? ''

const compareKeyText = (left: string, right: string): number => Order.String(left, right)

const compareChildrenBySortKey = (left: SpanNode, right: SpanNode): number =>
  compareKeyText(sortKeyOfChild(left), sortKeyOfChild(right))

const sortedChildrenOf = (span: SpanNode): ReadonlyArray<SpanNode> =>
  span.children.filter((child) => child.sortKey !== undefined)

const shouldWriteSorted = (span: SpanNode, filtered: ReadonlyArray<SpanNode>): boolean =>
  [span.omitChildren === false, span.sortChildren, filtered.length > 1].every(Boolean)

const filteredChildSeparator = (scope: FileScope, filtered: ReadonlyArray<SpanNode>, index: number): string => {
  const child = filtered[index]
  return child === undefined ? '' : lastInnerSeparator(scope, child)
}

type SortedWriteState = { sortedIndex: number }

const nextSortedChild = (sorted: ReadonlyArray<SpanNode>, state: SortedWriteState): SpanNode => {
  const current = Option.getOrThrow(Option.fromNullishOr(sorted[state.sortedIndex]))
  state.sortedIndex += 1
  return current
}

const nextSortedPlacement = (
  sorted: ReadonlyArray<SpanNode>,
  firstSeparator: string,
  lastSeparator: string,
  state: SortedWriteState,
): { readonly current: SpanNode; readonly separatorOverride: string | undefined } => {
  const current = nextSortedChild(sorted, state)
  return {
    current,
    separatorOverride: state.sortedIndex < sorted.length ? firstSeparator : lastSeparator,
  }
}

const sortedPlacementOf = (
  child: SpanNode,
  sorted: ReadonlyArray<SpanNode>,
  firstSeparator: string,
  lastSeparator: string,
  state: SortedWriteState,
): { readonly current: SpanNode; readonly separatorOverride: string | undefined } =>
  child.sortKey === undefined
    ? { current: child, separatorOverride: undefined }
    : nextSortedPlacement(sorted, firstSeparator, lastSeparator, state)

const writeSortedChildren = (
  scope: FileScope,
  span: SpanNode,
  options: WriteOptions,
  filtered: ReadonlyArray<SpanNode>,
): void => {
  const firstSeparator = filteredChildSeparator(scope, filtered, 0)
  const lastSeparator = filteredChildSeparator(scope, filtered, filtered.length - 1)
  const sorted = [...filtered].sort(compareChildrenBySortKey)
  const state: SortedWriteState = { sortedIndex: 0 }
  span.children.forEach((child) => {
    const placement = sortedPlacementOf(child, sorted, firstSeparator, lastSeparator, state)
    writeModifiedText(scope, placement.current, { writer: options.writer, separatorOverride: placement.separatorOverride })
  })
}

const usesOwnSeparator = (scope: FileScope, span: SpanNode, index: number): boolean =>
  index < span.children.length - 1 || separatorText(scope, span) !== ''

const indexedChildOptions = (scope: FileScope, span: SpanNode, options: WriteOptions, index: number): WriteOptions =>
  usesOwnSeparator(scope, span, index) ? { writer: options.writer, separatorOverride: undefined } : options

const writeIndexedChildren = (scope: FileScope, span: SpanNode, options: WriteOptions): void => {
  span.children.forEach((child, index) => {
    writeModifiedText(scope, child, indexedChildOptions(scope, span, options, index))
  })
}

const writePlainChildren = (scope: FileScope, span: SpanNode, options: WriteOptions): void => {
  span.children.forEach((child) => writeModifiedText(scope, child, options))
}

const writeChildrenByOverride = (scope: FileScope, span: SpanNode, options: WriteOptions): void =>
  options.separatorOverride === undefined
    ? writePlainChildren(scope, span, options)
    : writeIndexedChildren(scope, span, options)

const writeUnsortedChildren = (scope: FileScope, span: SpanNode, options: WriteOptions): void =>
  span.omitChildren ? undefined : writeChildrenByOverride(scope, span, options)

const writeModifiedChildren = (scope: FileScope, span: SpanNode, options: WriteOptions): void => {
  const filtered = sortedChildrenOf(span)
  if (shouldWriteSorted(span, filtered)) writeSortedChildren(scope, span, options, filtered)
  else writeUnsortedChildren(scope, span, options)
}

const overrideSeparatorApplies = (scope: FileScope, span: SpanNode): boolean =>
  [separatorText(scope, span) !== '', span.children.length === 0].some(Boolean)

const writeDefaultSeparator = (scope: FileScope, span: SpanNode, writer: IndentedWriter): void => {
  if (!span.omitSeparatorAfter) writerWrite(writer, separatorText(scope, span))
}

const writeOverrideSeparator = (scope: FileScope, span: SpanNode, writer: IndentedWriter, override: string): void => {
  if (overrideSeparatorApplies(scope, span)) writerWrite(writer, override)
}

const writeReportSeparator = (scope: FileScope, span: SpanNode, options: WriteOptions): void => {
  if (options.separatorOverride === undefined) writeDefaultSeparator(scope, span, options.writer)
  else writeOverrideSeparator(scope, span, options.writer, options.separatorOverride)
}

const writeSuffixAndSeparator = (scope: FileScope, span: SpanNode, options: WriteOptions): void => {
  writerWrite(options.writer, suffixText(scope, span))
  writeReportSeparator(scope, span, options)
}

const writeModifiedText = (scope: FileScope, span: SpanNode, options: WriteOptions): void => {
  const prefix = prefixText(scope, span)
  adjustWriterIndent(options.writer, prefix)
  writerWrite(options.writer, prefix)
  writeModifiedChildren(scope, span, options)
  writeSuffixAndSeparator(scope, span, options)
}

type EntryCanonical = {
  readonly nameByLocal: ReadonlyMap<string, string>
  readonly namespaceEmitted: ReadonlyMap<string, string>
}

type RenderContext = {
  readonly graph: DeclarationGraph
  readonly tsdocConfiguration: TSDocConfiguration | undefined
  readonly warnings: ReadonlyArray<SourceReportWarning>
  readonly tagsToReport: Readonly<Record<string, boolean>>
  readonly variant: ReportVariant
  readonly includeForgottenExports: boolean
  readonly canonical: EntryCanonical
  readonly replacementsMemo: Map<string, NodeReplacements>
}

const localSymbolKey = (file: string, name: string): string => `${file}\u0000${name}`

const isDefaultExportAlias = (exportName: string, declarationName: string): boolean =>
  exportName === 'default' && declarationName !== 'default'

const exportCanonicalName = (exportName: string, declarationName: string): string =>
  isDefaultExportAlias(exportName, declarationName) ? declarationName : exportName

const setIfAbsent = (map: Map<string, string>, key: string, value: string): void => {
  if (!map.has(key)) map.set(key, value)
}

const freeSuffixNameOf = (usedNames: ReadonlySet<string>, preferred: string, suffix: number): string => {
  const candidate = `${preferred}_${suffix}`
  return usedNames.has(candidate) ? freeSuffixNameOf(usedNames, preferred, suffix + 1) : candidate
}

const uniqueNameFrom = (usedNames: Set<string>, preferred: string): string => {
  const emitted = usedNames.has(preferred) ? freeSuffixNameOf(usedNames, preferred, 2) : preferred
  usedNames.add(emitted)
  return emitted
}

const resolvedSymbolKeyOf = (symbol: ResolvedSymbol): string =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'local' }, (local) => `local:${localSymbolKey(local.file, local.name)}`),
    Match.when({ kind: 'external' }, (external) => `external:${external.module}:${external.imported}`),
    Match.when({ kind: 'namespace' }, (namespace) => `namespace:${namespace.file}`),
    Match.exhaustive,
  )

const topLevelExportEntries = (graph: DeclarationGraph, declarationFile: string) =>
  sortedEntryExports(exportedNames(graph, declarationFile)).flatMap((exportName) =>
    Option.match(exportedSymbol(graph, declarationFile, exportName), {
      onNone: () => [],
      onSome: (symbol) => [{ exportName, symbol }],
    }))

type NamespaceCanonicalState = {
  readonly graph: DeclarationGraph
  readonly nameByLocal: Map<string, string>
  readonly namespaceEmitted: Map<string, string>
  readonly usedNames: Set<string>
}

const recordNamespaceCanonical = (
  state: NamespaceCanonicalState,
  resolved: ResolvedSymbol,
  member: string,
): string => {
  const key = resolvedSymbolKeyOf(resolved)
  const existing = state.namespaceEmitted.get(key)
  const localCanonical = Match.value(resolved).pipe(
    Match.when({ kind: 'local' }, (local) => state.nameByLocal.get(localSymbolKey(local.file, local.name))),
    Match.orElse(() => undefined),
  )
  const preferred = Option.fromNullishOr(existing).pipe(Option.orElse(() => Option.fromNullishOr(localCanonical)))
  const emitted = Option.getOrElse(preferred, () => uniqueNameFrom(state.usedNames, member))
  state.namespaceEmitted.set(key, emitted)
  Match.value(resolved).pipe(
    Match.when({ kind: 'local' }, (local) => setIfAbsent(state.nameByLocal, localSymbolKey(local.file, local.name), emitted)),
    Match.orElse(() => undefined),
  )
  return emitted
}

const precomputeNamespaceCanonical = (
  state: NamespaceCanonicalState,
  namespace: NamespaceResolvedSymbol,
  stack: Set<string>,
): void => {
  if (stack.has(namespace.file)) return
  stack.add(namespace.file)
  const members = sourceOrderedExportNames(state.graph, namespace.file).filter((member) => member !== 'default')
  members.forEach((member) =>
    Option.match(exportedSymbol(state.graph, namespace.file, member), {
      onNone: () => undefined,
      onSome: (resolved) => {
        recordNamespaceCanonical(state, resolved, member)
        Match.value(resolved).pipe(
          Match.when({ kind: 'namespace' }, (nested) => precomputeNamespaceCanonical(state, nested, stack)),
          Match.orElse(() => undefined),
        )
      },
    }))
  stack.delete(namespace.file)
}

const canonicalForEntry = (graph: DeclarationGraph, declarationFile: string): EntryCanonical => {
  const state: NamespaceCanonicalState = {
    graph,
    nameByLocal: new Map(),
    namespaceEmitted: new Map(),
    usedNames: new Set(exportedNames(graph, declarationFile)),
  }
  const topLevel = topLevelExportEntries(graph, declarationFile)
  topLevel.forEach(({ exportName, symbol }) =>
    Match.value(symbol).pipe(
      Match.when({ kind: 'local' }, (local) =>
        setIfAbsent(state.nameByLocal, localSymbolKey(local.file, local.name), exportCanonicalName(exportName, local.name))),
      Match.orElse(() => undefined),
    ))
  const stack = new Set<string>()
  topLevel.forEach(({ symbol }) =>
    Match.value(symbol).pipe(
      Match.when({ kind: 'namespace' }, (namespace) => precomputeNamespaceCanonical(state, namespace, stack)),
      Match.orElse(() => undefined),
    ))
  return { nameByLocal: state.nameByLocal, namespaceEmitted: state.namespaceEmitted }
}

const canonicalNameForLocalName = (context: RenderContext, file: string, name: string): string | undefined =>
  Option.match(resolveName(context.graph, file, name), {
    onNone: () => undefined,
    onSome: (resolved) =>
      Match.value(resolved).pipe(
        Match.when({ kind: 'local' }, (local) =>
          context.canonical.nameByLocal.get(localSymbolKey(local.file, local.name))),
        Match.orElse(() => undefined),
      ),
  })

const segmentListOf = (name: string | undefined): ReadonlyArray<string> => (name === undefined ? [] : [name])

const identifierSegmentOf = (node: OxcNode): ReadonlyArray<string> =>
  segmentListOf(stringPropertyOf(node, 'name'))

const qualifiedPairOf = (node: OxcNode): Option.Option<readonly [OxcNode, string]> =>
  Option.all([
    Option.fromNullishOr(propOf(node, 'left')).pipe(Option.filter(isOxcNode)),
    Option.fromNullishOr(propOf(node, 'right')).pipe(Option.filter(isOxcNode)),
  ]).pipe(
    Option.flatMap(([left, right]) =>
      Option.map(Option.fromNullishOr(stringPropertyOf(right, 'name')), (name) => [left, name] as const)),
  )

const qualifiedImportSegmentsOf = (node: OxcNode): ReadonlyArray<string> =>
  Option.match(qualifiedPairOf(node), {
    onNone: () => [],
    onSome: ([left, rightName]) => [...importPathSegmentsOf(left), rightName],
  })

const importPathSegmentsOf = (node: OxcNode): ReadonlyArray<string> =>
  Match.value(node.type).pipe(
    Match.when('Identifier', () => identifierSegmentOf(node)),
    Match.when('TSQualifiedName', () => qualifiedImportSegmentsOf(node)),
    Match.orElse(() => []),
  )

const exportedSymbolOption = (graph: DeclarationGraph, file: string, name: string): Option.Option<ResolvedSymbol> =>
  exportedSymbol(graph, file, name)

const symbolFileOption = (symbol: ResolvedSymbol): Option.Option<string> =>
  Match.value(symbol).pipe(
    Match.when({ kind: 'namespace' }, (present) => Option.some(present.file)),
    Match.when({ kind: 'local' }, (present) => Option.some(present.file)),
    Match.orElse(() => Option.none()),
  )

const exportedNextStep = (graph: DeclarationGraph, current: ResolvedSymbol, segment: string): Option.Option<ResolvedSymbol> =>
  Option.flatMap(symbolFileOption(current), (file) => exportedSymbolOption(graph, file, segment))

const exportedAfterSegments = (
  graph: DeclarationGraph,
  file: string,
  segments: ReadonlyArray<string>,
): ResolvedSymbol | undefined =>
  Option.match(Option.fromNullishOr(segments[0]), {
    onNone: () => undefined,
    onSome: (first) =>
      Option.getOrElse(
        segments.slice(1).reduce<Option.Option<ResolvedSymbol>>(
          (current, segment) => Option.flatMap(current, (symbol) => exportedNextStep(graph, symbol, segment)),
          exportedSymbolOption(graph, file, first),
        ),
        () => undefined,
      ),
  })

const isRelativeImportSpecifier = (specifier: string): boolean => specifier.startsWith('.') || specifier.startsWith('/')

const stringValueNodeOf = (value: Json | undefined): string | undefined =>
  isOxcNode(value) ? stringPropertyOf(value, 'value') : undefined

const qualifierNodeOf = (node: OxcNode): OxcNode | undefined =>
  Option.getOrElse(Option.fromNullishOr(propOf(node, 'qualifier')).pipe(Option.filter(isOxcNode)), () => undefined)

const resolvedImportFileOf = (context: RenderContext, scope: FileScope, specifier: string): string | undefined =>
  Option.match(resolveFile(context.graph, scope.path, specifier), {
    onNone: () => undefined,
    onSome: (present) => present,
  })

const exportedAfterSegmentsFromFile = (
  context: RenderContext,
  specifier: string,
  qualifier: OxcNode,
  scope: FileScope,
): ResolvedSymbol | undefined =>
  Option.match(Option.fromNullishOr(resolvedImportFileOf(context, scope, specifier)), {
    onNone: () => undefined,
    onSome: (targetFile) => exportedAfterSegments(context.graph, targetFile, importPathSegmentsOf(qualifier)),
  })

const localImportSymbolOf = (context: RenderContext, scope: FileScope, node: OxcNode): ResolvedSymbol | undefined =>
  Option.match(Option.all([
    Option.fromNullishOr(qualifierNodeOf(node)),
    Option.fromNullishOr(stringValueNodeOf(propOf(node, 'source'))),
  ]), {
    onNone: () => undefined,
    onSome: ([qualifier, specifier]) =>
      isRelativeImportSpecifier(specifier)
        ? exportedAfterSegmentsFromFile(context, specifier, qualifier, scope)
        : undefined,
  })

const canonicalNameOfSymbol = (context: RenderContext, symbol: { readonly file: string; readonly name: string }): string =>
  context.canonical.nameByLocal.get(localSymbolKey(symbol.file, symbol.name)) ?? symbol.name

const declarationIdNodeTypes = new Set([
  'ClassDeclaration',
  'TSInterfaceDeclaration',
  'TSTypeAliasDeclaration',
  'TSEnumDeclaration',
  'TSDeclareFunction',
  'FunctionDeclaration',
  'TSModuleDeclaration',
  'VariableDeclarator',
])

const functionLikeNodeTypes = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'TSDeclareFunction',
  'TSFunctionType',
  'TSConstructorType',
  'TSCallSignatureDeclaration',
  'TSConstructSignatureDeclaration',
  'TSMethodSignature',
  'MethodDefinition',
])

const memberKeyNodeTypes = new Set([
  'TSPropertySignature',
  'TSMethodSignature',
  'MethodDefinition',
  'PropertyDefinition',
  'PropertySignature',
  'Property',
  'TSEnumMember',
  'TSAbstractMethodDefinition',
  'TSAbstractPropertyDefinition',
  'TSAbstractAccessorProperty',
  'AccessorProperty',
])

const bindingPatternNodeTypes = new Set([
  'ObjectPattern',
  'ArrayPattern',
  'Property',
  'RestElement',
  'AssignmentPattern',
  'TSParameterProperty',
])

const SKIPPED_NODE_FIELDS = new Set(['type', 'start', 'end', 'parent', 'span'])

const bindingPatternField = (field: string): boolean =>
  ['properties', 'elements', 'value', 'argument', 'left', 'parameter'].includes(field)

const bindingPatternChild = (node: OxcNode, field: string, binding: boolean): boolean =>
  [binding, bindingPatternNodeTypes.has(node.type), bindingPatternField(field)].every(Boolean)

const isDeclarationIdField = (node: OxcNode, field: string): boolean =>
  field === 'id' && declarationIdNodeTypes.has(node.type)

const isEnumMemberIdField = (node: OxcNode, field: string): boolean =>
  field === 'id' && node.type === 'TSEnumMember'

const isFunctionParameterField = (node: OxcNode, field: string): boolean =>
  field === 'params' && functionLikeNodeTypes.has(node.type)

const isTypeParameterNameField = (node: OxcNode, field: string): boolean =>
  field === 'name' && node.type === 'TSTypeParameter'

const isUncomputed = (node: OxcNode): boolean => node['computed'] !== true

const isUncomputedMemberKey = (node: OxcNode): boolean =>
  isUncomputed(node) && memberKeyNodeTypes.has(node.type)

const isUncomputedKeyField = (node: OxcNode, field: string): boolean =>
  isUncomputedMemberKey(node) && field === 'key'

const isUncomputedMemberExpression = (node: OxcNode): boolean =>
  isUncomputed(node) && node.type === 'MemberExpression'

const isUncomputedPropertyField = (node: OxcNode, field: string): boolean =>
  isUncomputedMemberExpression(node) && field === 'property'

const childBindingOf = (node: OxcNode, field: string, binding: boolean): boolean =>
  [
    isDeclarationIdField(node, field),
    isEnumMemberIdField(node, field),
    isFunctionParameterField(node, field),
    isTypeParameterNameField(node, field),
    isUncomputedKeyField(node, field),
    isUncomputedPropertyField(node, field),
    bindingPatternChild(node, field, binding),
  ].some(Boolean)

const differsFromName = (name: string) => (canonical: string | undefined): boolean =>
  canonical !== undefined && canonical !== name

type ReplacementState = {
  readonly context: RenderContext
  readonly scope: FileScope
  readonly identifiers: Map<OxcNode, string>
  readonly shadowedCounts: Map<string, number>
}

const identifierReplacementNameOf = (state: ReplacementState, node: OxcNode): string | undefined =>
  Option.match(
    Option.fromNullishOr(stringPropertyOf(node, 'name')).pipe(
      Option.filter((name) => !state.shadowedCounts.has(name)),
    ),
    {
      onNone: () => undefined,
      onSome: (name) =>
        Option.getOrElse(
          Option.fromNullishOr(canonicalNameForLocalName(state.context, state.scope.path, name)).pipe(
            Option.filter(differsFromName(name)),
          ),
          () => undefined,
        ),
    },
  )

const recordIdentifierReplacement = (state: ReplacementState, node: OxcNode): void =>
  Option.match(Option.fromNullishOr(identifierReplacementNameOf(state, node)), {
    onNone: () => undefined,
    onSome: (canonical) => {
      state.identifiers.set(node, canonical)
    },
  })

const visitImportTypeNode = (state: ReplacementState, node: OxcNode): void => {
  const typeArguments = propOf(node, 'typeArguments')
  if (isOxcNode(typeArguments)) visitNode(state, typeArguments, false)
}

const visitTypeQueryNode = (state: ReplacementState, node: OxcNode, binding: boolean): void => {
  const exprName = propOf(node, 'exprName')
  if (isOxcNode(exprName)) visitNode(state, exprName, false)
  else descendNode(state, node, binding)
}

const shouldRecordIdentifier = (node: OxcNode, binding: boolean): boolean =>
  node.type === 'Identifier' && !binding

const visitGenericNode = (state: ReplacementState, node: OxcNode, binding: boolean): void => {
  if (shouldRecordIdentifier(node, binding)) recordIdentifierReplacement(state, node)
  descendNode(state, node, binding)
}

const visitQualifiedNameNode = (state: ReplacementState, node: OxcNode): void => {
  const left = propOf(node, 'left')
  if (isOxcNode(left)) visitNode(state, left, false)
}

const typeParameterNameOfNode = (param: OxcNode): ReadonlyArray<string> =>
  Option.fromNullishOr(propOf(param, 'name')).pipe(
    Option.filter(isOxcNode),
    Option.flatMap((name) => Option.fromNullishOr(stringPropertyOf(name, 'name'))),
    Option.map((name) => [name]),
    Option.getOrElse(() => []),
  )

const typeParametersNodeOf = (node: OxcNode): OxcNode | undefined => {
  const typeParameters = propOf(node, 'typeParameters')
  return isOxcNode(typeParameters) ? typeParameters : undefined
}

const typeParametersParamsOf = (typeParameters: OxcNode | undefined): Json | undefined =>
  typeParameters === undefined ? undefined : propOf(typeParameters, 'params')

const typeParameterNamesOf = (node: OxcNode): ReadonlyArray<string> => {
  const params = typeParametersParamsOf(typeParametersNodeOf(node))
  return isArrayValue(params)
    ? params.filter(isOxcNode).flatMap(typeParameterNameOfNode).filter((name) => name !== '')
    : []
}

const shadowedCountOf = (state: ReplacementState, name: string): number =>
  Option.getOrElse(Option.fromNullishOr(state.shadowedCounts.get(name)), () => 0)

const enterShadowed = (state: ReplacementState, names: ReadonlyArray<string>): void => {
  names.forEach((name) => state.shadowedCounts.set(name, shadowedCountOf(state, name) + 1))
}

const decrementShadowed = (state: ReplacementState, name: string): void => {
  const count = shadowedCountOf(state, name) - 1
  if (count > 0) state.shadowedCounts.set(name, count)
  else state.shadowedCounts.delete(name)
}

const leaveShadowed = (state: ReplacementState, names: ReadonlyArray<string>): void => {
  names.forEach((name) => decrementShadowed(state, name))
}

const visitNodeInner = (state: ReplacementState, node: OxcNode, binding: boolean): void =>
  Match.value(node.type).pipe(
    Match.when('TSQualifiedName', () => visitQualifiedNameNode(state, node)),
    Match.when('TSImportType', () => visitImportTypeNode(state, node)),
    Match.when('TSTypeQuery', () => visitTypeQueryNode(state, node, binding)),
    Match.orElse(() => visitGenericNode(state, node, binding)),
  )

const visitNode = (state: ReplacementState, node: OxcNode, binding: boolean): void => {
  const names = typeParameterNamesOf(node)
  enterShadowed(state, names)
  visitNodeInner(state, node, binding)
  leaveShadowed(state, names)
}

const isArrayValue = (value: Json | object | undefined): value is ReadonlyArray<Json | object> => Array.isArray(value)

const visitArrayValue = (state: ReplacementState, value: ReadonlyArray<Json | object>, binding: boolean): void => {
  value.forEach((entry) => visitValue(state, entry, binding))
}

const visitObjectValue = (state: ReplacementState, value: Json | object | undefined, binding: boolean): void => {
  if (isOxcNode(value)) visitNode(state, value, binding)
}

const visitValue = (state: ReplacementState, value: Json | object | undefined, binding: boolean): void =>
  isArrayValue(value) ? visitArrayValue(state, value, binding) : visitObjectValue(state, value, binding)

const visitEntry = (state: ReplacementState, node: OxcNode, binding: boolean) => (field: string, child: Json | undefined): void => {
  if (SKIPPED_NODE_FIELDS.has(field)) return
  visitValue(state, child, childBindingOf(node, field, binding))
}

const nodeEntriesOf = (node: OxcNode): ReadonlyArray<readonly [string, Json | undefined]> =>
  Object.keys(node).map((key) => [key, node[key]] as const)

const descendNode = (state: ReplacementState, node: OxcNode, binding: boolean): void =>
  nodeEntriesOf(node).forEach(([field, child]) => visitEntry(state, node, binding)(field, child))

const computeReplacementsForFile = (context: RenderContext, scope: FileScope): NodeReplacements => {
  const state: ReplacementState = {
    context,
    scope,
    identifiers: new Map(),
    shadowedCounts: new Map(),
  }
  scope.program.body.forEach((statement) => visitValue(state, statement, false))
  return { identifiers: state.identifiers }
}

const replacementsForFile = (context: RenderContext, file: string): NodeReplacements =>
  Option.match(Option.fromNullishOr(context.replacementsMemo.get(file)), {
    onSome: (cached) => cached,
    onNone: () =>
      Option.match(scopeOf(context.graph, file), {
        onNone: () => {
          context.replacementsMemo.set(file, EMPTY_REPLACEMENTS)
          return EMPTY_REPLACEMENTS
        },
        onSome: (scope) => {
          const replacements = computeReplacementsForFile(context, scope)
          context.replacementsMemo.set(file, replacements)
          return replacements
        },
      }),
  })

const reportWarningsFor = (context: RenderContext): ReadonlyArray<SourceReportWarning> =>
  context.includeForgottenExports
    ? context.warnings.filter((warning) => !warning.text.includes('needs to be exported by the entry point'))
    : context.warnings

const isOmittedCollectSpan = (span: SpanNode): boolean =>
  [span.initialSkip === true, span.kind === 'JSDocComment'].some(Boolean)

const addIdentifierIfNeeded = (scope: FileScope, span: SpanNode, names: Set<string>): void => {
  if (nodeTypeIs(span.node, 'Identifier')) names.add(scope.text.slice(span.start, span.end))
}

const collectChildIdentifiers = (scope: FileScope, span: SpanNode, names: Set<string>): void => {
  if (!span.omitChildren) span.children.forEach((child) => collectIdentifiers(scope, child, names))
}

const collectIdentifiers = (scope: FileScope, span: SpanNode, names: Set<string>): void => {
  if (isOmittedCollectSpan(span)) return
  addIdentifierIfNeeded(scope, span, names)
  collectChildIdentifiers(scope, span, names)
}

const isExternalInlineImport = (info: { readonly module: string; readonly qualifier: string }): boolean =>
  [
    info.qualifier !== '',
    !info.module.startsWith('.'),
    !info.module.startsWith('/'),
  ].every(Boolean)

const inlineExternalImportOfSpan = (scope: FileScope, span: SpanNode) =>
  inlineImportOfSpan(scope, span).pipe(Option.filter((entry) => isExternalInlineImport(entry.info)))

const pushInlineImport = (imports: Array<ReportSourceImport>, info: { readonly module: string; readonly qualifier: string }): void => {
  const top = topQualifierOf(info.qualifier)
  imports.push({ local: top, imported: top, module: info.module, kind: 'named', typeOnly: false })
}

const collectExternalInlineImport = (scope: FileScope, span: SpanNode, imports: Array<ReportSourceImport>): void => {
  Option.match(inlineExternalImportOfSpan(scope, span), {
    onNone: () => undefined,
    onSome: (entry) => pushInlineImport(imports, entry.info),
  })
}

const collectChildInlineImports = (scope: FileScope, span: SpanNode, imports: Array<ReportSourceImport>): void => {
  if (!span.omitChildren) span.children.forEach((child) => collectInlineImportTypes(scope, child, imports))
}

const collectInlineImportTypes = (scope: FileScope, span: SpanNode, imports: Array<ReportSourceImport>): void => {
  if (isOmittedCollectSpan(span)) return
  collectExternalInlineImport(scope, span, imports)
  collectChildInlineImports(scope, span, imports)
}

const isRelativeModuleSpecifier = (specifier: string): boolean =>
  [specifier.startsWith('.'), specifier.startsWith('/')].some(Boolean)

const importKindOfBinding = (kind: 'named' | 'default' | 'namespace' | undefined): 'named' | 'default' | 'namespace' =>
  kind ?? 'named'

const importEntryOfBinding = (name: string, binding: { readonly specifier: string; readonly imported: string; readonly kind?: 'named' | 'default' | 'namespace'; readonly typeOnly?: boolean }): ReportSourceImport | undefined =>
  isRelativeModuleSpecifier(binding.specifier)
    ? undefined
    : {
        local: name,
        imported: binding.imported,
        module: binding.specifier,
        kind: importKindOfBinding(binding.kind),
        typeOnly: binding.typeOnly === true,
      }

const addImportEntry = (imports: Array<ReportSourceImport>, entry: ReportSourceImport | undefined): void => {
  if (entry !== undefined) imports.push(entry)
}

const importsForDeclaration = (scope: FileScope, span: SpanNode): ReadonlyArray<ReportSourceImport> => {
  const names = new Set<string>()
  collectIdentifiers(scope, span, names)
  const imports: Array<ReportSourceImport> = []
  names.forEach((name) => {
    Option.match(HashMap.get(scope.imports, name), {
      onNone: () => undefined,
      onSome: (binding) => addImportEntry(imports, importEntryOfBinding(name, binding)),
    })
  })
  collectInlineImportTypes(scope, span, imports)
  return imports
}

type RootDeclarationOptions = {
  readonly exportName: string
  readonly suppressExport?: boolean
  readonly renameFrom?: string
}

const declaredNodeOf = (declaration: Declaration): OxcNode | undefined => {
  const node = declaration.declared.node
  return isOxcNode(node) ? node : undefined
}

const firstDeclaratorStartOr = (value: number | undefined, fallback: number): number =>
  value === undefined ? fallback : value

const declarationSpanOf = (scope: FileScope, declaration: Declaration, node: OxcNode): SpanNode =>
  Match.value(declaration.declared).pipe(
    Match.when({ kind: 'variable' }, (variable) =>
      buildVariableRootSpan(
        scope,
        node,
        variable.constant,
        declaration.statementStart,
        firstDeclaratorStartOr(variable.firstDeclaratorStart, node.start),
      )),
    Match.orElse(() => buildSpan(scope, node, { rangeStart: declaration.statementStart, docPosition: declaration.statementStart })),
  )

const rootNodeSpanOf = (scope: FileScope, declaration: Declaration): SpanNode | undefined => {
  const node = declaredNodeOf(declaration)
  return node === undefined ? undefined : declarationSpanOf(scope, declaration, node)
}

const preapprovedTextOf = (comment: CommentMetaAt | undefined): string => (comment === undefined ? '' : comment.text)

const shouldPreapproveRoot = (comment: CommentMetaAt | undefined, declared: ReleaseTag): boolean =>
  [
    comment !== undefined,
    declared === 'internal',
    /@preapproved(?![\w-])/.test(preapprovedTextOf(comment)),
  ].every(Boolean)

const markRootPreapproved = (span: SpanNode, comment: CommentMetaAt | undefined, declared: ReleaseTag): void => {
  if (shouldPreapproveRoot(comment, declared)) span.preapproved = true
}

const applyRootExportFlags = (span: SpanNode, suppressExport: boolean | undefined): void => {
  if (suppressExport === true) span.suppressExport = true
  else span.forceExport = true
}

const renameEntryOf = (renameFrom: string, exportName: string): ReadonlyArray<readonly [string, string]> =>
  renameFrom === exportName ? [] : [[renameFrom, exportName]]

const rootRenameMapOf = (options: RootDeclarationOptions): ReadonlyMap<string, string> =>
  new Map(
    Option.match(Option.fromNullishOr(options.renameFrom), {
      onNone: () => [],
      onSome: (renameFrom) => renameEntryOf(renameFrom, options.exportName),
    }),
  )

const renderIncludedRoot = (
  context: RenderContext,
  file: string,
  declaration: Declaration,
  options: RootDeclarationOptions,
  comment: CommentMetaAt | undefined,
  declared: ReleaseTag,
  tag: { readonly effective: ReleaseTag; readonly sameAsParent: boolean },
): { readonly text: string; readonly imports: ReadonlyArray<ReportSourceImport> } | undefined => {
  const scope = Option.getOrThrow(scopeOf(context.graph, file))
  const span = rootNodeSpanOf(scope, declaration)
  if (span === undefined) return undefined
  const node = Option.getOrThrow(Option.fromNullishOr(declaredNodeOf(declaration)))
  const documented = documentedAt(context.graph, file, comment, context.tsdocConfiguration, 0)
  const tagParts = tagPartsOf(comment, tag.effective, tag.sameAsParent, context.tagsToReport)
  const synopsis = synopsisOf({ path: options.exportName, warnings: reportWarningsFor(context), tagParts, documented, ancillary: false })
  const rootState: AnnotateState = {
    path: options.exportName,
    parentEffective: tag.effective,
    insideTypeLiteral: false,
    memberContainer: false,
  }
  annotateTree(context, scope, span, rootState)
  markRootPreapproved(span, comment, declared)
  applyRootExportFlags(span, options.suppressExport)
  const parameterNames = new Map<object, string>()
  collectParameterNames(node, parameterNames)
  const renameTarget = Option.match(Option.fromNullishOr(propOf(node, 'id')).pipe(Option.filter(isOxcNode)), {
    onNone: () => undefined,
    onSome: (id) => (id.type === 'Identifier' ? id : undefined),
  })
  modifyTree(context, scope, span, parameterNames, rootRenameMapOf(options), replacementsForFile(context, file), renameTarget)
  const writer = newWriter()
  writerWrite(writer, synopsis)
  writeModifiedText(scope, span, { writer, separatorOverride: undefined })
  return { text: writer.output.join('').replace(/ +$/gm, ''), imports: importsForDeclaration(scope, span) }
}

const renderRootDeclaration = (
  context: RenderContext,
  file: string,
  declaration: Declaration,
  options: RootDeclarationOptions,
): { readonly text: string; readonly imports: ReadonlyArray<ReportSourceImport> } | undefined => {
  const comment = commentMetaAt(context.graph, file, declaration.statementStart, context.tsdocConfiguration)
  const declared = declaredTagOf(comment)
  const tag = effectiveTagOf(declared, undefined)
  return includedInVariant(tag.effective, context.variant)
    ? renderIncludedRoot(context, file, declaration, options, comment, declared, tag)
    : undefined
}

const literalExportNameOf = (value: OxcNode): string | undefined => {
  const literal = propOf(value, 'value')
  return typeof literal === 'string' ? literal : undefined
}

const identifierExportNameOf = (value: OxcNode): string | undefined => {
  const name = propOf(value, 'name')
  return typeof name === 'string' ? name : undefined
}

const exportNameOfOxcNode = (value: OxcNode): string | undefined =>
  value.type === 'Literal' ? literalExportNameOf(value) : identifierExportNameOf(value)

const exportNameOfNode = (value: Json | object | undefined): string | undefined =>
  isOxcNode(value) ? exportNameOfOxcNode(value) : undefined

type DeclaredNamePositions = Map<number, Array<string>>

const appendDeclaredName = (positions: DeclaredNamePositions, start: number, name: string): void => {
  const present = positions.get(start)
  if (present === undefined) positions.set(start, [name])
  else present.push(name)
}

const declaredPositionsOf = (scope: FileScope): DeclaredNamePositions => {
  const positions: DeclaredNamePositions = new Map()
  HashMap.toEntries(scope.declarations).forEach(([name, declarations]) => {
    declarations.forEach((declaration) => appendDeclaredName(positions, declaration.statementStart, name))
  })
  return positions
}

const declaredNamesAt = (positions: DeclaredNamePositions, start: number): ReadonlyArray<string> =>
  positions.get(start) ?? []

const hasDeclarationValue = (value: Json | undefined): boolean => value !== null && value !== undefined

const exportedSpecifierNameOf = (specifier: Json): string | undefined =>
  isOxcNode(specifier) ? exportNameOfNode(propOf(specifier, 'exported')) : undefined

const specifierExportNamesOf = (specifiers: Json | undefined): ReadonlyArray<string> =>
  isJsonArray(specifiers)
    ? specifiers.flatMap((specifier) => {
        const name = exportedSpecifierNameOf(specifier)
        return name === undefined ? [] : [name]
      })
    : []

const namedExportNamesOf = (node: OxcNode, positions: DeclaredNamePositions): ReadonlyArray<string> =>
  hasDeclarationValue(propOf(node, 'declaration'))
    ? declaredNamesAt(positions, node.start)
    : specifierExportNamesOf(propOf(node, 'specifiers'))

const exportAllNamesOf = (node: OxcNode): ReadonlyArray<string> => {
  const exported = exportNameOfNode(propOf(node, 'exported'))
  return exported === undefined ? [] : [exported]
}

const oxcStatementExportNamesOf = (node: OxcNode, positions: DeclaredNamePositions): ReadonlyArray<string> =>
  Match.value(node.type).pipe(
    Match.when('ExportNamedDeclaration', () => namedExportNamesOf(node, positions)),
    Match.when('ExportAllDeclaration', () => exportAllNamesOf(node)),
    Match.when('ExportDefaultDeclaration', () => ['default']),
    Match.orElse(() => declaredNamesAt(positions, node.start)),
  )

const statementNodeOf = (statement: Statement): OxcNode | undefined => (isOxcNode(statement) ? statement : undefined)

const statementExportNamesOf = (statement: Statement, positions: DeclaredNamePositions): ReadonlyArray<string> => {
  const node = statementNodeOf(statement)
  return node === undefined ? [] : oxcStatementExportNamesOf(node, positions)
}

const FUNCTION_DECLARATION_TYPES = new Set(['FunctionDeclaration', 'TSDeclareFunction'])

const isFunctionDeclarationNode = (value: Json | object | undefined): boolean =>
  isOxcNode(value) && FUNCTION_DECLARATION_TYPES.has(value.type)

const oxcFunctionExportNamesOf = (node: OxcNode, positions: DeclaredNamePositions): ReadonlyArray<string> =>
  Match.value(node.type).pipe(
    Match.when('FunctionDeclaration', () => declaredNamesAt(positions, node.start)),
    Match.when('TSDeclareFunction', () => declaredNamesAt(positions, node.start)),
    Match.when('ExportNamedDeclaration', () =>
      isFunctionDeclarationNode(propOf(node, 'declaration')) ? declaredNamesAt(positions, node.start) : []),
    Match.orElse(() => []),
  )

const statementFunctionExportNamesOf = (statement: Statement, positions: DeclaredNamePositions): ReadonlyArray<string> => {
  const node = statementNodeOf(statement)
  return node === undefined ? [] : oxcFunctionExportNamesOf(node, positions)
}

const sourceOrderedExportNames = (graph: DeclarationGraph, file: string): ReadonlyArray<string> => {
  const scope = Option.getOrThrow(scopeOf(graph, file))
  const positions = declaredPositionsOf(scope)
  const names = scope.program.body.flatMap((statement) => statementExportNamesOf(statement, positions))
  const functionNames = scope.program.body.flatMap((statement) => statementFunctionExportNamesOf(statement, positions))
  const ordered = Arr.dedupe([...functionNames, ...names])
  const known = new Set(ordered)
  const remaining = exportedNames(graph, file)
    .filter((name) => !known.has(name))
    .slice()
    .sort(Order.String)
  return [...ordered, ...remaining]
}

type NamespaceExportClause = { readonly emitted: string; readonly exported: string }

const safeExportedName = (name: string): string => (safeUnquotedMemberName(name) ? name : jsonText(name))

const namespaceClauseText = (clause: NamespaceExportClause): string =>
  clause.emitted === clause.exported ? clause.emitted : `${clause.emitted} as ${safeExportedName(clause.exported)}`

const namespaceImportBlock = (name: string, clauses: ReadonlyArray<NamespaceExportClause>): string => {
  const lines = clauses.map((clause, index) => `        ${namespaceClauseText(clause)}${index === clauses.length - 1 ? '' : ','}`)
  return [
    `declare namespace ${name} {`,
    '    export {',
    ...lines,
    '    }',
    '}',
  ].join('\n')
}

type LocalResolvedSymbol = Extract<ResolvedSymbol, { readonly kind: 'local' }>
type ExternalResolvedSymbol = Extract<ResolvedSymbol, { readonly kind: 'external' }>
type NamespaceResolvedSymbol = Extract<ResolvedSymbol, { readonly kind: 'namespace' }>

type RenderedDeclaration = { readonly text: string; readonly imports: ReadonlyArray<ReportSourceImport> }

type EntryBuild = {
  readonly context: RenderContext
  readonly declarationFile: string
  readonly blocks: Map<string, ReadonlyArray<ReportSourceBlock>>
  readonly importMap: Map<string, ReportSourceImport>
  readonly usedNames: Set<string>
  readonly namespaceStack: Set<string>
}

const importKeyOf = (entry: ReportSourceImport): string =>
  `${entry.module}\u0000${entry.local}\u0000${entry.imported}`

const mergesExistingImport = (existing: ReportSourceImport, entry: ReportSourceImport): boolean =>
  [existing.typeOnly, !entry.typeOnly].every(Boolean)

const mergeImport = (importMap: Map<string, ReportSourceImport>, entry: ReportSourceImport): void => {
  const key = importKeyOf(entry)
  const existing = importMap.get(key)
  if (existing === undefined) importMap.set(key, entry)
  else mergeExistingImportEntry(importMap, key, existing, entry)
}

const mergeExistingImportEntry = (
  importMap: Map<string, ReportSourceImport>,
  key: string,
  existing: ReportSourceImport,
  entry: ReportSourceImport,
): void => {
  if (mergesExistingImport(existing, entry)) importMap.set(key, { ...existing, typeOnly: false })
}

const addImports = (build: EntryBuild, imports: ReadonlyArray<ReportSourceImport>): void => {
  imports.forEach((entry) => mergeImport(build.importMap, entry))
}

const renderedEntryOf = (result: RenderedDeclaration | undefined): ReadonlyArray<RenderedDeclaration> =>
  result === undefined ? [] : [result]

const isVariableDeclarationEntry = (declaration: Declaration): boolean => declaration.declared.kind === 'variable'

const firstVariableOnly = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<Declaration> => {
  const firstVariableIndex = declarations.findIndex(isVariableDeclarationEntry)
  return declarations.filter((declaration, index) => !isVariableDeclarationEntry(declaration) || index === firstVariableIndex)
}

const renderedDeclarationsOf = (
  context: RenderContext,
  file: string,
  declarations: ReadonlyArray<Declaration>,
  options: RootDeclarationOptions,
): ReadonlyArray<RenderedDeclaration> =>
  firstVariableOnly(declarations).flatMap((declaration) => renderedEntryOf(renderRootDeclaration(context, file, declaration, options)))

const localOptionsOf = (name: string, symbolName: string, suppressExport: boolean): RootDeclarationOptions => ({
  exportName: name,
  suppressExport,
  ...(symbolName === name ? {} : { renameFrom: symbolName }),
})

const renderLocal = (
  build: EntryBuild,
  name: string,
  symbol: LocalResolvedSymbol,
  suppressExport: boolean,
): ReadonlyArray<ReportSourceBlock> => {
  const rendered = renderedDeclarationsOf(
    build.context,
    symbol.file,
    symbol.declarations,
    localOptionsOf(name, symbol.name, suppressExport),
  )
  rendered.forEach((result) => addImports(build, result.imports))
  return rendered.map((result) => ({ name, text: result.text }))
}

const recordRenderedBlock = (build: EntryBuild, name: string, rendered: ReadonlyArray<ReportSourceBlock>): void => {
  build.blocks.set(name, rendered)
}

const renderDefaultLocal = (build: EntryBuild, name: string, resolved: LocalResolvedSymbol): void => {
  const localName = resolved.name
  const rendered = renderedDeclarationsOf(build.context, resolved.file, resolved.declarations, {
    exportName: localName,
    suppressExport: true,
  })
  if (rendered.length === 0) return
  rendered.forEach((result) => addImports(build, result.imports))
  const text = rendered.map((result) => result.text).join('\n')
  recordRenderedBlock(build, name, [{ name, text: `${text}\nexport default ${localName};` }])
}

const renderLocalSymbol = (build: EntryBuild, name: string, resolved: LocalResolvedSymbol): void => {
  if (name === 'default') renderDefaultLocal(build, name, resolved)
  else recordRenderedBlock(build, name, renderLocal(build, name, resolved, false))
}

const externalImportOfSymbol = (name: string, resolved: ExternalResolvedSymbol): ReportSourceImport => ({
  local: name,
  imported: resolved.imported,
  module: resolved.module,
  kind: resolved.imported === '*' ? 'namespace' : 'named',
  typeOnly: false,
})

const renderExternalSymbol = (build: EntryBuild, name: string, resolved: ExternalResolvedSymbol): void => {
  recordRenderedBlock(build, name, [{ name, text: `export { ${name} }` }])
  addImports(build, [externalImportOfSymbol(name, resolved)])
}

const namespaceEmitNameOf = (build: EntryBuild, resolved: ResolvedSymbol, member: string): string => {
  const precomputed = build.context.canonical.namespaceEmitted.get(resolvedSymbolKeyOf(resolved))
  return precomputed ?? uniqueNameFrom(build.usedNames, member)
}

const renderLocalNamespaceMember = (
  build: EntryBuild,
  emitted: string,
  resolvedMember: LocalResolvedSymbol,
): boolean => {
  const rendered = renderLocal(build, emitted, resolvedMember, true)
  if (rendered.length === 0) return false
  recordRenderedBlock(build, emitted, rendered)
  return true
}

const renderNamespaceMember = (build: EntryBuild, emitted: string, resolvedMember: ResolvedSymbol): boolean =>
  Match.value(resolvedMember).pipe(
    Match.when({ kind: 'local' }, (local) => renderLocalNamespaceMember(build, emitted, local)),
    Match.when({ kind: 'external' }, (external) => {
      renderExternalSymbol(build, emitted, external)
      return true
    }),
    Match.when({ kind: 'namespace' }, (namespace) => {
      if (build.namespaceStack.has(namespace.file)) return false
      renderNamespaceSymbol(build, emitted, namespace)
      return true
    }),
    Match.exhaustive,
  )

const existingNamespaceClauseOf = (
  build: EntryBuild,
  emitted: string,
  member: string,
): NamespaceExportClause | undefined =>
  build.blocks.has(emitted) ? { emitted, exported: member } : undefined

const renderNamespaceClauseOf = (
  build: EntryBuild,
  emitted: string,
  resolvedMember: ResolvedSymbol,
  member: string,
): NamespaceExportClause | undefined => {
  build.usedNames.add(emitted)
  return renderNamespaceMember(build, emitted, resolvedMember) ? { emitted, exported: member } : undefined
}

const addNamespaceMember = (
  build: EntryBuild,
  target: string,
  member: string,
): NamespaceExportClause | undefined =>
  Option.match(exportedSymbol(build.context.graph, target, member), {
    onNone: () => undefined,
    onSome: (resolvedMember) => {
      const emitted = namespaceEmitNameOf(build, resolvedMember, member)
      return Option.getOrElse(
        Option.fromNullishOr(existingNamespaceClauseOf(build, emitted, member)),
        () => renderNamespaceClauseOf(build, emitted, resolvedMember, member),
      )
    },
  })

const namespaceMemberClausesOf = (
  build: EntryBuild,
  resolved: NamespaceResolvedSymbol,
): ReadonlyArray<NamespaceExportClause> => {
  const target = resolved.file
  const memberNames = sourceOrderedExportNames(build.context.graph, target).filter((member) => member !== 'default')
  return memberNames.flatMap((member) => {
    const clause = addNamespaceMember(build, target, member)
    return clause === undefined ? [] : [clause]
  })
}

const renderNamespaceSymbol = (build: EntryBuild, name: string, resolved: NamespaceResolvedSymbol): void => {
  build.namespaceStack.add(resolved.file)
  const clauses = namespaceMemberClausesOf(build, resolved)
  build.namespaceStack.delete(resolved.file)
  recordRenderedBlock(build, name, [{ name, text: namespaceImportBlock(name, clauses) }])
}

const renderResolvedSymbol = (build: EntryBuild, name: string, resolved: ResolvedSymbol): void =>
  Match.value(resolved).pipe(
    Match.when({ kind: 'local' }, (local) => renderLocalSymbol(build, name, local)),
    Match.when({ kind: 'external' }, (external) => renderExternalSymbol(build, name, external)),
    Match.when({ kind: 'namespace' }, (namespace) => renderNamespaceSymbol(build, name, namespace)),
    Match.exhaustive,
  )

const processEntryExport = (build: EntryBuild, name: string): void => {
  Option.match(exportedSymbol(build.context.graph, build.declarationFile, name), {
    onNone: () => undefined,
    onSome: (resolved) => renderResolvedSymbol(build, name, resolved),
  })
}

const compareExportNames = (left: string, right: string): number =>
  compareKeyText(sortKeyIgnoringUnderscore(left), sortKeyIgnoringUnderscore(right))

const sortedEntryExports = (entryExports: ReadonlyArray<string>): ReadonlyArray<string> =>
  entryExports.slice().sort(compareExportNames)

const addForgottenExport = (
  build: EntryBuild,
  exportedSet: ReadonlySet<string>,
  name: string,
  declarations: ReadonlyArray<Declaration>,
): void => {
  if ([exportedSet.has(name), build.blocks.has(name)].some(Boolean)) return
  const rendered = renderedDeclarationsOf(build.context, build.declarationFile, declarations, { exportName: name })
  rendered.forEach((result) => addImports(build, result.imports))
  recordForgottenBlocks(build, name, rendered)
}

const recordForgottenBlocks = (build: EntryBuild, name: string, rendered: ReadonlyArray<RenderedDeclaration>): void => {
  if (rendered.length > 0) recordRenderedBlock(build, name, rendered.map((result) => ({ name, text: result.text })))
}

const addForgottenExportsWhenEnabled = (
  build: EntryBuild,
  entryExports: ReadonlyArray<string>,
): void => {
  if (!build.context.includeForgottenExports) return
  const exportedSet = new Set(entryExports)
  const scope = Option.getOrThrow(scopeOf(build.context.graph, build.declarationFile))
  HashMap.toEntries(scope.declarations).forEach(([name, declarations]) => addForgottenExport(build, exportedSet, name, declarations))
}

const sourceEntryContents = (
  context: RenderContext,
  declarationFile: string,
): { readonly blocks: ReadonlyMap<string, ReadonlyArray<ReportSourceBlock>>; readonly imports: ReadonlyArray<ReportSourceImport> } => {
  const entryExports = exportedNames(context.graph, declarationFile)
  const build: EntryBuild = {
    context,
    declarationFile,
    blocks: new Map(),
    importMap: new Map(),
    usedNames: new Set(entryExports),
    namespaceStack: new Set(),
  }
  sortedEntryExports(entryExports).forEach((name) => processEntryExport(build, name))
  addForgottenExportsWhenEnabled(build, entryExports)
  return { blocks: build.blocks, imports: [...build.importMap.values()] }
}

export const sourceBlocksOf = (
  entries: ReadonlyArray<ReportSourceEntry>,
): ReadonlyMap<string, ReadonlyMap<string, ReadonlyArray<ReportSourceBlock>>> =>
  new Map(entries.map((entry) => [entry.path, entry.blocks] as const))

const PACKAGE_DOCUMENTATION_TAG = /@packageDocumentation/i

const firstTokenStart = (scope: FileScope): number => {
  const first = scope.program.body[0]
  return first === undefined ? scope.text.length : first.start
}

const docCommentPrefix = /^\s*\/\*\*/

const commentBodyOf = (scope: FileScope, comment: Comment): string => scope.text.slice(comment.start, comment.end)

const isDocBlockComment = (body: string): boolean => docCommentPrefix.test(body)

const firstDocBlockComment = (scope: FileScope): Comment | undefined => {
  const firstToken = firstTokenStart(scope)
  const leading = scope.comments
    .filter((comment) => comment.start >= 0 && comment.end <= firstToken)
    .slice()
    .sort((left, right) => left.start - right.start)
  return leading.find((comment) => isDocBlockComment(commentBodyOf(scope, comment)))
}

const packageDocumentationInScope = (scope: FileScope): boolean => {
  const comment = firstDocBlockComment(scope)
  return comment === undefined ? false : PACKAGE_DOCUMENTATION_TAG.test(commentBodyOf(scope, comment))
}

export const packageDocumentationOf = (declarationFile: string) => (graph: DeclarationGraph): boolean =>
  Option.match(scopeOf(graph, declarationFile), {
    onNone: () => false,
    onSome: packageDocumentationInScope,
  })

export const reportSourceEntries = (request: ReportSourceRequest): ReadonlyArray<ReportSourceEntry> =>
  request.graph.entryPoints.map((entry) => {
    const context: RenderContext = {
      graph: request.graph,
      tsdocConfiguration: request.tsdocConfiguration,
      warnings: request.warnings,
      tagsToReport: request.tagsToReport,
      variant: request.variant,
      includeForgottenExports: request.includeForgottenExports === true,
      canonical: canonicalForEntry(request.graph, entry.declarationFile),
      replacementsMemo: new Map(),
    }
    const contents = sourceEntryContents(context, entry.declarationFile)
    return { path: entry.exportPath, blocks: contents.blocks, imports: contents.imports }
  })
