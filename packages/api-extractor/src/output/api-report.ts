import { Array as Arr, Match, Option, Order } from 'effect'
import type { ApiItem, ApiModel, EntryPoint } from '../model/api-model.schema.js'
import type { Member, Parameter, Signature, TypeExpr, TypeParameter } from '../model/type-expr.schema.js'
import { sortByKey, sortByName } from '../model/member-order.js'

export type ReportVariant = 'alpha' | 'beta' | 'complete' | 'public'

export type ReportWarning = { readonly item: string; readonly text: string; readonly unassociated?: boolean; readonly location?: string }

export type SourceReportImport = {
  readonly local: string
  readonly imported: string
  readonly module: string
  readonly kind: 'named' | 'default' | 'namespace'
  readonly typeOnly: boolean
}

export type ApiReportRequest = {
  readonly model: ApiModel
  readonly variant: ReportVariant
  readonly tagsToReport?: { readonly [tag: string]: boolean }
  readonly includeForgottenExports?: boolean
  readonly warnings?: ReadonlyArray<ReportWarning>
  readonly sourceBlocks?: ReadonlyMap<string, ReadonlyMap<string, ReadonlyArray<{ readonly name: string; readonly text: string }>>>
  readonly sourceImports?: ReadonlyArray<SourceReportImport>
  readonly packageDocumentation?: boolean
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
  `${typeParametersOf(type.signature.typeParameters)}(${parameterListOf(type.signature)}) => ${typeText(type.signature.returns)}`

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
  item.signatures.map((signature) => `export function ${signatureOf(signature, item.name)};`)

const variableLinesOf = (item: ApiItem & { readonly kind: 'variable' }): ReadonlyArray<string> => [
  `export ${item.constant ? 'const' : 'let'} ${item.name}: ${typeText(item.type)};`,
]

const typeAliasLinesOf = (item: ApiItem & { readonly kind: 'typeAlias' }): ReadonlyArray<string> => [
  `export type ${item.name}${typeParametersOf(item.typeParameters)} = ${typeText(item.type)};`,
]

const extendsListOf = (items: ReadonlyArray<TypeExpr>): string => (items.length === 0 ? '' : ` extends ${items.map(typeText).join(', ')}`)

const memberReleaseTagOf = (member: Member): Option.Option<string> => ('releaseTag' in member ? Option.fromNullishOr(member.releaseTag) : Option.none())

const memberRankOf = (member: Member): number => Option.getOrElse(Option.map(memberReleaseTagOf(member), rankOfTag), () => PUBLIC_RANK)

const memberVisible = (request: ApiReportRequest) => (member: Member): boolean =>
  request.variant === 'complete' || memberRankOf(member) >= VARIANT_RANK[request.variant]

const memberWarningName = (itemName: string) => (member: Member): string => ('name' in member ? `${itemName}.${member.name}` : itemName)

const memberSortName = (member: Member): string => ('name' in member ? member.name : '')

const bothPresent = (left: number, right: number): boolean => left > 0 && right > 0

const separatorIf = (present: boolean): ReadonlyArray<string> => (present ? ['//'] : [])

const memberWarningsAndFooterOf = (request: ApiReportRequest) => (qualifiedName: string) => (member: FooterCarrier): ReadonlyArray<string> => {
  const warnings = warningLinesFor(request)(qualifiedName)
  const footer = memberFooterOf(request, member)
  return [...warnings, ...separatorIf(bothPresent(warnings.length, footer.length)), ...footer]
}

const membersBodyOf = (request: ApiReportRequest) => (itemName: string) => (members: ReadonlyArray<Member>): ReadonlyArray<string> =>
  sortByKey(memberSortName)(members.filter(memberVisible(request)))
    .flatMap((member) => [
      ...memberWarningsAndFooterOf(request)(memberWarningName(itemName)(member))(member).map((line) => `${INDENT}${line}`),
      ...memberLinesOf(member).map((line) => `${INDENT}${line}`),
    ])

const interfaceLinesOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem & { readonly kind: 'interface' }): ReadonlyArray<string> => [
  `export interface ${item.name}${typeParametersOf(item.typeParameters)}${extendsListOf(item.extends)} {`,
  ...membersBodyOf(request)(qualifiedName)(item.members),
  '}',
]

const abstractPrefix = (item: { readonly abstract: boolean }): string => suffixWhen(item.abstract, ' abstract')

