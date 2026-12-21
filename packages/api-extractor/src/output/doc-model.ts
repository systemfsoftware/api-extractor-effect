import { Match, Option } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.js'
import type { ApiItem, ApiModel, EntryPoint } from '../model/api-model.schema.js'
import type { Member, Parameter, Signature, TypeParameter } from '../model/type-expr.schema.js'
import { sortByKey, sortByName } from '../model/member-order.js'
import type { DocModelSource } from '../front-end/doc-model-source.js'
import { ENGINE } from '../version.js'
import { typeText } from './api-report.js'

export type DocModelRequest = {
  readonly model: ApiModel
  readonly source?: DocModelSource
  readonly releaseTagsToTrim?: ReadonlyArray<string>
  readonly projectFolderUrl?: string
  readonly tsdocConfig?: Json
  readonly enumMemberOrder?: 'by-name' | 'preserve'
  readonly testMode?: boolean
}

type JsonRecord = { [key: string]: Json }

const SCHEMA_VERSION = 1011
const OLDEST_FORWARDS_COMPATIBLE = 1001
const TOOL_PACKAGE = '@systemfsoftware/api-extractor'

const RELEASE_TAG_NAMES: Readonly<Record<string, string>> = { none: 'None', internal: 'Internal', alpha: 'Alpha', beta: 'Beta', public: 'Public' }

const definedEntry = ([key, value]: readonly [string, Json | undefined]): JsonRecord =>
  Option.getOrElse(Option.map(Option.fromNullishOr(value), (present) => ({ [key]: present })), () => ({}))

const jsonObject = (fields: Readonly<Record<string, Json | undefined>>): JsonRecord =>
  Object.entries(fields).reduce<JsonRecord>((kept, entry) => Object.assign(kept, definedEntry(entry)), {})

const releaseNameOf = (tag?: string): string =>
  Option.getOrElse(Option.fromNullishOr(RELEASE_TAG_NAMES[tag ?? 'none']), () => 'None')

const tokenOf = (value: string): Json[] => [{ kind: 'Content', text: value }]

const tokenRangeOf = (): Json => ({ startIndex: 0, endIndex: 1 })

const docCommentField = (item: { readonly docs?: { readonly summary: ReadonlyArray<string> } }): JsonRecord =>
  item.docs === undefined ? {} : { docComment: item.docs.summary.join('\n\n') }

const summaryTextOf = (docs: { readonly summary: ReadonlyArray<string> }): string => docs.summary.join('\n\n')

const itemBaseJson = (item: ApiItem, kind: string): JsonRecord => ({
  kind,
  canonicalReference: item.canonicalReference ?? '',
  releaseTag: releaseNameOf(item.releaseTag),
  ...docCommentField(item),
})

const parameterJson = (parameter: Parameter): Json =>
  jsonObject({
    parameterName: parameter.name,
    parameterTypeTokenRange: tokenRangeOf(),
    isOptional: parameter.optional,
  })

const constraintRangeOf = (parameter: TypeParameter): Json | undefined => (parameter.constraint === undefined ? undefined : tokenRangeOf())

const defaultRangeOf = (parameter: TypeParameter): Json | undefined => (parameter.default === undefined ? undefined : tokenRangeOf())

const typeParameterJson = (parameter: TypeParameter): Json =>
  jsonObject({
    typeParameterName: parameter.name,
    constraintTokenRange: constraintRangeOf(parameter),
    defaultTypeTokenRange: defaultRangeOf(parameter),
  })

const signatureTextOf = (signature: Signature, name: string): string =>
  `${name}(${signature.parameters.map((parameter) => `${parameter.name}: ${typeText(parameter.type)}`).join(', ')}): ${typeText(signature.returns)}`

const signatureFieldsOf = (signature: Signature, overloadIndex: number, name: string): JsonRecord => ({
  name,
  overloadIndex,
  excerptTokens: tokenOf(signatureTextOf(signature, name)),
  typeParameters: signature.typeParameters.map(typeParameterJson),
  parameters: signature.parameters.map(parameterJson),
  returnTypeTokenRange: tokenRangeOf(),
})

const MEMBER_KINDS: Readonly<Record<'class' | 'interface', Readonly<Record<'call' | 'method' | 'property', string>>>> = {
  class: { call: 'CallSignature', method: 'Method', property: 'Property' },
  interface: { call: 'CallSignature', method: 'MethodSignature', property: 'PropertySignature' },
}

const memberKindOf = (member: Member, container: 'class' | 'interface'): string => MEMBER_KINDS[container][member.kind]

