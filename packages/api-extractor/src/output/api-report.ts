import { Array as Arr, Match, Option, Order } from 'effect'
import type { ApiItem, ApiModel, EntryPoint } from '../model/api-model.schema.ts'
import type { Member, Parameter, Signature, TypeExpr, TypeParameter } from '../model/type-expr.schema.ts'

export type ReportVariant = 'alpha' | 'beta' | 'complete' | 'public'

export type ReportWarning = { readonly item: string; readonly text: string }

export type ApiReportRequest = {
  readonly model: ApiModel
  readonly variant: ReportVariant
  readonly tagsToReport?: { readonly [tag: string]: boolean }
  readonly includeForgottenExports?: boolean
  readonly warnings?: ReadonlyArray<ReportWarning>
  readonly enumMemberOrder?: 'by-name' | 'preserve'
}

const PUBLIC_RANK = 3

const RELEASE_TAG_RANK: Readonly<Record<string, number>> = { none: PUBLIC_RANK, internal: 0, alpha: 1, beta: 2, public: PUBLIC_RANK }

const VARIANT_RANK: Readonly<Record<ReportVariant, number>> = { public: 3, beta: 2, alpha: 1, complete: -1 }

const TAG_NAMES: Readonly<Record<string, string>> = { internal: '@internal', alpha: '@alpha', beta: '@beta', public: '@public' }

const CAPITALIZED: Readonly<Record<ReportVariant, string>> = { public: 'Public ', beta: 'Beta ', alpha: 'Alpha ', complete: '' }

const INDENT = '    '

const suffixWhen = (condition: boolean, suffix: string): string => (condition ? suffix : '')

const constraintSuffix = (parameter: TypeParameter): string =>
  suffixWhen(parameter.constraint !== undefined, ` extends ${parameter.constraint === undefined ? '' : typeText(parameter.constraint)}`)

const defaultSuffix = (parameter: TypeParameter): string =>
  suffixWhen(parameter.default !== undefined, ` = ${parameter.default === undefined ? '' : typeText(parameter.default)}`)

const typeParameterOf = (parameter: TypeParameter): string => `${parameter.name}${constraintSuffix(parameter)}${defaultSuffix(parameter)}`

const typeParametersOf = (parameters: ReadonlyArray<TypeParameter>): string =>
  parameters.length === 0 ? '' : `<${parameters.map(typeParameterOf).join(', ')}>`

const referenceText = (type: TypeExpr & { readonly kind: 'reference' }): string =>
  type.args.length === 0 ? type.name : `${type.name}<${type.args.map(typeText).join(', ')}>`

const keywordLine = (type: TypeExpr & { readonly kind: 'keyword' }): string => type.name

const literalLine = (type: TypeExpr & { readonly kind: 'literal' }): string => type.text

const unionLine = (type: TypeExpr & { readonly kind: 'union' }): string => type.members.map(typeText).join(' | ')

const intersectionLine = (type: TypeExpr & { readonly kind: 'intersection' }): string => type.members.map(typeText).join(' & ')

const arrayLine = (type: TypeExpr & { readonly kind: 'array' }): string => `${suffixWhen(type.readonly, 'readonly ')}${typeText(type.element)}[]`

const tupleLine = (type: TypeExpr & { readonly kind: 'tuple' }): string =>
  `${suffixWhen(type.readonly, 'readonly ')}[${type.elements.map(typeText).join(', ')}]`

const functionLine = (type: TypeExpr & { readonly kind: 'function' }): string =>
  `(${parameterListOf(type.signature)}) => ${typeText(type.signature.returns)}`

const objectLine = (type: TypeExpr & { readonly kind: 'object' }): string => `{ ${type.members.map(memberLineOf).join('; ')} }`

const textLine = (type: TypeExpr & { readonly kind: 'text' }): string => type.text

export const typeText = (type: TypeExpr): string =>
  Match.value(type).pipe(
    Match.when({ kind: 'keyword' }, keywordLine),
    Match.when({ kind: 'literal' }, literalLine),
    Match.when({ kind: 'reference' }, referenceText),
    Match.when({ kind: 'union' }, unionLine),
    Match.when({ kind: 'intersection' }, intersectionLine),
    Match.when({ kind: 'array' }, arrayLine),
    Match.when({ kind: 'tuple' }, tupleLine),
    Match.when({ kind: 'function' }, functionLine),
    Match.when({ kind: 'object' }, objectLine),
    Match.when({ kind: 'text' }, textLine),
    Match.exhaustive,
  )

