import { PlainTextEmitter, StandardTags, TSDocParser, type DocComment, type DocInheritDocTag } from '@microsoft/tsdoc'
import { Match } from 'effect'
import type { DeclarationKind, DocInfo, ReleaseTag } from './model.js'

const parser = new TSDocParser()
const PRIVATE_REMARKS_TAG = /@privateRemarks\b/

export const publicCommentOf = (comment: string | undefined): string | undefined => {
  if (comment === undefined || !PRIVATE_REMARKS_TAG.test(comment)) return comment
  const docComment = parser.parseString(comment).docComment
  if (docComment.privateRemarks === undefined) return comment
  docComment.privateRemarks = undefined
  return docComment.emitAsTsdoc().replace(/\n$/, '')
}

export type ParsedDoc = {
  readonly declaredReleaseTag: ReleaseTag
  readonly documented: boolean
  readonly deprecated: boolean
  readonly sealed: boolean
  readonly virtual: boolean
  readonly override: boolean
  readonly eventProperty: boolean
  readonly customTags: ReadonlyArray<string>
}
export type ParseDocRequest = { readonly commentText: string | undefined; readonly kind: DeclarationKind; readonly packageName: string }
export type EffectiveDocRequest = { readonly parsed: ParsedDoc; readonly parentTag: ReleaseTag | undefined }

const STANDARD_TAGS: ReadonlySet<string> = new Set([
  StandardTags.public.tagName, StandardTags.beta.tagName, StandardTags.alpha.tagName, StandardTags.internal.tagName,
  StandardTags.sealed.tagName, StandardTags.virtual.tagName, StandardTags.override.tagName, StandardTags.eventProperty.tagName,
  StandardTags.deprecated.tagName, StandardTags.remarks.tagName, StandardTags.privateRemarks.tagName, StandardTags.see.tagName,
  StandardTags.returns.tagName, StandardTags.packageDocumentation.tagName, StandardTags.experimental.tagName, StandardTags.readonly.tagName,
])

const releaseTagOf = (comment: DocComment): ReleaseTag => {
  const modifiers = comment.modifierTagSet
  return Match.value(true).pipe(
    Match.when(() => modifiers.isPublic(), () => 'public' as const),
    Match.when(() => modifiers.isBeta(), () => 'beta' as const),
    Match.when(() => modifiers.isAlpha(), () => 'alpha' as const),
    Match.when(() => modifiers.isInternal(), () => 'internal' as const),
    Match.orElse(() => 'none' as const),
  )
}

const customTagsOf = (comment: DocComment): ReadonlyArray<string> => {
  const tags = [...comment.modifierTagSet.nodes.map((node) => node.tagName), ...comment.customBlocks.map((block) => block.blockTag.tagName)]
  return tags.filter((tag) => !STANDARD_TAGS.has(tag))
}

const inheritPackageName = (inherit: DocInheritDocTag): string | undefined =>
  inherit.declarationReference === undefined ? undefined : inherit.declarationReference.packageName
const documentedByNonNullInherit = (inherit: DocInheritDocTag, packageName: string): boolean => {
  const packageNameOf = inheritPackageName(inherit)
  return packageNameOf !== undefined && packageNameOf !== packageName
}
const documentedByInherit = (inherit: DocInheritDocTag | undefined, packageName: string): boolean =>
  inherit === undefined ? false : documentedByNonNullInherit(inherit, packageName)
const documentedBySummary = (comment: DocComment): boolean => PlainTextEmitter.hasAnyTextContent(comment.summarySection, 10)
const documentedNonConstructor = (comment: DocComment, packageName: string): boolean =>
  documentedBySummary(comment) || documentedByInherit(comment.inheritDocTag, packageName)
const documentedOf = (comment: DocComment, kind: DeclarationKind, packageName: string): boolean =>
  kind === 'constructor' || documentedNonConstructor(comment, packageName)

const emptyDoc = (kind: DeclarationKind): ParsedDoc => ({
  declaredReleaseTag: 'none', documented: kind === 'constructor', deprecated: false, sealed: false,
  virtual: false, override: false, eventProperty: false, customTags: [],
})

const parsedDocOf = (comment: DocComment, kind: DeclarationKind, packageName: string): ParsedDoc => {
  const modifiers = comment.modifierTagSet
  return {
    declaredReleaseTag: releaseTagOf(comment), documented: documentedOf(comment, kind, packageName),
    deprecated: comment.deprecatedBlock !== undefined, sealed: modifiers.isSealed(), virtual: modifiers.isVirtual(),
    override: modifiers.isOverride(), eventProperty: modifiers.isEventProperty(), customTags: customTagsOf(comment),
  }
}

export const parseDoc = (request: ParseDocRequest): ParsedDoc => {
  if (request.commentText === undefined) return emptyDoc(request.kind)
  return parsedDocOf(parser.parseString(request.commentText).docComment, request.kind, request.packageName)
}

const parentTagOrNone = (parentTag: ReleaseTag | undefined): ReleaseTag => parentTag ?? 'none'
const inheritedTagOf = (parsed: ParsedDoc, parentTag: ReleaseTag | undefined): ReleaseTag =>
  parsed.declaredReleaseTag === 'none' ? parentTagOrNone(parentTag) : parsed.declaredReleaseTag
const effectiveTagOf = (inherited: ReleaseTag): ReleaseTag => (inherited === 'none' ? 'public' : inherited)
const sameAsParent = (parentTag: ReleaseTag | undefined, effective: ReleaseTag): boolean =>
  parentTag !== undefined && parentTag === effective

export const effectiveDoc = (request: EffectiveDocRequest): DocInfo => {
  const effectiveReleaseTag = effectiveTagOf(inheritedTagOf(request.parsed, request.parentTag))
  return {
    releaseTag: request.parsed.declaredReleaseTag, effectiveReleaseTag,
    releaseTagSameAsParent: sameAsParent(request.parentTag, effectiveReleaseTag), documented: request.parsed.documented,
    deprecated: request.parsed.deprecated, sealed: request.parsed.sealed, virtual: request.parsed.virtual,
    override: request.parsed.override, eventProperty: request.parsed.eventProperty, customTags: request.parsed.customTags,
  }
}