const memberBaseJson = (member: Member, container: 'class' | 'interface'): JsonRecord => ({
  kind: memberKindOf(member, container),
  canonicalReference: member.canonicalReference ?? '',
  releaseTag: releaseNameOf(member.releaseTag),
  ...docCommentField(member),
})

const propertyMemberJson = (member: Member & { readonly kind: 'property' }, container: 'class' | 'interface'): Json =>
  jsonObject({
    ...memberBaseJson(member, container),
    name: member.name,
    isOptional: member.optional,
    isReadonly: member.readonly,
    propertyTypeTokenRange: tokenRangeOf(),
    excerptTokens: tokenOf(`${member.name}${member.optional ? '?' : ''}: ${typeText(member.type)}`),
  })

const signaturesOf = (member: Member & { readonly kind: 'method' | 'call' }): ReadonlyArray<Signature> =>
  Match.value(member).pipe(
    Match.when({ kind: 'call' }, (call) => [call.signature]),
    Match.when({ kind: 'method' }, (method) => method.signatures),
    Match.exhaustive,
  )

const nameFieldOf = (member: Member & { readonly kind: 'method' | 'call' }): JsonRecord =>
  Match.value(member).pipe(
    Match.when({ kind: 'call' }, () => ({})),
    Match.when({ kind: 'method' }, (method) => ({ name: method.name })),
    Match.exhaustive,
  )

const memberNameOfCallable = (member: Member & { readonly kind: 'method' | 'call' }): string =>
  Match.value(member).pipe(
    Match.when({ kind: 'call' }, () => ''),
    Match.when({ kind: 'method' }, (method) => method.name),
    Match.exhaustive,
  )

const parameterFieldsOf = (first: Signature | undefined): JsonRecord => (first === undefined ? { parameters: [] } : { parameters: first.parameters.map(parameterJson) })

const callableExcerptOf = (member: Member & { readonly kind: 'method' | 'call' }, first: Signature | undefined): ReadonlyArray<Json> =>
  first === undefined ? tokenOf(memberNameOfCallable(member)) : tokenOf(signatureTextOf(first, memberNameOfCallable(member)))

const callableMemberJson = (member: Member & { readonly kind: 'method' | 'call' }, container: 'class' | 'interface') => (signature: Signature, index: number): Json =>
  jsonObject({
    ...memberBaseJson(member, container),
    ...nameFieldOf(member),
    overloadIndex: index + 1,
    ...parameterFieldsOf(signature),
    returnTypeTokenRange: tokenRangeOf(),
    excerptTokens: callableExcerptOf(member, signature),
  })

const callableMemberJsons = (member: Member & { readonly kind: 'method' | 'call' }, container: 'class' | 'interface'): ReadonlyArray<Json> =>
  signaturesOf(member).map((signature, index) => callableMemberJson(member, container)(signature, index))

const memberJsons = (member: Member, container: 'class' | 'interface'): ReadonlyArray<Json> =>
  Match.value(member).pipe(
    Match.when({ kind: 'property' }, (property) => [propertyMemberJson(property, container)]),
    Match.discriminators('kind')({
      method: (method) => callableMemberJsons(method, container),
      call: (call) => callableMemberJsons(call, container),
    }),
    Match.exhaustive,
  )

const enumMemberJson = (member: { readonly name: string; readonly releaseTag?: string; readonly docs?: NonNullable<ApiItem['docs']>; readonly canonicalReference?: string }): Json =>
  jsonObject({
    kind: 'EnumMember',
    name: member.name,
    canonicalReference: member.canonicalReference ?? '',
    releaseTag: releaseNameOf(member.releaseTag),
    ...docCommentField(member),
    excerptTokens: tokenOf(member.name),
  })

const memberSortName = (member: Member): string => ('name' in member ? member.name : '')

const classMembersJson = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'class' }): Json[] =>
  sortByKey(memberSortName)(item.members.filter(visibleMember(request))).flatMap((member) => memberJsons(member, 'class'))

const interfaceMembersJson = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'interface' }): Json[] =>
  sortByKey(memberSortName)(item.members.filter(visibleMember(request))).flatMap((member) => memberJsons(member, 'interface'))

const baseOfFunction = (item: ApiItem & { readonly kind: 'function' }) => (signature: Signature, index: number): Json =>
  jsonObject({ ...itemBaseJson(item, 'Function'), ...signatureFieldsOf(signature, index + 1, item.name) })

const functionJsons = (item: ApiItem & { readonly kind: 'function' }): ReadonlyArray<Json> =>
  item.signatures.length === 0
    ? [jsonObject({ ...itemBaseJson(item, 'Function'), name: item.name })]
    : item.signatures.map((signature, index) => baseOfFunction(item)(signature, index))