const implementsListOf = (items: ReadonlyArray<TypeExpr>): string => (items.length === 0 ? '' : ` implements ${items.map(typeText).join(', ')}`)

const classLinesOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem & { readonly kind: 'class' }): ReadonlyArray<string> => [
  `export${abstractPrefix(item)} class ${item.name}${typeParametersOf(item.typeParameters)}${extendsListOf(item.extends)}${implementsListOf(item.implements)} {`,
  ...membersBodyOf(request)(qualifiedName)(item.members),
  '}',
]

const enumMemberLine = (member: { readonly name: string; readonly value?: string }) => (separator: string): string =>
  `${INDENT}${member.value === undefined ? member.name : `${member.name} = ${member.value}`}${separator}`

const sortedMembers = sortByName

const orderedMembersOf = (item: ApiItem & { readonly kind: 'enum' }) => sortedMembers(item.members)

const enumLinesOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem & { readonly kind: 'enum' }): ReadonlyArray<string> => {
  const members = orderedMembersOf(item)
  return [
    `export ${item.const ? 'const ' : ''}enum ${item.name} {`,
    ...members.flatMap((member, index) => [
      ...memberWarningsAndFooterOf(request)(`${qualifiedName}.${member.name}`)(member).map((line) => `${INDENT}${line}`),
      enumMemberLine(member)(index === members.length - 1 ? '' : ','),
    ]),
    '}',
  ]
}

const normalizedTag = (tag: string): string => (tag === 'none' ? 'public' : tag)

const effectiveTag = (item: { readonly releaseTag?: string }): string =>
  normalizedTag(Option.getOrElse(Option.fromNullishOr(item.releaseTag), () => 'public'))

const publicTagOmitted = (omitPublic: boolean, tag: string): boolean => omitPublic && tag === 'public'

const tagNameOf = (tag: string): string => TAG_NAMES[tag] ?? '@public'

const releaseTagPart = (item: { readonly releaseTag?: string }, omitPublic: boolean): ReadonlyArray<string> => {
  const tag = effectiveTag(item)
  return publicTagOmitted(omitPublic, tag) ? [] : [tagNameOf(tag)]
}

type FooterCarrier = { readonly releaseTag?: string; readonly docs?: NonNullable<ApiItem['docs']> }

type Sized = { readonly length: number }

const docsParts = (docs: NonNullable<ApiItem['docs']>): ReadonlyArray<Sized> => [docs.summary, docs.remarks, docs.params, docs.returns]

const docsEmpty = (docs: NonNullable<ApiItem['docs']>): boolean => docsParts(docs).every((part) => part.length === 0)

const docsMissing = (item: FooterCarrier): boolean => item.docs === undefined || docsEmpty(item.docs)

const undocumentedPart = (item: FooterCarrier): ReadonlyArray<string> => (docsMissing(item) ? ['(undocumented)'] : [])

const deprecatedReported = (request: ApiReportRequest): boolean =>
  Option.exists(Option.fromNullishOr(request.tagsToReport), (tags) => tags['@deprecated'] === true)

const deprecatedDocsOf = (item: FooterCarrier): Option.Option<ReadonlyArray<string>> =>
  Option.map(Option.fromNullishOr(item.docs), (docs) => docs.deprecated)

const deprecatedShown = (request: ApiReportRequest, item: FooterCarrier): boolean =>
  Option.exists(deprecatedDocsOf(item), (lines) => deprecatedReported(request) && lines.length > 0)

const deprecatedLabel = (shown: boolean): ReadonlyArray<string> => (shown ? ['@deprecated'] : [])

const deprecatedPart = (request: ApiReportRequest, item: FooterCarrier): ReadonlyArray<string> =>
  deprecatedLabel(deprecatedShown(request, item))

const commentLine = (parts: ReadonlyArray<string>): ReadonlyArray<string> => (parts.length === 0 ? [] : [`// ${parts.join(' ')}`])

const footerPartsOf = (request: ApiReportRequest, item: FooterCarrier, omitPublic: boolean): ReadonlyArray<string> => [
  ...releaseTagPart(item, omitPublic),
  ...deprecatedPart(request, item),
  ...undocumentedPart(item),
]

const tagFooterOf = (request: ApiReportRequest, item: FooterCarrier): ReadonlyArray<string> => commentLine(footerPartsOf(request, item, false))

const memberFooterOf = (request: ApiReportRequest, member: FooterCarrier): ReadonlyArray<string> => commentLine(footerPartsOf(request, member, true))

const namespaceLinesOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem & { readonly kind: 'namespace' }): ReadonlyArray<string> => {
  if (item.namespaceImport === true) {
    const names = Arr.sort(item.items.filter(visibleUnder(request)).map((nested) => nested.name), Order.String)
    return [
      `export namespace ${item.name} {`,
      `${INDENT}export { ${names.join(', ')} };`,
      '}',
    ]
  }
  return [
    `export namespace ${item.name} {`,
    ...sortByName(item.items.filter(visibleUnder(request))).flatMap((nested) => namespaceItemBlockOf(request)(`${qualifiedName}.${nested.name}`)(nested)),
    '}',
  ]
}

const variableKeywordOf = (item: ApiItem & { readonly kind: 'variable' }): string => (item.constant ? 'const' : 'let')

const footerSuffixOf = (footer: ReadonlyArray<string>): string =>
  Option.match(Option.fromNullishOr(footer[0]), { onNone: () => '', onSome: (line) => ` ${line}` })

const namespaceVariableBlockOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem & { readonly kind: 'variable' }): ReadonlyArray<string> => {
  const footer = memberFooterOf(request, item)
  return [
    ...warningLinesFor(request)(qualifiedName).map((line) => `${INDENT}${line}`),
    `${INDENT}${variableKeywordOf(item)}${footerSuffixOf(footer)}`,
    `${INDENT}${item.name}: ${typeText(item.type)};`,
  ]
}

const namespaceItemBlockOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem): ReadonlyArray<string> =>
  Match.value(item).pipe(
    Match.when({ kind: 'variable' }, namespaceVariableBlockOf(request)(qualifiedName)),
    Match.orElse(() => itemBlockOf(request)(qualifiedName)(item).map((line) => `${INDENT}${line}`)),
  )

const itemLinesOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem): ReadonlyArray<string> =>
  Match.value(item).pipe(
    Match.when({ kind: 'function' }, functionLinesOf),
    Match.when({ kind: 'variable' }, variableLinesOf),
    Match.when({ kind: 'typeAlias' }, typeAliasLinesOf),
    Match.when({ kind: 'interface' }, interfaceLinesOf(request)(qualifiedName)),
    Match.when({ kind: 'class' }, classLinesOf(request)(qualifiedName)),
    Match.when({ kind: 'enum' }, enumLinesOf(request)(qualifiedName)),
    Match.when({ kind: 'namespace' }, namespaceLinesOf(request)(qualifiedName)),
    Match.exhaustive,
  )

const itemBlockOf = (request: ApiReportRequest) => (qualifiedName: string) => (item: ApiItem): ReadonlyArray<string> => [
  ...tagFooterOf(request, item),
  ...itemLinesOf(request)(qualifiedName)(item),
]

const tagKeyOf = (item: { readonly releaseTag?: string }): string => item.releaseTag ?? 'none'

const rankOfTag = (tag: string): number => RELEASE_TAG_RANK[tag] ?? PUBLIC_RANK

const tagRankOf = (item: { readonly releaseTag?: string }): number => rankOfTag(tagKeyOf(item))

const withinVariant = (request: ApiReportRequest) => (rank: number): boolean => rank >= VARIANT_RANK[request.variant]

const visibleUnder = (request: ApiReportRequest) => (item: ApiItem): boolean =>
  request.variant === 'complete' ? true : withinVariant(request)(tagRankOf(item))

const warningLinesFor = (request: ApiReportRequest) => (qualifiedName: string): ReadonlyArray<string> =>
  (request.warnings ?? [])
    .filter((warning) => warning.unassociated !== true && warning.item === qualifiedName)
    .map((warning) => `// Warning: ${warning.text}`)

const warningLineOf = (warning: ReportWarning): string =>
  Option.match(Option.fromNullishOr(warning.location), {
    onNone: () => `// ${warning.text}`,
    onSome: (location) => `// ${location} - ${warning.text}`,
  })

const unassociatedWarningLinesOf = (request: ApiReportRequest): ReadonlyArray<string> => {
  const warnings = (request.warnings ?? []).filter((warning) => warning.unassociated === true)
  return Arr.match(warnings, {
    onEmpty: () => [],
    onNonEmpty: (present) => ['// Warnings were encountered during analysis:', '//', ...present.map(warningLineOf), ''],
  })
}

