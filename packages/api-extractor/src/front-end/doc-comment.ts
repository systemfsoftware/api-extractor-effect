import {
  type DocBlock,
  type DocDeclarationReference,
  type DocComment as ParsedDocComment,
  type DocNode,
  DocCodeSpan,
  DocFencedCode,
  DocLinkTag,
  DocParagraph,
  DocPlainText,
  type DocSection,
  PlainTextEmitter,
  type StandardModifierTagSet,
  TSDocConfiguration,
  TSDocEmitter,
  TSDocParser,
  TSDocTagDefinition,
  TSDocTagSyntaxKind,
  StringBuilder,
} from '@microsoft/tsdoc'
import { Array as Arr, Function as Fn, HashMap, Match, Option, Predicate } from 'effect'
import type { Comment } from 'oxc-parser'
import type { DocComment, DocParam, ReleaseTag } from '../model/doc-comment.schema.js'
import type { TypeContext } from './canonical-type-text.js'
import type { FileScope } from './declaration-graph.js'

const configuration: TSDocConfiguration = new TSDocConfiguration()

configuration.addTagDefinition(new TSDocTagDefinition({ tagName: '@preapproved', syntaxKind: TSDocTagSyntaxKind.ModifierTag }))

const parser: TSDocParser = new TSDocParser(configuration)

const configuredParsers = new WeakMap<TSDocConfiguration, TSDocParser>()

export const renderDocCommentOf: {
  (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): string
  (tsdocConfiguration: TSDocConfiguration | undefined): (comment: string) => string
} = Fn.dual(2, (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): string => {
  const parsed = parserOf(tsdocConfiguration).parseString(docCommentText(comment)).docComment
  const output = new StringBuilder()
  new TSDocEmitter().renderComment(output, parsed)
  return output.toString()
})

const parserOf = (specific?: TSDocConfiguration): TSDocParser =>
  specific === undefined
    ? parser
    : Option.getOrElse(Option.fromNullishOr(configuredParsers.get(specific)), () => {
        const created = new TSDocParser(specific)
        configuredParsers.set(specific, created)
        return created
      })

const docCommentText = (comment: string): string => `/*${comment}*/`

const releaseTagIn = (tags: StandardModifierTagSet): Option.Option<ReleaseTag> =>
  Match.value(tags).pipe(
    Match.when((candidate) => candidate.isPublic(), () => Option.some<ReleaseTag>('public')),
    Match.when((candidate) => candidate.isBeta(), () => Option.some<ReleaseTag>('beta')),
    Match.when((candidate) => candidate.isAlpha(), () => Option.some<ReleaseTag>('alpha')),
    Match.when((candidate) => candidate.isInternal(), () => Option.some<ReleaseTag>('internal')),
    Match.orElse(() => Option.none<ReleaseTag>()),
  )

const releaseTagOfWith = (comment: string, tsdocConfiguration?: TSDocConfiguration): Option.Option<ReleaseTag> =>
  releaseTagIn(parserOf(tsdocConfiguration).parseString(docCommentText(comment)).docComment.modifierTagSet)

export const releaseTagOf = (comment: string): Option.Option<ReleaseTag> => releaseTagOfWith(comment)

export type ReportCommentMeta = {
  readonly declaredReleaseTag: ReleaseTag
  readonly documentedBySummary: boolean
  readonly inheritDocReference?: string
  readonly deprecated: boolean
  readonly sealed: boolean
  readonly virtual: boolean
  readonly override: boolean
  readonly eventProperty: boolean
}

export const reportCommentMetaOf = (tsdocConfiguration?: TSDocConfiguration) => (comment: string): ReportCommentMeta => {
  const parsed = parserOf(tsdocConfiguration).parseString(docCommentText(comment)).docComment
  const modifierTagSet = parsed.modifierTagSet
  const inheritDocReference = Option.getOrNull(
    Option.map(Option.fromNullishOr(parsed.inheritDocTag), inheritDocReferenceText),
  )
  return {
    declaredReleaseTag: Option.getOrElse(releaseTagIn(modifierTagSet), (): ReleaseTag => 'none'),
    documentedBySummary: PlainTextEmitter.hasAnyTextContent(parsed.summarySection, 10),
    ...(inheritDocReference === null ? {} : { inheritDocReference }),
    deprecated: parsed.deprecatedBlock !== undefined,
    sealed: modifierTagSet.isSealed(),
    virtual: modifierTagSet.isVirtual(),
    override: modifierTagSet.isOverride(),
    eventProperty: modifierTagSet.isEventProperty(),
  }
}