const variableJson = (item: ApiItem & { readonly kind: 'variable' }): Json =>
  jsonObject({
    ...itemBaseJson(item, 'Variable'),
    name: item.name,
    isReadonly: item.constant,
    variableTypeTokenRange: tokenRangeOf(),
    excerptTokens: tokenOf(`${item.constant ? 'const' : 'let'} ${item.name}: ${typeText(item.type)}`),
  })

const typeAliasJson = (item: ApiItem & { readonly kind: 'typeAlias' }): Json =>
  jsonObject({
    ...itemBaseJson(item, 'TypeAlias'),
    name: item.name,
    typeTokenRange: tokenRangeOf(),
    typeParameters: item.typeParameters.map(typeParameterJson),
    excerptTokens: tokenOf(`type ${item.name} = ${typeText(item.type)}`),
  })

const typeParametersJson = (parameters: ReadonlyArray<TypeParameter>): Json[] => parameters.map(typeParameterJson)

const interfaceJson = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'interface' }): Json =>
  jsonObject({
    ...itemBaseJson(item, 'Interface'),
    name: item.name,
    typeParameters: typeParametersJson(item.typeParameters),
    extendsTokenRanges: item.extends.map(() => tokenRangeOf()),
    members: interfaceMembersJson(request)(item),
    excerptTokens: tokenOf(`interface ${item.name}`),
  })

const classExtendsRange = (item: ApiItem & { readonly kind: 'class' }): JsonRecord =>
  item.extends.length === 0 ? {} : { extendsTokenRange: tokenRangeOf() }

const classJson = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'class' }): Json =>
  jsonObject({
    ...itemBaseJson(item, 'Class'),
    name: item.name,
    isAbstract: item.abstract,
    typeParameters: typeParametersJson(item.typeParameters),
    ...classExtendsRange(item),
    implementsTokenRanges: item.implements.map(() => tokenRangeOf()),
    members: classMembersJson(request)(item),
    excerptTokens: tokenOf(`class ${item.name}`),
  })

const orderedEnumMembers = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'enum' }) =>
  request.enumMemberOrder === 'by-name' ? sortByName(item.members) : item.members

const enumJson = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'enum' }): Json =>
  jsonObject({
    ...itemBaseJson(item, 'Enum'),
    name: item.name,
    excerptTokens: tokenOf(`enum ${item.name}`),
    preserveMemberOrder: request.enumMemberOrder !== 'by-name',
    members: orderedEnumMembers(request)(item).map(enumMemberJson),
  })

const itemJsons = (request: DocModelRequest) => (item: ApiItem): ReadonlyArray<Json> =>
  Match.value(item).pipe(
    Match.when({ kind: 'function' }, functionJsons),
    Match.when({ kind: 'variable' }, (present) => [variableJson(present)]),
    Match.when({ kind: 'typeAlias' }, (present) => [typeAliasJson(present)]),
    Match.when({ kind: 'interface' }, (present) => [interfaceJson(request)(present)]),
    Match.when({ kind: 'class' }, (present) => [classJson(request)(present)]),
    Match.when({ kind: 'enum' }, (present) => [enumJson(request)(present)]),
    Match.when({ kind: 'namespace' }, (present) => [namespaceJson(request)(present)]),
    Match.exhaustive,
  )

const namespaceJson = (request: DocModelRequest) => (item: ApiItem & { readonly kind: 'namespace' }): Json =>
  jsonObject({
    ...itemBaseJson(item, 'Namespace'),
    name: item.name,
    excerptTokens: tokenOf(`namespace ${item.name}`),
    members: sortByName(item.items.filter(visibleItem(request))).flatMap(itemJsons(request)),
  })

const tagIsListed = (request: DocModelRequest) => (tag: string): boolean => (request.releaseTagsToTrim ?? []).includes(tag)

const trimmedTag = (request: DocModelRequest) => (tag?: string): boolean =>
  Option.getOrElse(Option.map(Option.fromNullishOr(tag), (present) => tagIsListed(request)(`@${present}`)), () => false)

const visibleItem = (request: DocModelRequest) => (item: ApiItem): boolean => !trimmedTag(request)(item.releaseTag)

const visibleMember = (request: DocModelRequest) => (member: { readonly releaseTag?: string }): boolean => !trimmedTag(request)(member.releaseTag)

const entryPointJson = (request: DocModelRequest) => (entry: EntryPoint): Json =>
  jsonObject({
    kind: 'EntryPoint',
    canonicalReference: `${request.model.package.name}!`,
    name: '',
    members: sortByName(entry.items.filter(visibleItem(request))).flatMap(itemJsons(request)),
  })