const localLinesOf = (alias: { readonly name: string; readonly typeParameters: ReadonlyArray<TypeParameter>; readonly type: TypeExpr }): ReadonlyArray<string> => [
  `declare type ${alias.name}${typeParametersOf(alias.typeParameters)} = ${typeText(alias.type)};`,
]

const sourceBlocksOfEntry = (request: ApiReportRequest, entry: EntryPoint) => request.sourceBlocks?.get(entry.path)

const forgottenLinesShown = (request: ApiReportRequest, entry: EntryPoint): boolean =>
  request.includeForgottenExports === true && sourceBlocksOfEntry(request, entry) === undefined

const forgottenLinesOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<string> =>
  forgottenLinesShown(request, entry) ? entry.locals.flatMap((alias) => [...localLinesOf(alias), '']) : []

const warningBlockOf = (request: ApiReportRequest) => (qualifiedName: string): ReadonlyArray<string> => {
  const warnings = warningLinesFor(request)(qualifiedName)
  return warnings.length === 0 ? [] : [...warnings, '//']
}

const functionItemLinesOf = (request: ApiReportRequest) => (item: Extract<ApiItem, { readonly kind: 'function' }>): ReadonlyArray<string> => {
  const warnings = warningBlockOf(request)(item.name)
  return item.signatures.flatMap((signature, index) => [
    ...(index === 0 ? warnings : []),
    ...tagFooterOf(request, item),
    `export function ${signatureOf(signature, item.name)};`,
    '',
  ])
}

const itemLinesBlockOf = (request: ApiReportRequest) => (item: ApiItem): ReadonlyArray<string> =>
  item.kind === 'function'
    ? functionItemLinesOf(request)(item)
    : [...warningBlockOf(request)(item.name), ...tagFooterOf(request, item), ...itemLinesOf(request)(item.name)(item), '']

const PACKAGE_DOCUMENTATION_FOOTER = '// (No @packageDocumentation comment for this package)'

type ReportEntry =
  | { readonly kind: 'item'; readonly name: string; readonly item: ApiItem }
  | { readonly kind: 'reExport'; readonly name: string; readonly reExport: NonNullable<EntryPoint['reExports']>[number] }
  | { readonly kind: 'source'; readonly name: string }

const reExportClauseOf = (reExport: NonNullable<EntryPoint['reExports']>[number]): string =>
  reExport.imported === reExport.name ? reExport.name : `${reExport.imported} as ${reExport.name}`

const sourceBlocksForEntry = (request: ApiReportRequest, entryPath: string) => request.sourceBlocks?.get(entryPath)

const sourceBlocksForExtraEntry = (request: ApiReportRequest, entry: EntryPoint) => request.sourceBlocks?.get(entry.path)

const sourceBlockOf = (request: ApiReportRequest, entryPath: string, name: string) => sourceBlocksForEntry(request, entryPath)?.get(name)

const reportEntryFallbackOf = (request: ApiReportRequest) => (entry: ReportEntry): ReadonlyArray<string> =>
  Match.value(entry).pipe(
    Match.when({ kind: 'item' }, (present) => itemLinesBlockOf(request)(present.item)),
    Match.when({ kind: 'reExport' }, (present) => [`export { ${reExportClauseOf(present.reExport)} };`, '']),
    Match.when({ kind: 'source' }, () => []),
    Match.exhaustive,
  )

const sourceExtraEntriesOf = (request: ApiReportRequest) => (entry: EntryPoint, existing: ReadonlySet<string>): ReadonlyArray<ReportEntry> => {
  const blocks = sourceBlocksForExtraEntry(request, entry)
  return blocks === undefined
    ? []
    : [...blocks.keys()].filter((name) => !existing.has(name)).map((name): ReportEntry => ({ kind: 'source', name }))
}

const packageDocumentationLinesOf = (request: ApiReportRequest): ReadonlyArray<string> =>
  request.packageDocumentation === true ? [] : [PACKAGE_DOCUMENTATION_FOOTER, '']

const entryReExportsOf = (entry: EntryPoint) => entry.reExports ?? []

const entryReportEntriesOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<ReportEntry> => [
  ...entry.items.filter(visibleUnder(request)).map((item): ReportEntry => ({ kind: 'item', name: item.name, item })),
  ...entryReExportsOf(entry).map((reExport): ReportEntry => ({ kind: 'reExport', name: reExport.name, reExport })),
]