const restPrefix = (parameter: Parameter): string => suffixWhen(parameter.rest, '...')

const optionalSuffix = (parameter: Parameter): string => suffixWhen(parameter.optional, '?')

const parameterOf = (parameter: Parameter): string =>
  `${restPrefix(parameter)}${parameter.name}${optionalSuffix(parameter)}: ${typeText(parameter.type)}`

const parameterListOf = (signature: Signature): string => signature.parameters.map(parameterOf).join(', ')

const signatureOf = (signature: Signature, name: string): string =>
  `${name}${typeParametersOf(signature.typeParameters)}(${parameterListOf(signature)}): ${typeText(signature.returns)}`

const readonlyPrefix = (property: { readonly readonly: boolean }): string => suffixWhen(property.readonly, 'readonly ')

const memberPropertyLine = (property: Member & { readonly kind: 'property' }): string =>
  `${readonlyPrefix(property)}${property.name}${suffixWhen(property.optional, '?')}: ${typeText(property.type)}`

const memberMethodLine = (method: Member & { readonly kind: 'method' }): string =>
  method.signatures.map((signature) => signatureOf(signature, `${method.name}${suffixWhen(method.optional, '?')}`)).join('\n')

const memberCallLine = (call: Member & { readonly kind: 'call' }): string => signatureOf(call.signature, '')

const memberLineOf = (member: Member): string =>
  Match.value(member).pipe(
    Match.when({ kind: 'property' }, memberPropertyLine),
    Match.when({ kind: 'method' }, memberMethodLine),
    Match.when({ kind: 'call' }, memberCallLine),
    Match.exhaustive,
  )

const memberPropertyLines = (property: Member & { readonly kind: 'property' }): ReadonlyArray<string> => [`${memberPropertyLine(property)};`]

const memberMethodLines = (method: Member & { readonly kind: 'method' }): ReadonlyArray<string> =>
  method.signatures.map((signature) => `${signatureOf(signature, method.name)};`)

const memberCallLines = (call: Member & { readonly kind: 'call' }): ReadonlyArray<string> => [`${signatureOf(call.signature, '')};`]

const memberLinesOf = (member: Member): ReadonlyArray<string> =>
  Match.value(member).pipe(
    Match.when({ kind: 'property' }, memberPropertyLines),
    Match.when({ kind: 'method' }, memberMethodLines),
    Match.when({ kind: 'call' }, memberCallLines),
    Match.exhaustive,
  )

const functionLinesOf = (item: ApiItem & { readonly kind: 'function' }): ReadonlyArray<string> =>
  item.signatures.map((signature) => `export declare function ${signatureOf(signature, item.name)};`)

const variableLinesOf = (item: ApiItem & { readonly kind: 'variable' }): ReadonlyArray<string> => [
  `export declare ${item.constant ? 'const' : 'let'} ${item.name}: ${typeText(item.type)};`,
]

const typeAliasLinesOf = (item: ApiItem & { readonly kind: 'typeAlias' }): ReadonlyArray<string> => [
  `export declare type ${item.name}${typeParametersOf(item.typeParameters)} = ${typeText(item.type)};`,
]

const extendsListOf = (items: ReadonlyArray<TypeExpr>): string => (items.length === 0 ? '' : ` extends ${items.map(typeText).join(', ')}`)

const memberReleaseTagOf = (member: Member): Option.Option<string> => ('releaseTag' in member ? Option.fromNullishOr(member.releaseTag) : Option.none())

const memberRankOf = (member: Member): number => Option.getOrElse(Option.map(memberReleaseTagOf(member), rankOfTag), () => PUBLIC_RANK)

const memberVisible = (request: ApiReportRequest) => (member: Member): boolean =>
  request.variant === 'complete' || memberRankOf(member) >= VARIANT_RANK[request.variant]

const memberWarningName = (itemName: string) => (member: Member): string => ('name' in member ? `${itemName}.${member.name}` : itemName)

