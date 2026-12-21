import { Array as Arr, Cause, Exit, Order, Schema } from 'effect'
import { canonicalKey, type Json } from '../canonical-json.schema.js'
import { type DocComment, DocComment as DocCommentCodec, ReleaseTag } from './doc-comment.schema.js'
import { Member, Signature, TypeExpr, TypeParameter } from './type-expr.schema.js'

/** The model's wire version. Any change to the model schema bumps it. */
export const ModelVersion = Schema.Literals([4, 5])
export type ModelVersion = typeof ModelVersion.Type

export const API_MODEL_SCHEMA_VERSION: ModelVersion = 5

/** Fields every exported item carries: its release tag, parsed TSDoc and upstream-style canonical reference. */
export type ItemDocs = {
  readonly releaseTag?: ReleaseTag
  readonly canonicalReference?: string
  readonly docs?: DocComment
}

const itemDocs = {
  releaseTag: Schema.optionalKey(ReleaseTag),
  canonicalReference: Schema.optionalKey(Schema.String),
  docs: Schema.optionalKey(DocCommentCodec),
}

export type FunctionItem = ItemDocs & {
  readonly kind: 'function'
  readonly name: string
  readonly signatures: ReadonlyArray<Signature>
}

export type VariableItem = ItemDocs & {
  readonly kind: 'variable'
  readonly name: string
  readonly constant: boolean
  readonly type: TypeExpr
}

export type TypeAliasItem = ItemDocs & {
  readonly kind: 'typeAlias'
  readonly name: string
  readonly typeParameters: ReadonlyArray<TypeParameter>
  readonly type: TypeExpr
}

export type InterfaceItem = ItemDocs & {
  readonly kind: 'interface'
  readonly name: string
  readonly typeParameters: ReadonlyArray<TypeParameter>
  readonly extends: ReadonlyArray<TypeExpr>
  readonly members: ReadonlyArray<Member>
}

export type ClassItem = ItemDocs & {
  readonly kind: 'class'
  readonly name: string
  readonly abstract: boolean
  readonly typeParameters: ReadonlyArray<TypeParameter>
  readonly extends: ReadonlyArray<TypeExpr>
  readonly implements: ReadonlyArray<TypeExpr>
  readonly members: ReadonlyArray<Member>
}

export type EnumMember = ItemDocs & {
  readonly name: string
  readonly value?: string
}

export type EnumItem = ItemDocs & {
  readonly kind: 'enum'
  readonly name: string
  readonly const: boolean
  readonly members: ReadonlyArray<EnumMember>
}

export type NamespaceItem = ItemDocs & {
  readonly kind: 'namespace'
  readonly name: string
  readonly items: ReadonlyArray<ApiItem>
  /** Set when `export * as name from './module'` produced this namespace. */
  readonly namespaceImport?: boolean
}

export type ApiItem =
  | FunctionItem
  | VariableItem
  | TypeAliasItem
  | InterfaceItem
  | ClassItem
  | EnumItem
  | NamespaceItem

export type ExternalReExport = {
  readonly module: string
  readonly imported: string
  readonly name: string
}

export type EntryPoint = {
  /** The package export path, e.g. `.` or `./schema`. */
  readonly path: string
  readonly items: ReadonlyArray<ApiItem>
  /** Type aliases the entry point uses but does not export. */
  readonly locals: ReadonlyArray<TypeAliasItem>
  /** Values or types the entry point re-exports directly from another package. */
  readonly reExports?: ReadonlyArray<ExternalReExport>
}

export type Producer = {
  /** The engine name and version that built the model. */
  readonly engine: string
  /** The compiler or emitter that produced the declarations the model was built from. */
  readonly declarations: string
}

export type ApiModel = {
  readonly schemaVersion: ModelVersion
  readonly producer: Producer
  readonly package: { readonly name: string; readonly version: string }
  readonly entryPoints: ReadonlyArray<EntryPoint>
}

const uniqueBy = <A>(what: string, key: (value: A) => string) =>
  Schema.makeFilter((values: ReadonlyArray<A>) => new Set(values.map(key)).size === values.length, {
    expected: `${what} unique by key`,
    arbitraryConstraint: { uniqueBy: key },
  })

const typeParameters = Schema.Array(TypeParameter)

const externalReExport = Schema.Struct({ module: Schema.String, imported: Schema.String, name: Schema.String })

const reExportsSchema = externalReExport.pipe(Schema.Array, Schema.optionalKey)

export const TypeAliasItem: Schema.Codec<TypeAliasItem> = Schema.Struct({
  ...itemDocs,
  kind: Schema.Literal('typeAlias'),
  name: Schema.String,
  typeParameters,
  type: TypeExpr,
})