const sourceLinesOf = (
  emittedSourceNames: Set<string>,
) => (reportEntry: ReportEntry, source: ReadonlyArray<{ readonly text: string }>): ReadonlyArray<string> =>
  emittedSourceNames.has(reportEntry.name) ? [] : emitSourceLines(emittedSourceNames)(reportEntry.name, source)

const sourceEntryLinesOf = (
  request: ApiReportRequest,
  entryPath: string,
  emittedSourceNames: Set<string>,
) => (reportEntry: ReportEntry): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(sourceBlockOf(request, entryPath, reportEntry.name)), {
    onNone: () => reportEntryFallbackOf(request)(reportEntry),
    onSome: (source) => sourceLinesOf(emittedSourceNames)(reportEntry, source),
  })

const emitSourceLines = (
  emittedSourceNames: Set<string>,
) => (name: string, source: ReadonlyArray<{ readonly text: string }>): ReadonlyArray<string> => {
  emittedSourceNames.add(name)
  return source.flatMap((block) => [block.text, ''])
}

const bodyOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<string> => {
  const entries = entryReportEntriesOf(request)(entry)
  const existing = new Set(entries.map((item) => item.name))
  const emittedSourceNames = new Set<string>()
  const lines = sortByName<ReportEntry>([...entries, ...sourceExtraEntriesOf(request)(entry, existing)]).flatMap(
    sourceEntryLinesOf(request, entry.path, emittedSourceNames),
  )
  return [
    ...lines,
    ...forgottenLinesOf(request)(entry),
    ...packageDocumentationLinesOf(request),
  ]
}


type ExternalImport = {
  readonly local: string
  readonly imported: string
  readonly module: string
  readonly kind?: 'named' | 'default' | 'namespace'
  readonly typeOnly?: boolean
}

const localBindingOf = (name: string): string => name.split('.')[0] ?? name

const externalImportOf = (reference: TypeExpr & { readonly kind: 'reference' }): ReadonlyArray<ExternalImport> =>
  Option.match(Option.all([Option.fromNullishOr(reference.module), Option.fromNullishOr(reference.imported)]), {
    onNone: () => [],
    onSome: ([module, imported]) => [{ local: localBindingOf(reference.name), imported, module }],
  })

const referencesOfOptional = (type: TypeExpr | undefined): ReadonlyArray<ExternalImport> =>
  type === undefined ? [] : referencesOfType(type)

const referencesOfType = (type: TypeExpr): ReadonlyArray<ExternalImport> => {
  const nested = Match.value(type).pipe(
    Match.when({ kind: 'keyword' }, () => []),
    Match.when({ kind: 'literal' }, () => []),
    Match.when({ kind: 'text' }, () => []),
    Match.when({ kind: 'reference' }, (reference) => [
      ...externalImportOf(reference),
      ...reference.args.flatMap(referencesOfType),
    ]),
    Match.when({ kind: 'union' }, (union) => union.members.flatMap(referencesOfType)),
    Match.when({ kind: 'intersection' }, (intersection) => intersection.members.flatMap(referencesOfType)),
    Match.when({ kind: 'array' }, (array) => referencesOfType(array.element)),
    Match.when({ kind: 'tuple' }, (tuple) => tuple.elements.flatMap(referencesOfType)),
    Match.when({ kind: 'function' }, (functionType) => referencesOfSignature(functionType.signature)),
    Match.when({ kind: 'object' }, (object) => object.members.flatMap(referencesOfMember)),
    Match.exhaustive,
  )
  return nested
}

const referencesOfMember = (member: Member): ReadonlyArray<ExternalImport> =>
  Match.value(member).pipe(
    Match.when({ kind: 'property' }, (property) => referencesOfType(property.type)),
    Match.when({ kind: 'method' }, (method) => method.signatures.flatMap(referencesOfSignature)),
    Match.when({ kind: 'call' }, (call) => referencesOfSignature(call.signature)),
    Match.exhaustive,
  )

const referencesOfSignature = (signature: Signature): ReadonlyArray<ExternalImport> => [
  ...signature.typeParameters.flatMap(referencesOfTypeParameter),
  ...signature.parameters.flatMap((parameter) => referencesOfType(parameter.type)),
  ...referencesOfType(signature.returns),
]

const referencesOfTypeParameter = (parameter: TypeParameter): ReadonlyArray<ExternalImport> => [
  ...referencesOfOptional(parameter.constraint),
  ...referencesOfOptional(parameter.default),
]