export type ItemMeta = { readonly releaseTag: ReleaseTag; readonly docs?: DocComment }

export const UNTAGGED: ItemMeta = { releaseTag: 'none' }

export const isDocComment = (comment: Comment): boolean => comment.type === 'Block' && comment.value.startsWith('*')

const metaOfComment = (configuration?: TSDocConfiguration) => (comment: { readonly value: string }): ItemMeta => ({
  releaseTag: Option.getOrElse(releaseTagOfWith(comment.value, configuration), (): ReleaseTag => 'none'),
  docs: parseDocCommentWith(comment.value, configuration),
})

export const metaAt = (context: TypeContext) => (statementStart: number): ItemMeta =>
  Option.match(Option.flatMap(HashMap.get(context.graph.files, context.file), (scope) => leadingCommentOf(scope, statementStart)), {
    onNone: () => UNTAGGED,
    onSome: metaOfComment(context.tsdocConfiguration),
  })

const laterEnd = (end: number, candidate: number): number => Math.max(end, candidate)

const endWithin = (statementStart: number) => (end: number, statement: { readonly end: number }): number =>
  statement.end <= statementStart ? laterEnd(end, statement.end) : end

const precedingEndOf = (scope: FileScope, statementStart: number): number =>
  Arr.reduce(scope.program.body, 0, endWithin(statementStart))

const isBetween = (floor: number, ceiling: number) => (comment: Comment): boolean => comment.start >= floor && comment.end <= ceiling

const directlyBefore = (scope: FileScope, statementStart: number) => (comment: Comment): boolean =>
  /^\s*$/.test(scope.text.slice(comment.end, statementStart))

const leadingPredicateOf = (scope: FileScope, statementStart: number) =>
  Predicate.and(
    Predicate.and(isDocComment, isBetween(precedingEndOf(scope, statementStart), statementStart)),
    directlyBefore(scope, statementStart),
  )

const leadingCommentOf = (scope: FileScope, statementStart: number): Option.Option<Comment> =>
  Arr.findLast(scope.comments, leadingPredicateOf(scope, statementStart))

const urlOrEmpty = (tag: DocLinkTag): string => tag.urlDestination ?? ''

const destinationOf = (tag: DocLinkTag): string =>
  tag.codeDestination === undefined ? urlOrEmpty(tag) : tag.codeDestination.emitAsTsdoc()

const linkTextOf = (tag: DocLinkTag): string => Option.getOrElse(Option.fromNullishOr(tag.linkText), () => destinationOf(tag))

const codeDestinationOf = (tag: DocLinkTag): Option.Option<DocDeclarationReference> => Option.fromNullishOr(tag.codeDestination)

const LEAF_READERS: ReadonlyArray<(node: DocNode) => string | undefined> = [
  (node) => (node instanceof DocPlainText ? node.text : undefined),
  (node) => (node instanceof DocCodeSpan ? node.code : undefined),
  (node) => (node instanceof DocFencedCode ? node.code : undefined),
  (node) => (node instanceof DocLinkTag ? linkTextOf(node) : undefined),
]

const leafTextOf = (node: DocNode): Option.Option<string> => Option.firstSomeOf(LEAF_READERS.map((read) => Option.fromNullishOr(read(node))))

const nodeText = (node: DocNode): string =>
  Option.getOrElse(leafTextOf(node), () => node.getChildNodes().map(nodeText).join(''))

const paragraphText = (node: DocNode): ReadonlyArray<string> => (node instanceof DocParagraph ? [nodeText(node).trim()] : [])

const nonEmpty = (text: string): boolean => text !== ''

const inlineText = (nodes: ReadonlyArray<DocNode>): string => nodes.map(nodeText).join('').trim()

const singleParagraph = (nodes: ReadonlyArray<DocNode>): ReadonlyArray<string> => {
  const text = inlineText(nodes)
  return text === '' ? [] : [text]
}

const paragraphsOfNodes = (nodes: ReadonlyArray<DocNode>): ReadonlyArray<string> => {
  const paragraphs = Arr.filter(nodes.flatMap(paragraphText), nonEmpty)
  return paragraphs.length > 0 ? paragraphs : singleParagraph(nodes)
}

const paragraphsOf = (section: DocSection | undefined): ReadonlyArray<string> => (section === undefined ? [] : paragraphsOfNodes(section.nodes))

const paragraphsOfBlock = (block: DocBlock | undefined): ReadonlyArray<string> => (block === undefined ? [] : paragraphsOfNodes(block.content.nodes))

const paramOfBlock = (block: { readonly parameterName: string; readonly content: DocSection }): DocParam => ({
  name: block.parameterName,
  text: paragraphsOf(block.content).join('\n\n'),
})