const toolVersionOfEngine = (): string => ENGINE.replace(`${TOOL_PACKAGE}@`, '')

const defaultTsdocConfig = (): JsonRecord => ({
  $schema: 'https://developer.microsoft.com/json-schemas/tsdoc/v0/tsdoc.schema.json',
  tagDefinitions: [],
})

const toolVersionFor = (request: DocModelRequest): string => (request.testMode === true ? '' : toolVersionOfEngine())

const tsdocConfigFor = (request: DocModelRequest): Json => request.tsdocConfig ?? defaultTsdocConfig()

const metadataJson = (request: DocModelRequest): Json =>
  jsonObject({
    toolPackage: TOOL_PACKAGE,
    toolVersion: toolVersionFor(request),
    schemaVersion: SCHEMA_VERSION,
    oldestForwardsCompatibleVersion: OLDEST_FORWARDS_COMPATIBLE,
    tsdocConfig: tsdocConfigFor(request),
  })

const projectUrlField = (request: DocModelRequest): JsonRecord => (request.projectFolderUrl === undefined ? {} : { projectFolderUrl: request.projectFolderUrl })

const RELEASE_NAME_TO_TAG: Readonly<Record<string, string>> = {
  None: '@none',
  Internal: '@internal',
  Alpha: '@alpha',
  Beta: '@beta',
  Public: '@public',
}

const isJsonArray = (value: Json | undefined): value is ReadonlyArray<Json> => Array.isArray(value)

const isNonNullObject = (value: Json): boolean => typeof value === 'object' && value !== null

const isJsonRecord = (value: Json): value is JsonRecord => isNonNullObject(value) && !isJsonArray(value)

const isTrimmedTagName = (trimmed: ReadonlySet<string>, tag: string): boolean =>
  trimmed.has(RELEASE_NAME_TO_TAG[tag] ?? '')

const trimmedReleaseTag = (trimmed: ReadonlySet<string>, value: JsonRecord): boolean => {
  const tag = value['releaseTag']
  return typeof tag === 'string' && isTrimmedTagName(trimmed, tag)
}

const trimmedMemberOf = (trimmed: ReadonlySet<string>) => (member: Json): ReadonlyArray<Json> =>
  Option.match(Option.fromNullishOr(trimSourceItem(trimmed)(member)), {
    onNone: () => [],
    onSome: (present) => [present],
  })

const withTrimmedMembers = (trimmed: ReadonlySet<string>, value: JsonRecord): JsonRecord => {
  const members = value['members']
  return isJsonArray(members) ? Object.assign({}, value, { members: members.flatMap(trimmedMemberOf(trimmed)) }) : value
}

const trimSourceRecord = (trimmed: ReadonlySet<string>, value: JsonRecord): Json | undefined =>
  trimmedReleaseTag(trimmed, value) ? undefined : withTrimmedMembers(trimmed, value)

const trimSourceItem = (trimmed: ReadonlySet<string>) => (value: Json): Json | undefined =>
  isJsonRecord(value) ? trimSourceRecord(trimmed, value) : value

const sourceDocModel = (request: DocModelRequest, source: DocModelSource): JsonRecord => {
  const trimmed = new Set(request.releaseTagsToTrim ?? ['@internal'])
  const entryMembers = source.entryPoints.flatMap((entry) => {
    const kept = entry.members.flatMap((member) => {
      const trimmedMember = trimSourceItem(trimmed)(member)
      return trimmedMember === undefined ? [] : [trimmedMember]
    })
    return [
      {
        kind: 'EntryPoint',
        canonicalReference: `${request.model.package.name}!`,
        name: '',
        preserveMemberOrder: false,
        members: kept,
      },
    ]
  })
  return jsonObject({
    metadata: metadataJson(request),
    kind: 'Package',
    canonicalReference: `${request.model.package.name}!`,
    docComment: source.packageDocComment,
    name: request.model.package.name,
    preserveMemberOrder: false,
    ...projectUrlField(request),
    members: entryMembers,
  })
}

export const formatDocModel = (request: DocModelRequest): string =>
  canonicalJson(
    request.source === undefined
      ? jsonObject({
          metadata: metadataJson(request),
          kind: 'Package',
          canonicalReference: `${request.model.package.name}!`,
          name: request.model.package.name,
          ...projectUrlField(request),
          members: request.model.entryPoints.map(entryPointJson(request)),
        })
      : sourceDocModel(request, request.source),
  )

export const docSummaryOf = summaryTextOf