const referencesOfItem = (request: ApiReportRequest) => (item: ApiItem): ReadonlyArray<ExternalImport> =>
  Match.value(item).pipe(
    Match.when({ kind: 'function' }, (fn) => fn.signatures.flatMap(referencesOfSignature)),
    Match.when({ kind: 'variable' }, (variable) => referencesOfType(variable.type)),
    Match.when({ kind: 'typeAlias' }, (alias) => [...alias.typeParameters.flatMap(referencesOfTypeParameter), ...referencesOfType(alias.type)]),
    Match.when({ kind: 'interface' }, (iface) => [
      ...iface.typeParameters.flatMap(referencesOfTypeParameter),
      ...iface.extends.flatMap(referencesOfType),
      ...iface.members.filter(memberVisible(request)).flatMap(referencesOfMember),
    ]),
    Match.when({ kind: 'class' }, (classItem) => [
      ...classItem.typeParameters.flatMap(referencesOfTypeParameter),
      ...classItem.extends.flatMap(referencesOfType),
      ...classItem.implements.flatMap(referencesOfType),
      ...classItem.members.filter(memberVisible(request)).flatMap(referencesOfMember),
    ]),
    Match.when({ kind: 'enum' }, () => []),
    Match.when({ kind: 'namespace' }, (namespace) =>
      namespace.namespaceImport === true ? [] : namespace.items.filter(visibleUnder(request)).flatMap(referencesOfItem(request)),
    ),
    Match.exhaustive,
  )

const localImportsOf = (entry: EntryPoint): ReadonlyArray<ExternalImport> =>
  entry.locals.flatMap((local) => [...local.typeParameters.flatMap(referencesOfTypeParameter), ...referencesOfType(local.type)])

const forgottenImportsOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<ExternalImport> =>
  request.includeForgottenExports === true ? localImportsOf(entry) : []

const reExportImportsOf = (entry: EntryPoint): ReadonlyArray<ExternalImport> =>
  (entry.reExports ?? []).map((reExport) => ({ local: reExport.name, imported: reExport.imported, module: reExport.module }))

const entryImportsOf = (request: ApiReportRequest) => (entry: EntryPoint): ReadonlyArray<ExternalImport> => [
  ...entry.items.filter(visibleUnder(request)).flatMap(referencesOfItem(request)),
  ...forgottenImportsOf(request)(entry),
  ...reExportImportsOf(entry),
]

const namedImportClauseOf = (reference: ExternalImport): string =>
  reference.imported === reference.local ? `{ ${reference.imported} }` : `{ ${reference.imported} as ${reference.local} }`

const undefinedKindImportClauseOf = (reference: ExternalImport): string =>
  reference.imported === '*' ? `* as ${reference.local}` : namedImportClauseOf(reference)

const importClauseOf = (reference: ExternalImport): string =>
  Match.value(reference.kind).pipe(
    Match.when('namespace', () => `* as ${reference.local}`),
    Match.when('default', () => reference.local),
    Match.when(undefined, () => undefinedKindImportClauseOf(reference)),
    Match.orElse(() => namedImportClauseOf(reference)),
  )

const importReferencesOf = (request: ApiReportRequest): ReadonlyArray<ExternalImport> =>
  request.sourceImports === undefined
    ? request.model.entryPoints.flatMap(entryImportsOf(request))
    : request.sourceImports

const importsOf = (request: ApiReportRequest): ReadonlyArray<string> =>
  Arr.sort(
    Array.from(
      new Map(
        importReferencesOf(request)
          .map((reference) => [`${reference.module}\u0000${reference.local}\u0000${reference.imported}`, reference] as const),
      ).values(),
    ),
    Order.combineAll([
      Order.mapInput(Order.String, (reference: ExternalImport) => reference.local),
      Order.mapInput(Order.String, (reference: ExternalImport) => reference.module),
      Order.mapInput(Order.String, (reference: ExternalImport) => reference.imported),
    ]),
  ).map((reference) => `${reference.typeOnly === true ? 'import type' : 'import'} ${importClauseOf(reference)} from '${reference.module}';`)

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

export const formatApiReport = (request: ApiReportRequest): string => {
  const imports = importsOf(request)
  const importLines = imports.length === 0 ? [] : [...imports, '']
  return [
    ...headerOf(request),
    ...importLines,
    ...sortedEntries(request.model).flatMap(bodyOf(request)),
    ...unassociatedWarningLinesOf(request),
    ...footer,
  ].join('\n') + '\n'
}