export type DocCommentIssue = {
  readonly messageId: string
  readonly text: string
  readonly pos: number
}

export const docCommentIssuesOf: {
  (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): ReadonlyArray<DocCommentIssue>
  (tsdocConfiguration: TSDocConfiguration | undefined): (comment: string) => ReadonlyArray<DocCommentIssue>
} = Fn.dual(2, (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): ReadonlyArray<DocCommentIssue> =>
  parserOf(tsdocConfiguration)
    .parseString(docCommentText(comment))
    .log.messages.map((message) => ({
      messageId: message.messageId,
      text: message.unformattedText,
      pos: message.textRange.pos,
    })))

const parseDocCommentWith = (comment: string, tsdocConfiguration?: TSDocConfiguration): DocComment => {
  const parsed = parserOf(tsdocConfiguration).parseString(docCommentText(comment)).docComment
  return {
    summary: paragraphsOf(parsed.summarySection),
    remarks: paragraphsOfBlock(parsed.remarksBlock),
    params: parsed.params.blocks.map((block) => paramOfBlock(block)),
    returns: paragraphsOfBlock(parsed.returnsBlock),
    deprecated: paragraphsOfBlock(parsed.deprecatedBlock),
  }
}

export const parseDocComment = (comment: string): DocComment => parseDocCommentWith(comment)

const inheritDocReferenceText = (tag: { readonly declarationReference?: { emitAsTsdoc(): string } | undefined }): string =>
  Option.getOrElse(
    Option.map(Option.fromNullishOr(tag.declarationReference), (reference) => reference.emitAsTsdoc()),
    () => '',
  )

export const inheritDocReferenceOf: {
  (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): Option.Option<string>
  (tsdocConfiguration: TSDocConfiguration | undefined): (comment: string) => Option.Option<string>
} = Fn.dual(2, (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): Option.Option<string> =>
  Option.map(
    Option.fromNullishOr(parserOf(tsdocConfiguration).parseString(docCommentText(comment)).docComment.inheritDocTag),
    inheritDocReferenceText,
  ),
)

const MINIMUM_DOCUMENTATION_CHARACTERS = 10

export const commentIsDocumented: {
  (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): boolean
  (tsdocConfiguration: TSDocConfiguration | undefined): (comment: string) => boolean
} = Fn.dual(2, (comment: string, tsdocConfiguration: TSDocConfiguration | undefined): boolean => {
  const parsed = parserOf(tsdocConfiguration).parseString(docCommentText(comment)).docComment
  return PlainTextEmitter.hasAnyTextContent(parsed.summarySection, MINIMUM_DOCUMENTATION_CHARACTERS) || parsed.inheritDocTag !== undefined
})

export type CustomBlock = { readonly tagName: string; readonly text: string }

const customBlocksOfWith = (comment: string, tsdocConfiguration?: TSDocConfiguration): ReadonlyArray<CustomBlock> =>
  parserOf(tsdocConfiguration)
    .parseString(docCommentText(comment))
    .docComment.customBlocks.map((block) => ({
      tagName: block.blockTag.tagNameWithUpperCase,
      text: paragraphsOf(block.content).join('\n\n'),
    }))

export const customBlocksOf = (comment: string): ReadonlyArray<CustomBlock> => customBlocksOfWith(comment)

const pushLinkOf = (node: DocNode, found: Array<string>): void => {
  if (node instanceof DocLinkTag) {
    Option.map(codeDestinationOf(node), (destination) => found.push(destination.emitAsTsdoc()))
  }
}

const collectLinks = (node: DocNode, found: Array<string>): void => {
  pushLinkOf(node, found)
  node.getChildNodes().forEach((child) => collectLinks(child, found))
}

const nodesOfBlock = (block: DocBlock | undefined): ReadonlyArray<DocNode> => (block === undefined ? [] : block.content.nodes)

const sectionNodesOf = (parsed: ParsedDocComment): ReadonlyArray<DocNode> => [
  ...parsed.summarySection.nodes,
  ...nodesOfBlock(parsed.remarksBlock),
  ...parsed.params.blocks.flatMap((block) => block.content.nodes),
  ...nodesOfBlock(parsed.returnsBlock),
  ...nodesOfBlock(parsed.deprecatedBlock),
  ...parsed.customBlocks.flatMap((block) => block.content.nodes),
]

export const linksOf = (comment: string): ReadonlyArray<string> => {
  const found: Array<string> = []
  sectionNodesOf(parserOf().parseString(docCommentText(comment)).docComment).forEach((node) => collectLinks(node, found))
  return found
}