const apiItem = Schema.suspend((): Schema.Codec<ApiItem> => ApiItem)

/** The recursion point of the item tree (namespaces nest items); generation stays within the declared budget. */
export const ApiItem: Schema.Codec<ApiItem> = Schema.suspend((): Schema.Codec<ApiItem> => Schema.Union([
  Schema.Struct({ ...itemDocs, kind: Schema.Literal('function'), name: Schema.String, signatures: Schema.Array(Signature) }),
  Schema.Struct({ ...itemDocs, kind: Schema.Literal('variable'), name: Schema.String, constant: Schema.Boolean, type: TypeExpr }),
  TypeAliasItem,
  Schema.Struct({
    ...itemDocs,
    kind: Schema.Literal('interface'),
    name: Schema.String,
    typeParameters,
    extends: Schema.Array(TypeExpr),
    members: Schema.Array(Member),
  }),
  Schema.Struct({
    ...itemDocs,
    kind: Schema.Literal('class'),
    name: Schema.String,
    abstract: Schema.Boolean,
    typeParameters,
    extends: Schema.Array(TypeExpr),
    implements: Schema.Array(TypeExpr),
    members: Schema.Array(Member),
  }),
  Schema.Struct({
    ...itemDocs,
    kind: Schema.Literal('enum'),
    name: Schema.String,
    const: Schema.Boolean,
    members: Schema.Array(Schema.Struct({ ...itemDocs, name: Schema.String, value: Schema.optionalKey(Schema.String) })).check(
      uniqueBy('enum members', (member: { readonly name: string }) => member.name),
    ),
  }),
  Schema.Struct({ ...itemDocs, kind: Schema.Literal('namespace'), name: Schema.String, items: Schema.Array(apiItem), namespaceImport: Schema.optionalKey(Schema.Boolean) }),
])).annotate({ recursionBudget: { maxDepth: 8, depthSize: 'small' } })

export const ApiModel: Schema.Codec<ApiModel> = Schema.Struct({
  schemaVersion: ModelVersion,
  producer: Schema.Struct({ engine: Schema.String, declarations: Schema.String }),
  package: Schema.Struct({ name: Schema.String, version: Schema.String }),
  entryPoints: Schema.Array(
    Schema.Struct({ path: Schema.String, items: Schema.Array(ApiItem), locals: Schema.Array(TypeAliasItem), reExports: reExportsSchema }),
  ).check(uniqueBy('entry points', (entry: { readonly path: string }) => entry.path)),
})

/** Decodes a JSON value (e.g. parsed JSON) into a model; accepts the current and previous wire versions. */
export const decodeApiModel: (input: Json) => ApiModel = (input) =>
  Exit.match(Schema.decodeUnknownExit(ApiModel)(input), {
    onFailure: (cause) => {
      throw Cause.squash(cause)
    },
    onSuccess: (model) => model,
  })

/** The model as a JSON value. */
export const encodeApiModel: (model: ApiModel) => Json = (model) =>
  Exit.match(Schema.encodeExit(ApiModel)(model), {
    onFailure: (cause) => {
      throw Cause.squash(cause)
    },
    onSuccess: (encoded) => encoded,
  })

/** By name; items sharing a name (a value beside a type) by kind, then by content, so input order never shows. */
const itemOrder: Order.Order<ApiItem> = Order.combineAll([
  Order.mapInput(Order.String, (item: ApiItem) => item.name),
  Order.mapInput(Order.String, (item: ApiItem) => item.kind),
  Order.mapInput(Order.String, canonicalKey),
])

const byName = <A extends ApiItem>(values: ReadonlyArray<A>): ReadonlyArray<A> => Arr.sort(values, itemOrder)

const sortItem = (item: ApiItem): ApiItem =>
  item.kind === 'namespace' ? { ...item, items: byName(item.items.map(sortItem)) } : item

const sortEntryPoint = (entryPoint: EntryPoint): EntryPoint => ({
  path: entryPoint.path,
  items: byName(entryPoint.items.map(sortItem)),
  locals: byName<TypeAliasItem>(entryPoint.locals),
  ...(entryPoint.reExports === undefined ? {} : { reExports: Arr.sort(entryPoint.reExports, Order.mapInput(Order.String, (reExport: ExternalReExport) => reExport.name)) }),
})

/** Orders entry points, exports and locals by code unit, so equal surfaces serialise to equal bytes. */
export const sortModel = (model: ApiModel): ApiModel => ({
  ...model,
  entryPoints: Arr.sort(
    model.entryPoints.map(sortEntryPoint),
    Order.mapInput(Order.String, (entryPoint: EntryPoint) => entryPoint.path),
  ),
})