const membersBodyOf = (request: ApiReportRequest) => (itemName: string) => (members: ReadonlyArray<Member>): ReadonlyArray<string> =>
  members
    .filter(memberVisible(request))
    .flatMap((member) => [
      ...warningLinesFor(request)(memberWarningName(itemName)(member)).map((line) => `${INDENT}${line}`),
      ...memberLinesOf(member).map((line) => `${INDENT}${line}`),
    ])

const interfaceLinesOf = (request: ApiReportRequest) => (item: ApiItem & { readonly kind: 'interface' }): ReadonlyArray<string> => [
  `export interface ${item.name}${typeParametersOf(item.typeParameters)}${extendsListOf(item.extends)} {`,
  ...membersBodyOf(request)(item.name)(item.members),
  '}',
]

const abstractPrefix = (item: { readonly abstract: boolean }): string => suffixWhen(item.abstract, ' abstract')

const implementsListOf = (items: ReadonlyArray<TypeExpr>): string => (items.length === 0 ? '' : ` implements ${items.map(typeText).join(', ')}`)

const classLinesOf = (request: ApiReportRequest) => (item: ApiItem & { readonly kind: 'class' }): ReadonlyArray<string> => [
  `export declare${abstractPrefix(item)} class ${item.name}${typeParametersOf(item.typeParameters)}${extendsListOf(item.extends)}${implementsListOf(item.implements)} {`,
  ...membersBodyOf(request)(item.name)(item.members),
  '}',
]

const enumMemberLine = (member: { readonly name: string; readonly value?: string }): string =>
  `${INDENT}${member.value === undefined ? member.name : `${member.name} = ${member.value}`},`

const ORDER_BY_LESS: Readonly<Record<string, number>> = { true: -1, false: 1 }

const orderOf = (less: boolean): number => Option.getOrElse(Option.fromNullishOr(ORDER_BY_LESS[String(less)]), () => 0)

const compareNames = (left: { readonly name: string }, right: { readonly name: string }): number =>
  left.name === right.name ? 0 : orderOf(left.name < right.name)

const sortedMembers = (members: ReadonlyArray<{ readonly name: string }>) => [...members].sort(compareNames)

const orderedMembersOf = (request: ApiReportRequest) => (item: ApiItem & { readonly kind: 'enum' }) =>
  request.enumMemberOrder === 'preserve' ? item.members : sortedMembers(item.members)

const enumLinesOf = (request: ApiReportRequest) => (item: ApiItem & { readonly kind: 'enum' }): ReadonlyArray<string> => [
  `export declare ${item.const ? 'const ' : ''}enum ${item.name} {`,
  ...orderedMembersOf(request)(item).map(enumMemberLine),
  '}',
]

const releaseTagPart = (item: { readonly releaseTag?: string }): ReadonlyArray<string> =>
  Option.toArray(Option.filter(Option.fromNullishOr(TAG_NAMES[item.releaseTag ?? 'none']), (name) => name !== ''))

type ItemDocsCarrier = { readonly docs?: NonNullable<ApiItem['docs']> }

const undocumentedPart = (item: ItemDocsCarrier): ReadonlyArray<string> => (item.docs === undefined ? ['(undocumented)'] : [])

const deprecatedReported = (request: ApiReportRequest): boolean =>
  Option.exists(Option.fromNullishOr(request.tagsToReport), (tags) => tags['@deprecated'] === true)

const deprecatedDocsOf = (item: ItemDocsCarrier): Option.Option<ReadonlyArray<string>> =>
  Option.map(Option.fromNullishOr(item.docs), (docs) => docs.deprecated)

const showsDeprecated = (request: ApiReportRequest) => (docs: Option.Option<ReadonlyArray<string>>): boolean =>
  deprecatedReported(request) && Option.exists(docs, (lines) => lines.length > 0)

const deprecatedPart = (request: ApiReportRequest, item: ItemDocsCarrier): ReadonlyArray<string> =>
  showsDeprecated(request)(deprecatedDocsOf(item)) ? ['@deprecated'] : []

const commentLine = (parts: ReadonlyArray<string>): ReadonlyArray<string> => (parts.length === 0 ? [] : [`// ${parts.join(' ')}`])

const footerPartsOf = (request: ApiReportRequest, item: ApiItem): ReadonlyArray<string> => [
  ...releaseTagPart(item),
  ...deprecatedPart(request, item),
  ...undocumentedPart(item),
]

const tagFooterOf = (request: ApiReportRequest, item: ApiItem): ReadonlyArray<string> => commentLine(footerPartsOf(request, item))

const namespaceLinesOf = (request: ApiReportRequest) => (item: ApiItem & { readonly kind: 'namespace' }): ReadonlyArray<string> => [
  `export declare namespace ${item.name} {`,
  ...item.items.filter(visibleUnder(request)).flatMap((nested) => itemBlockOf(request)(nested).map((line) => `${INDENT}${line}`)),
  '}',
]

const itemLinesOf = (request: ApiReportRequest) => (item: ApiItem): ReadonlyArray<string> =>
  Match.value(item).pipe(
    Match.when({ kind: 'function' }, functionLinesOf),
    Match.when({ kind: 'variable' }, variableLinesOf),
    Match.when({ kind: 'typeAlias' }, typeAliasLinesOf),
    Match.when({ kind: 'interface' }, interfaceLinesOf(request)),
    Match.when({ kind: 'class' }, classLinesOf(request)),
    Match.when({ kind: 'enum' }, enumLinesOf(request)),
    Match.when({ kind: 'namespace' }, namespaceLinesOf(request)),
    Match.exhaustive,
  )

const itemBlockOf = (request: ApiReportRequest) => (item: ApiItem): ReadonlyArray<string> => [
  ...tagFooterOf(request, item),
  ...itemLinesOf(request)(item),
]

const tagKeyOf = (item: { readonly releaseTag?: string }): string => item.releaseTag ?? 'none'

const rankOfTag = (tag: string): number => RELEASE_TAG_RANK[tag] ?? PUBLIC_RANK

const tagRankOf = (item: { readonly releaseTag?: string }): number => rankOfTag(tagKeyOf(item))

const withinVariant = (request: ApiReportRequest) => (rank: number): boolean => rank >= VARIANT_RANK[request.variant]

const visibleUnder = (request: ApiReportRequest) => (item: ApiItem): boolean =>
  request.variant === 'complete' ? true : withinVariant(request)(tagRankOf(item))

const warningLinesFor = (request: ApiReportRequest) => (itemName: string): ReadonlyArray<string> =>
  (request.warnings ?? [])
    .filter((warning) => warning.item === itemName || warning.item.endsWith(`.${itemName}`))
    .map((warning) => `// Warning: ${warning.text}`)

const localLinesOf = (alias: { readonly name: string; readonly typeParameters: ReadonlyArray<TypeParameter>; readonly type: TypeExpr }): ReadonlyArray<string> => [
  `declare type ${alias.name}${typeParametersOf(alias.typeParameters)} = ${typeText(alias.type)};`,
]

const forgottenLinesOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<string> =>
  request.includeForgottenExports === true ? entry.locals.flatMap((alias) => [...localLinesOf(alias), '']) : []

const itemLinesBlockOf = (request: ApiReportRequest) => (item: ApiItem): ReadonlyArray<string> => [
  ...warningLinesFor(request)(item.name),
  ...tagFooterOf(request, item),
  ...itemLinesOf(request)(item),
  '',
]

const bodyOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<string> => [
  ...entry.items.filter(visibleUnder(request)).flatMap(itemLinesBlockOf(request)),
  ...forgottenLinesOf(request)(entry),
]

const headerOf = (request: ApiReportRequest): ReadonlyArray<string> => [
  `## ${CAPITALIZED[request.variant]}API Report File for "${request.model.package.name}"`,
  '',
  '> Do not edit this file. It is a report generated by [API Extractor](https://api-extractor.com/).',
  '',
  '```ts',
  '',
]

const footer = ['```']

const sortedEntries = (model: ApiModel): ReadonlyArray<EntryPoint> =>
  Arr.sort(model.entryPoints, Order.mapInput(Order.String, (entry: EntryPoint) => entry.path))

export const formatApiReport = (request: ApiReportRequest): string =>
  [...headerOf(request), ...sortedEntries(request.model).flatMap(bodyOf(request)), ...footer].join('\n') + '\n'
