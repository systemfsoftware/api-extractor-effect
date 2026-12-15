import { Array as Arr, Effect, HashMap, HashSet, Match, Option, Order, Ref } from 'effect'
import type {
  BindingPattern,
  Class,
  Directive,
  Expression,
  Function as FunctionNode,
  Statement,
  TSEnumDeclaration,
  TSEnumMember,
  TSEnumMemberName,
  TSInterfaceDeclaration,
  TSModuleBlock,
  TSModuleDeclaration,
  TSTypeAliasDeclaration,
  TSTypeAnnotation,
  VariableDeclarator,
} from 'oxc-parser'
import {
  API_MODEL_SCHEMA_VERSION,
  sortModel,
  type AnchorBase,
  type ApiItem,
  type ApiModel,
  type CoverageReason,
  type EntryPoint,
  type EnumMember,
  type PackageSurface,
  type TypeAliasItem,
} from '../model/api-model.schema.js'
import type { ItemMeta as AnchorMeta } from '../model/anchor.schema.js'
import type { AnalysisMessage } from '../model/message.schema.js'
import type { Member, Signature, TypeExpr, TypeParameter } from '../model/type-expr.schema.js'
import { ENGINE } from '../version.js'
import { literalTextOf, type Naming, type TypeContext, typeParameterNames, TypePrinting } from './canonical-type-text.js'
import { sortByKey, sortByName } from '../model/member-order.js'
import type { TSDocConfiguration } from '@microsoft/tsdoc'
import { declarationGraph, declaredOf, exportedNames, exportedSymbol, exportOrigin, grouped, namespaceSpacesOf, refuse, statementsIn, type Declaration, type Declared, type DeclarationGraph, type EntryDeclaration } from './declaration-graph.js'
import { DeclarationParser } from './declaration-parser.service.js'
import type { Declarations } from './declarations.schema.js'
import { UnsupportedDeclaration } from './front-end-error.schema.js'
import { messagesOfGraph } from './resolve-messages.js'
import { DeclarationReference, Meaning, Navigation } from '@microsoft/tsdoc/lib-commonjs/beta/DeclarationReference.js'
import { type DocComment, type ReleaseTag } from '../model/doc-comment.schema.js'
import { type ItemMeta, UNTAGGED, metaAt } from './doc-comment.js'
import { emptySourceIndex, type SourceIndex, type SourceKind, type SourceMeta } from './source-index.js'
import { TypeExprs } from './type-expr-of.js'

const { withNamesInScope, withNamespaceScope } = TypePrinting

const { classMembersOf, heritageOf, membersOf, superClassOf, signatureOf, typeExprOf, typeParametersOf } = TypeExprs

/** The item metadata the source index holds for the declaration this item was built from. */
const MODEL_TAGS: Record<Exclude<SourceMeta['releaseTag'], undefined>, ReleaseTag> = {
  internal: 'internal',
  alpha: 'alpha',
  beta: 'beta',
  public: 'public',
  untagged: 'none',
}

const withModelTag = (meta: SourceMeta): AnchorMeta & { readonly releaseTag?: ReleaseTag } => {
  const { releaseTag, ...rest } = meta
  return releaseTag === undefined ? rest : { ...rest, releaseTag: MODEL_TAGS[releaseTag] }
}

const metaOf = (context: TypeContext, name: string, kind: SourceKind): AnchorMeta & { readonly releaseTag?: ReleaseTag } =>
  withModelTag(context.index.metaOf(context.file, name, kind, [...context.namePath, name].join('.')))

const inNamespace = (context: TypeContext, name: string): TypeContext => ({ ...context, namePath: [...context.namePath, name] })

const named = (name: string | undefined): string => Option.getOrElse(Option.fromNullishOr(name), () => 'default')

const functionName = (node: FunctionNode): string => named(node.id?.name)

const classNodeName = (node: Class): string => named(node.id?.name)

const variableName = (declarator: VariableDeclarator): Option.Option<string> =>
  declarator.id.type === 'Identifier' ? Option.some(declarator.id.name) : Option.none()

const namespaceName = (node: TSModuleDeclaration): Option.Option<string> =>
  node.id.type === 'Identifier' ? Option.some(node.id.name) : Option.none()

type LocalDeclaration = {
  readonly key: string
  readonly file: string
  readonly name: string
  readonly declarations: ReadonlyArray<Declaration>
}

type VariableEntry = { readonly constant: boolean; readonly node: VariableDeclarator }

const MEANINGS: Readonly<Record<ApiItem['kind'], Meaning>> = {
  function: Meaning.Function,
  variable: Meaning.Variable,
  typeAlias: Meaning.TypeAlias,
  interface: Meaning.Interface,
  class: Meaning.Class,
  enum: Meaning.Enum,
  namespace: Meaning.Namespace,
}

const withExport = (base: DeclarationReference) => (name: string): DeclarationReference =>
  base.addNavigationStep(Navigation.Exports, DeclarationReference.escapeComponentString(name))

const overloaded = (reference: DeclarationReference): DeclarationReference => reference.withOverloadIndex(1)

const itemReference = (base: DeclarationReference) => (item: ApiItem): DeclarationReference =>
  item.kind === 'function'
    ? overloaded(withExport(base)(item.name).withMeaning(MEANINGS[item.kind]))
    : withExport(base)(item.name).withMeaning(MEANINGS[item.kind])

const memberReference = (base: DeclarationReference) => (name: string): DeclarationReference =>
  base.addNavigationStep(Navigation.Members, DeclarationReference.escapeComponentString(name)).withMeaning(Meaning.Member)

const descriptionOf = (docs: Option.Option<DocComment>, name: string): { readonly description?: string } =>
  Option.match(Option.flatMap(docs, (comment) => Arr.findFirst(comment.params, (param) => param.name === name)), {
    onNone: () => ({}),
    onSome: (param) => ({ description: param.text }),
  })

const describedParameters = (docs: Option.Option<DocComment>) => (signature: Signature): Signature => ({
  ...signature,
  parameters: signature.parameters.map((parameter) => Object.assign({}, parameter, descriptionOf(docs, parameter.name))),
})

const withMemberReference = (base: DeclarationReference) => (member: Member): Member =>
  member.kind === 'call' ? member : Object.assign({}, member, { canonicalReference: memberReference(base)(member.name).toString() })

const describedMember = (base: DeclarationReference) => (member: Member): Member => {
  const referencedMember = withMemberReference(base)(member)
  return referencedMember.kind === 'method'
    ? Object.assign({}, referencedMember, { signatures: describedSignatures(Option.fromNullishOr(referencedMember.docs))(referencedMember.signatures) })
    : referencedMember
}

const describedMembers = (base: DeclarationReference) => (members: ReadonlyArray<Member>): ReadonlyArray<Member> =>
  members.map(describedMember(base))

const describedSignatures = (docs: Option.Option<DocComment>) => (signatures: ReadonlyArray<Signature>): ReadonlyArray<Signature> =>
  signatures.map(describedParameters(docs))

const referenced = (base: DeclarationReference) => (item: ApiItem): ApiItem => {
  const reference = itemReference(base)(item)
  const docs = Option.fromNullishOr(item.docs)
  const common = { ...item, canonicalReference: reference.toString() }
  return Match.value(common).pipe(
    Match.when({ kind: 'function' }, (function_) => ({ ...function_, signatures: describedSignatures(docs)(function_.signatures) })),
    Match.when({ kind: 'interface' }, (iface) => ({ ...iface, members: describedMembers(reference)(iface.members) })),
    Match.when({ kind: 'class' }, (class_) => ({ ...class_, members: describedMembers(reference)(class_.members) })),
    Match.when({ kind: 'namespace' }, (namespace) => ({
      ...namespace,
      items: namespace.items.map(referenced(reference.withMeaning(undefined))),
    })),
    Match.orElse((other) => other),
  )
}

const KEY_DELIMITER = '\u0000'

const localKey = (file: string, name: string): string => `${KEY_DELIMITER}${file}${KEY_DELIMITER}${name}${KEY_DELIMITER}`

const localKeyParts = (key: string): ReadonlyArray<string> => key.split(KEY_DELIMITER)

const localKeyFile = (key: string): string => Option.getOrElse(Arr.get(localKeyParts(key), 1), () => '')

const localKeyName = (key: string): string => Option.getOrElse(Arr.get(localKeyParts(key), 2), () => '')

const keyOrder: Order.Order<string> = Order.combineAll([
  Order.mapInput(Order.String, localKeyFile),
  Order.mapInput(Order.String, localKeyName),
])

const nameCandidate = (base: string, attempt: number): string => (attempt === 1 ? base : `${base}_${attempt}`)

const freeName = (base: string, attempt: number, used: HashSet.HashSet<string>): string =>
  HashSet.has(used, nameCandidate(base, attempt)) ? freeName(base, attempt + 1, used) : nameCandidate(base, attempt)

type NameAssignment = { readonly assigned: HashMap.HashMap<string, string>; readonly used: HashSet.HashSet<string> }

const assignNames = (exported: ReadonlyArray<string>, reachable: HashMap.HashMap<string, LocalDeclaration>): HashMap.HashMap<string, string> =>
  Arr.reduce<string, NameAssignment>(
    Arr.sort(HashMap.keys(reachable), keyOrder),
    { assigned: HashMap.empty(), used: HashSet.fromIterable(exported) },
    (state, key) => {
      const name = freeName(localKeyName(key), 1, state.used)
      return { assigned: HashMap.set(state.assigned, key, name), used: HashSet.add(state.used, name) }
    },
  ).assigned

const replaceNames = (text: string, rename: HashMap.HashMap<string, string>): string =>
  Arr.reduce(HashMap.toEntries(rename), text, (accumulated, [key, name]) => accumulated.replaceAll(key, () => name))

const constraintField = (parameter: TypeParameter, rename: HashMap.HashMap<string, string>): Pick<TypeParameter, 'constraint'> =>
  Option.match(Option.fromNullishOr(parameter.constraint), { onNone: () => ({}), onSome: (constraint) => ({ constraint: renameType(constraint, rename) }) })

const defaultField = (parameter: TypeParameter, rename: HashMap.HashMap<string, string>): Pick<TypeParameter, 'default'> =>
  Option.match(Option.fromNullishOr(parameter.default), { onNone: () => ({}), onSome: (fallback) => ({ default: renameType(fallback, rename) }) })

const modifierFields = (parameter: TypeParameter): Pick<TypeParameter, 'modifiers'> =>
  parameter.modifiers === undefined ? {} : { modifiers: parameter.modifiers }

const renameTypeParameter = (parameter: TypeParameter, rename: HashMap.HashMap<string, string>): TypeParameter => ({
  name: parameter.name,
  ...modifierFields(parameter),
  ...constraintField(parameter, rename),
  ...defaultField(parameter, rename),
})

const renameSignature = (signature: Signature, rename: HashMap.HashMap<string, string>): Signature => ({
  typeParameters: signature.typeParameters.map((parameter) => renameTypeParameter(parameter, rename)),
  parameters: signature.parameters.map((parameter) => ({ ...parameter, type: renameType(parameter.type, rename) })),
  returns: renameType(signature.returns, rename),
})

const renameMember = (member: Member, rename: HashMap.HashMap<string, string>): Member =>
  Match.value(member).pipe(
    Match.when({ kind: 'property' }, (property) => ({ ...property, type: renameType(property.type, rename) })),
    Match.when({ kind: 'method' }, (method) => ({ ...method, signatures: method.signatures.map((signature) => renameSignature(signature, rename)) })),
    Match.when({ kind: 'call' }, (call) => ({ kind: 'call' as const, signature: renameSignature(call.signature, rename) })),
    Match.exhaustive,
  )

const renameReference = (reference: TypeExpr & { readonly kind: 'reference' }, rename: HashMap.HashMap<string, string>): TypeExpr => {
  const args = reference.args.map((argument) => renameType(argument, rename))
  return Option.match(Option.fromNullishOr(reference.module), {
    onSome: () => ({ ...reference, args }),
    onNone: () => ({ ...reference, name: replaceNames(reference.name, rename), args }),
  })
}

const renameType = (type: TypeExpr, rename: HashMap.HashMap<string, string>): TypeExpr =>
  Match.value(type).pipe(
    Match.when({ kind: 'reference' }, (reference) => renameReference(reference, rename)),
    Match.when({ kind: 'union' }, (union) => ({ ...union, members: union.members.map((member) => renameType(member, rename)) })),
    Match.when({ kind: 'intersection' }, (intersection) => ({ ...intersection, members: intersection.members.map((member) => renameType(member, rename)) })),
    Match.when({ kind: 'array' }, (array) => ({ ...array, element: renameType(array.element, rename) })),
    Match.when({ kind: 'tuple' }, (tuple) => ({ ...tuple, elements: tuple.elements.map((element) => renameType(element, rename)) })),
    Match.when({ kind: 'function' }, (function_) => ({ kind: 'function' as const, signature: renameSignature(function_.signature, rename) })),
    Match.when({ kind: 'object' }, (object) => ({ kind: 'object' as const, members: object.members.map((member) => renameMember(member, rename)) })),
    Match.when({ kind: 'text' }, (text) => ({ kind: 'text' as const, text: replaceNames(text.text, rename) })),
    Match.when({ kind: 'keyword' }, (keyword) => keyword),
    Match.when({ kind: 'literal' }, (literal) => literal),
    Match.exhaustive,
  )

const renameAlias = (alias: TypeAliasItem, rename: HashMap.HashMap<string, string>): TypeAliasItem =>
  Object.assign({}, alias, {
    kind: 'typeAlias' as const,
    name: Option.getOrElse(HashMap.get(rename, alias.name), () => alias.name),
    typeParameters: alias.typeParameters.map((parameter) => renameTypeParameter(parameter, rename)),
    type: renameType(alias.type, rename),
  })

const renameItem = (item: ApiItem, rename: HashMap.HashMap<string, string>): ApiItem =>
  Match.value(item).pipe(
    Match.when({ kind: 'namespace' }, (namespace) => ({ ...namespace, items: namespace.items.map((nested) => renameItem(nested, rename)) })),
    Match.when({ kind: 'function' }, (function_) => ({ ...function_, signatures: function_.signatures.map((signature) => renameSignature(signature, rename)) })),
    Match.when({ kind: 'variable' }, (variable) => ({ ...variable, type: renameType(variable.type, rename) })),
    Match.when({ kind: 'typeAlias' }, (alias) => renameAlias(alias, rename)),
    Match.when({ kind: 'interface' }, (iface) => ({
      ...iface,
      typeParameters: iface.typeParameters.map((parameter) => renameTypeParameter(parameter, rename)),
      extends: iface.extends.map((extended) => renameType(extended, rename)),
      members: iface.members.map((member) => renameMember(member, rename)),
    })),
    Match.when({ kind: 'class' }, (class_) => ({
      ...class_,
      typeParameters: class_.typeParameters.map((parameter) => renameTypeParameter(parameter, rename)),
      extends: class_.extends.map((extended) => renameType(extended, rename)),
      implements: class_.implements.map((implemented) => renameType(implemented, rename)),
      members: class_.members.map((member) => renameMember(member, rename)),
    })),
    Match.when({ kind: 'enum' }, (enumeration) => enumeration),
    Match.exhaustive,
  )

const addExportedName = (index: HashMap.HashMap<string, string>, key: string, name: string): HashMap.HashMap<string, string> =>
  HashMap.has(index, key) ? index : HashMap.set(index, key, name)

const reverseIndex = (graph: DeclarationGraph, file: string, exported: ReadonlyArray<string>): HashMap.HashMap<string, string> =>
  Arr.reduce(exported, HashMap.empty<string, string>(), (index, name) =>
    Option.match(exportedSymbol(graph, file, name), {
      onNone: () => index,
      onSome: (symbol) =>
        Match.value(symbol).pipe(
          Match.when({ kind: 'local' }, (local) => addExportedName(index, localKey(local.file, local.name), name)),
          Match.orElse(() => index),
        ),
    }))

const recordLocal = (
  reachable: Ref.Ref<HashMap.HashMap<string, LocalDeclaration>>,
  file: string,
  name: string,
  declarations: ReadonlyArray<Declaration>,
): Effect.Effect<string> =>
  Effect.as(
    Ref.update(reachable, (known): HashMap.HashMap<string, LocalDeclaration> =>
      HashMap.set(known, localKey(file, name), { key: localKey(file, name), file, name, declarations })),
    localKey(file, name),
  )

const localNameOf = (
  reachable: Ref.Ref<HashMap.HashMap<string, LocalDeclaration>>,
  exported: HashMap.HashMap<string, string>,
  file: string,
  name: string,
  declarations: ReadonlyArray<Declaration>,
): Effect.Effect<string> =>
  Option.match(HashMap.get(exported, localKey(file, name)), {
    onNone: () => recordLocal(reachable, file, name, declarations),
    onSome: (exportName) => Effect.succeed(exportName),
  })

const functionsIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<FunctionNode> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'function' }, (declared) => Option.some(declared.node)),
        Match.orElse(() => Option.none()),
      )),
  )

const interfacesIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<TSInterfaceDeclaration> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'interface' }, (declared) => Option.some(declared.node)),
        Match.orElse(() => Option.none()),
      )),
  )

const classesIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<Class> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'class' }, (declared) => Option.some(declared.node)),
        Match.orElse(() => Option.none()),
      )),
  )

const typeAliasesIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<TSTypeAliasDeclaration> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'typeAlias' }, (declared) => Option.some(declared.node)),
        Match.orElse(() => Option.none()),
      )),
  )

const variablesIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<VariableEntry> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'variable' }, (declared) => Option.some({ constant: declared.constant, node: declared.node })),
        Match.orElse(() => Option.none()),
      )),
  )

const enumsIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<TSEnumDeclaration> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'enum' }, (declared) => Option.some(declared.node)),
        Match.orElse(() => Option.none()),
      )),
  )

const namespacesIn = (declarations: ReadonlyArray<Declaration>): ReadonlyArray<TSModuleDeclaration> =>
  Arr.getSomes(
    declarations.map((declaration) =>
      Match.value(declaration.declared).pipe(
        Match.when({ kind: 'namespace' }, (declared) => Option.some(declared.node)),
        Match.orElse(() => Option.none()),
      )),
  )

const typeAliasItem = (context: TypeContext, node: TSTypeAliasDeclaration, name: string, meta: ItemMeta): Effect.Effect<TypeAliasItem, UnsupportedDeclaration> =>
  Effect.gen(function* () {
    const inner = withNamesInScope(context, typeParameterNames(node.typeParameters))
    const typeParameters = yield* typeParametersOf(inner, node.typeParameters)
    const type = yield* typeExprOf(inner, node.typeAnnotation)
    return Object.assign({}, meta, { kind: 'typeAlias' as const, name, typeParameters, type, ...metaOf(context, node.id.name, 'typeAlias') })
  })

const declarationSignatureOf = (context: TypeContext, node: FunctionNode) =>
  signatureOf(context, node.typeParameters, node.params, node.returnType)

const functionItemOf = (
  context: TypeContext,
  nodes: ReadonlyArray<FunctionNode>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(nodes, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: (present) =>
      Effect.asSome(
        Effect.map(Effect.forEach(present, (node) => declarationSignatureOf(context, node)), (signatures): ApiItem =>
          Object.assign({}, meta, { kind: 'function' as const, name, signatures, ...metaOf(context, functionName(Arr.headNonEmpty(present)), 'function') }),
        ),
      ),
  })

const memberSortName = (member: Member): string => ('name' in member ? member.name : '')

const interfaceItemOf = (
  context: TypeContext,
  nodes: ReadonlyArray<TSInterfaceDeclaration>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(nodes, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: (present) =>
      Effect.asSome(
        Effect.gen(function* () {
          const first = Arr.headNonEmpty(present)
          const inner = withNamesInScope(context, typeParameterNames(first.typeParameters))
          const typeParameters = yield* typeParametersOf(inner, first.typeParameters)
          const extending = yield* Effect.forEach(present, (node) => Effect.forEach(node.extends, (heritage) => heritageOf(inner, heritage)))
          const members = yield* Effect.forEach(present, (node) => membersOf(inner, node.body.body))
          const item: ApiItem = Object.assign({}, meta, {
            kind: 'interface' as const,
            name,
            typeParameters,
            extends: extending.flat(),
            members: sortByKey(memberSortName)(members.flat()),
            ...metaOf(context, first.id.name, 'interface'),
          })
          return item
        }),
      ),
  })

const implementedClauses = (context: TypeContext, node: Class) =>
  Effect.forEach(node.implements ?? [], (clause) => heritageOf(context, clause))

const extendsOf = (context: TypeContext, node: Class): Effect.Effect<ReadonlyArray<TypeExpr>, UnsupportedDeclaration> =>
  Option.match(Option.fromNullishOr(node.superClass), {
    onNone: () => Effect.succeed<ReadonlyArray<TypeExpr>>([]),
    onSome: (superClass) => Effect.map(superClassOf(context, superClass, node.superTypeArguments), (extended) => [extended]),
  })

const classItemOf = (
  context: TypeContext,
  nodes: ReadonlyArray<Class>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(nodes, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: ([node]) =>
      Effect.asSome(
        Effect.gen(function* () {
          const inner = withNamesInScope(context, typeParameterNames(node.typeParameters))
          const typeParameters = yield* typeParametersOf(inner, node.typeParameters)
          const extended = yield* extendsOf(inner, node)
          const implemented = yield* implementedClauses(inner, node)
          const members = yield* classMembersOf(inner, node.body.body)
          const item: ApiItem = Object.assign({}, meta, {
            kind: 'class' as const,
            name,
            abstract: node.abstract ?? false,
            typeParameters,
            extends: extended,
            implements: implemented,
            members: sortByKey(memberSortName)(members),
            ...metaOf(context, classNodeName(node), 'class'),
          })
          return item
        }),
      ),
  })

const typeAliasItemOf = (
  context: TypeContext,
  nodes: ReadonlyArray<TSTypeAliasDeclaration>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(nodes, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: ([node]) => Effect.asSome(typeAliasItem(context, node, name, meta)),
  })

const declaredAnnotation = (pattern: BindingPattern): Option.Option<TSTypeAnnotation> =>
  Match.value(pattern).pipe(
    Match.when({ type: 'Identifier' }, (identifier) => Option.fromNullishOr(identifier.typeAnnotation)),
    Match.orElse(() => Option.none()),
  )

const variableType = (context: TypeContext, declarator: VariableDeclarator): Effect.Effect<TypeExpr, UnsupportedDeclaration> =>
  Option.match(declaredAnnotation(declarator.id), {
    onSome: (annotation) => typeExprOf(context, annotation.typeAnnotation),
    onNone: () =>
      Option.match(Option.fromNullishOr(declarator.init), {
        onNone: () => refuse(context.file, 'a variable declaration without a type'),
        onSome: (value) =>
          Option.match(literalTextOf(value), {
            onNone: () => refuse(context.file, 'a variable initialiser that is not a literal'),
            onSome: (text) => Effect.succeed<TypeExpr>({ kind: 'literal', text }),
          }),
      }),
  })

const variableItemOf = (
  context: TypeContext,
  entries: ReadonlyArray<VariableEntry>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(entries, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: ([variable]) =>
      Effect.asSome(
        Effect.map(variableType(context, variable.node), (type): ApiItem =>
          Object.assign({}, meta, {
            kind: 'variable' as const,
            name,
            constant: variable.constant,
            type,
            ...metaOf(context, Option.getOrElse(variableName(variable.node), () => name), 'variable'),
          }),
        ),
      ),
  })

const enumMemberNameOf = (context: TypeContext, id: TSEnumMemberName): Effect.Effect<string, UnsupportedDeclaration> =>
  Match.value(id).pipe(
    Match.when({ type: 'Identifier' }, (identifier) => Effect.succeed(identifier.name)),
    Match.when({ type: 'Literal', value: Match.string }, (literal) => Effect.succeed(literal.value)),
    Match.orElse(() => refuse(context.file, `a ${id.type} enum member name`)),
  )

const memberValue = (context: TypeContext, name: string, initializer: Expression | null): Effect.Effect<Pick<EnumMember, 'value'>, UnsupportedDeclaration> =>
  Option.match(Option.fromNullishOr(initializer), {
    onNone: () => Effect.succeed({}),
    onSome: (expression) =>
      Option.match(literalTextOf(expression), {
        onNone: () => refuse(context.file, `enum member \`${name}\` with a computed value`),
        onSome: (value) => Effect.succeed({ value }),
      }),
  })

const enumMemberOf = (context: TypeContext, member: TSEnumMember): Effect.Effect<EnumMember, UnsupportedDeclaration> =>
  Effect.flatMap(enumMemberNameOf(context, member.id), (name) =>
    Effect.map(memberValue(context, name, member.initializer), (value): EnumMember => ({ ...metaAt(context)(member.start), name, ...value })))

const duplicateEnumMember = (seen: HashSet.HashSet<string>, member: EnumMember): Option.Option<string> =>
  Option.liftPredicate(member.name, (name) => HashSet.has(seen, name))

type EnumMemberScan = { readonly seen: HashSet.HashSet<string>; readonly duplicate: Option.Option<string> }

const scanEnumMember = (state: EnumMemberScan, member: EnumMember): EnumMemberScan =>
  Option.match(state.duplicate, {
    onSome: () => state,
    onNone: () => Option.match(duplicateEnumMember(state.seen, member), {
      onNone: () => ({ seen: HashSet.add(state.seen, member.name), duplicate: Option.none() }),
      onSome: (name) => ({ seen: state.seen, duplicate: Option.some(name) }),
    }),
  })

const duplicatedMemberName = (members: ReadonlyArray<EnumMember>): Option.Option<string> =>
  Arr.reduce(members, { seen: HashSet.empty<string>(), duplicate: Option.none<string>() }, scanEnumMember).duplicate

const enumMembersOf = (
  context: TypeContext,
  nodes: ReadonlyArray<TSEnumDeclaration>,
): Effect.Effect<ReadonlyArray<EnumMember>, UnsupportedDeclaration> =>
  Effect.flatMap(
    Effect.forEach(nodes.flatMap((node) => node.body.members), (member) => enumMemberOf(context, member)),
    (members) =>
      Option.match(duplicatedMemberName(members), {
        onNone: () => Effect.succeed(context.enumMemberOrder === 'preserve' ? members : sortByName(members)),
        onSome: (name) => refuse(context.file, `enum member \`${name}\` declared twice`),
      }),
  )

const enumItemOf = (
  context: TypeContext,
  nodes: ReadonlyArray<TSEnumDeclaration>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(nodes, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: (present) =>
      Effect.asSome(
        Effect.map(enumMembersOf(context, present), (members): ApiItem =>
          Object.assign({}, meta, {
            kind: 'enum' as const,
            name,
            const: Arr.headNonEmpty(present).const,
            members,
            ...metaOf(context, Arr.headNonEmpty(present).id.name, 'enum'),
          }),
        ),
      ),
  })

const namespaceItemOf = (
  context: TypeContext,
  nodes: ReadonlyArray<TSModuleDeclaration>,
  name: string,
  meta: ItemMeta,
): Effect.Effect<Option.Option<ApiItem>, UnsupportedDeclaration> =>
  Arr.match(nodes, {
    onEmpty: () => Effect.succeedNone,
    onNonEmpty: (present) => {
      const declared = Option.getOrElse(namespaceName(Arr.headNonEmpty(present)), () => name)
      return Effect.asSome(
        Effect.map(namespaceBodyItems(inNamespace(context, declared), present.map((node) => node.body ?? null)), (items): ApiItem =>
          Object.assign({}, meta, { kind: 'namespace' as const, name, items, ...metaOf(context, declared, 'namespace') }),
        ),
      )
    },
  })

const byGroupName: Order.Order<readonly [string, ReadonlyArray<Declaration>]> = Order.mapInput(Order.String, ([name]) => name)

const itemsOfGroups = (
  context: TypeContext,
  groups: HashMap.HashMap<string, ReadonlyArray<Declaration>>,
): Effect.Effect<ReadonlyArray<ApiItem>, UnsupportedDeclaration> =>
  Effect.map(
    Effect.forEach(Arr.sort(HashMap.toEntries(groups), byGroupName), ([name, declarations]) => itemsOfDeclarations(context, declarations, name)),
    (items) => items.flat(),
  )

const namespaceBodyItems = (
  context: TypeContext,
  bodies: ReadonlyArray<TSModuleBlock | null>,
): Effect.Effect<ReadonlyArray<ApiItem>, UnsupportedDeclaration> =>
  Effect.flatMap(bodyDeclarations(context, bodies), (groups) =>
    itemsOfGroups(withNamespaceScope(context, namespaceSpacesOf(bodies)), groups))

const bodyDeclarations = (
  context: TypeContext,
  bodies: ReadonlyArray<TSModuleBlock | null>,
): Effect.Effect<HashMap.HashMap<string, ReadonlyArray<Declaration>>, UnsupportedDeclaration> =>
  Effect.map(
    Effect.forEach(statementsIn(bodies), (statement) => statementDeclarations(context, statement)),
    (all) => grouped(all.flat().map((declaration) => [declaration.declared.name, declaration] as const)),
  )

const declaredEntry = (declared: Declared, statementStart: number): Declaration => ({ declared, statementStart })

const statementDeclarations = (
  context: TypeContext,
  statement: Directive | Statement,
): Effect.Effect<ReadonlyArray<Declaration>, UnsupportedDeclaration> =>
  Match.value(statement).pipe(
    Match.when({ type: 'ExportNamedDeclaration' }, (declaration) =>
      Option.match(Option.fromNullishOr(declaration.declaration), {
        onNone: () => Effect.succeed<ReadonlyArray<Declaration>>([]),
        onSome: (inner) => statementDeclarations(context, inner),
      })),
    Match.when({ type: 'TSImportEqualsDeclaration' }, () => refuse(context.file, '`import =`')),
    Match.orElse((node) => Effect.map(declaredOf(node, context.file), (declared) => declared.map((item) => declaredEntry(item, node.start)))),
  )

const firstStart = (declarations: ReadonlyArray<Declaration>): number =>
  Option.getOrElse(Option.map(Arr.head(declarations), (declaration) => declaration.statementStart), () => 0)

const itemsOfDeclarations = (context: TypeContext, declarations: ReadonlyArray<Declaration>, name: string): Effect.Effect<ReadonlyArray<ApiItem>, UnsupportedDeclaration> => {
  const meta = metaAt(context)(firstStart(declarations))
  return Effect.map(
    Effect.all([
      functionItemOf(context, functionsIn(declarations), name, meta),
      interfaceItemOf(context, interfacesIn(declarations), name, meta),
      classItemOf(context, classesIn(declarations), name, meta),
      typeAliasItemOf(context, typeAliasesIn(declarations), name, meta),
      variableItemOf(context, variablesIn(declarations), name, meta),
      enumItemOf(context, enumsIn(declarations), name, meta),
      namespaceItemOf(context, namespacesIn(declarations), name, meta),
    ]),
    Arr.getSomes,
  )
}

const itemsForFile = (
  graph: DeclarationGraph,
  contextFor: (file: string) => TypeContext,
  file: string,
  visited: HashSet.HashSet<string>,
): Effect.Effect<ReadonlyArray<ApiItem>, UnsupportedDeclaration> =>
  HashSet.has(visited, file)
    ? Effect.succeed<ReadonlyArray<ApiItem>>([])
    : Effect.map(
        Effect.forEach(exportedNames(graph, file), (name) => itemsForExport(graph, contextFor, file, name, HashSet.add(visited, file))),
        (items) => items.flat(),
      )

const itemsForExport = (
  graph: DeclarationGraph,
  contextFor: (file: string) => TypeContext,
  entryFile: string,
  name: string,
  visited: HashSet.HashSet<string>,
): Effect.Effect<ReadonlyArray<ApiItem>, UnsupportedDeclaration> =>
  Option.match(exportedSymbol(graph, entryFile, name), {
    onNone: () => refuse(Option.getOrElse(exportOrigin(graph, entryFile, name), () => entryFile), `\`export { ${name} }\`, which names no declaration`),
    onSome: (symbol) =>
      Match.value(symbol).pipe(
        Match.when({ kind: 'external' }, (external) => refuse(external.file, `re-export of "${name}" from "${external.module}"`)),
        Match.when({ kind: 'local' }, (local) => itemsOfDeclarations(contextFor(local.file), local.declarations, name)),
        Match.when({ kind: 'namespace' }, (namespace) => {
          const origin = Option.getOrElse(exportOrigin(graph, entryFile, name), () => entryFile)
          const anchorMeta = withModelTag(contextFor(origin).index.reExportMetaOf(origin, name))
          return Effect.map(itemsForFile(graph, contextFor, namespace.file, visited), (items): ReadonlyArray<ApiItem> => [
            Object.assign({}, UNTAGGED, anchorMeta, { kind: 'namespace' as const, name, items }),
          ])
        }),
        Match.exhaustive,
      ),
  })

type PendingAlias = { readonly local: LocalDeclaration; readonly node: TSTypeAliasDeclaration }

const pendingAliasOf = (done: HashMap.HashMap<string, TypeAliasItem>) => (local: LocalDeclaration): Option.Option<PendingAlias> =>
  HashMap.has(done, local.key) ? Option.none() : Option.map(Arr.head(typeAliasesIn(local.declarations)), (node) => ({ local, node }))

const buildOneLocal = (
  contextFor: (file: string) => TypeContext,
  built: Ref.Ref<HashMap.HashMap<string, TypeAliasItem>>,
  { local, node }: PendingAlias,
): Effect.Effect<void, UnsupportedDeclaration> =>
  Effect.flatMap(typeAliasItem(contextFor(local.file), node, local.key, UNTAGGED), (item) => Ref.update(built, HashMap.set(local.key, item)))

const buildReachableLocals = (
  contextFor: (file: string) => TypeContext,
  reachable: Ref.Ref<HashMap.HashMap<string, LocalDeclaration>>,
  built: Ref.Ref<HashMap.HashMap<string, TypeAliasItem>>,
): Effect.Effect<void, UnsupportedDeclaration> => {
  const drain = (): Effect.Effect<void, UnsupportedDeclaration> =>
    Effect.gen(function* () {
      const known = yield* Ref.get(reachable)
      const done = yield* Ref.get(built)
      return yield* Arr.match(
        known.pipe(HashMap.values, Arr.fromIterable, Arr.map(pendingAliasOf(done)), Arr.getSomes),
        {
          onEmpty: () => Effect.void,
          onNonEmpty: (pending) => Effect.flatMap(Effect.forEach(pending, (alias) => buildOneLocal(contextFor, built, alias)), () => drain()),
        },
      )
    })
  return drain()
}

const buildEntry = (
  graph: DeclarationGraph,
  sourceIndex: SourceIndex,
  entry: EntryDeclaration,
  packageName: string,
  tsdocConfiguration: TSDocConfiguration | undefined,
  enumMemberOrder: 'by-name' | 'preserve',
): Effect.Effect<EntryPoint, UnsupportedDeclaration> =>
  Effect.gen(function* () {
    const file = entry.declarationFile
    const exported = exportedNames(graph, file)
    const index = reverseIndex(graph, file, exported)
    const reachable = yield* Ref.make(HashMap.empty<string, LocalDeclaration>())
    const built = yield* Ref.make(HashMap.empty<string, TypeAliasItem>())
    const naming: Naming = { localNameOf: (at, name, declarations) => localNameOf(reachable, index, at, name, declarations) }
    const contextFor = (at: string): TypeContext => ({
      graph,
      file: at,
      naming,
      namesInScope: HashSet.empty(),
      valuesInScope: HashSet.empty(),
      index: sourceIndex,
      namePath: [],
      tsdocConfiguration,
      enumMemberOrder,
    })
    const items = yield* Effect.forEach(exported, (name) => itemsForExport(graph, contextFor, file, name, HashSet.empty()))
    yield* buildReachableLocals(contextFor, reachable, built)
    const rename = assignNames(exported, yield* Ref.get(reachable))
    const locals = (yield* Ref.get(built)).pipe(HashMap.values, Arr.fromIterable, Arr.map((alias) => renameAlias(alias, rename)))
    const renamed = items.flat().map((item) => renameItem(item, rename))
    return {
      path: entry.exportPath,
      target: entry.target ?? { key: entry.exportPath, condition: null, path: entry.declarationFile },
      items: renamed.map(referenced(DeclarationReference.package(packageName))),
      locals,
    }
  })

const unmappedReason = (entryPath: string, itemPath: ReadonlyArray<string>, item: ApiItem): ReadonlyArray<CoverageReason> =>
  item.anchor === null
    ? [{ kind: 'unmapped-anchor', detail: `the entry point "${entryPath}" holds \`${itemPath.join('.')}\` without a source anchor` }]
    : []

const nestedReasons = (entryPath: string, itemPath: ReadonlyArray<string>, item: ApiItem): ReadonlyArray<CoverageReason> =>
  item.kind === 'namespace' ? Arr.flatMap(item.items, (child) => itemReasons(entryPath, itemPath, child)) : []

/** The coverage reason an item adds when the source index could not map it back to a declaration. */
const itemReasons = (entryPath: string, prefix: ReadonlyArray<string>, item: ApiItem): ReadonlyArray<CoverageReason> => {
  const itemPath = [...prefix, item.name]
  return [...unmappedReason(entryPath, itemPath, item), ...nestedReasons(entryPath, itemPath, item)]
}

const entryReasons = (entry: EntryPoint): ReadonlyArray<CoverageReason> => Arr.flatMap(entry.items, (item) => itemReasons(entry.path, [], item))

export type ModelOfGraphRequest = {
  readonly graph: DeclarationGraph
  readonly producer: Declarations['producer']
  readonly package: PackageSurface
  readonly anchorBase: AnchorBase
  readonly index: SourceIndex
  readonly messages: ReadonlyArray<AnalysisMessage>
  /** Reasons the analysis already knows: parse failures and empty patterns. */
  readonly reasons: ReadonlyArray<CoverageReason>
  readonly tsdocConfiguration: TSDocConfiguration | undefined
  readonly enumMemberOrder: 'by-name' | 'preserve' | undefined
}

export const modelOfGraph = (request: ModelOfGraphRequest): Effect.Effect<ApiModel, UnsupportedDeclaration, DeclarationParser> =>
  Effect.map(
    Effect.forEach(request.graph.entryPoints, (entry) =>
      buildEntry(request.graph, request.index, entry, request.package.name, request.tsdocConfiguration, request.enumMemberOrder ?? 'by-name'),
    ),
    (entryPoints) => {
      const reasons = [...request.reasons, ...Arr.flatMap(entryPoints, entryReasons)]
      return sortModel({
      schemaVersion: API_MODEL_SCHEMA_VERSION,
      producer: { engine: ENGINE, declarations: request.producer },
      package: request.package,
      anchorBase: request.anchorBase,
      entryPoints,
      messages: request.messages,
      coverage: { complete: reasons.length === 0, reasons },
    })
  })

/** The surface a model built from declarations alone can name: no manifest facts are available. */
const declaredSurface = (declarations: Declarations): PackageSurface => ({
  name: declarations.package.name,
  version: declarations.package.version,
  exports: [],
  imports: [],
})

export const buildModel = (declarations: Declarations): Effect.Effect<ApiModel, UnsupportedDeclaration, DeclarationParser> =>
  Effect.flatMap(declarationGraph(declarations), (graph) =>
    Effect.flatMap(messagesOfGraph(graph, emptySourceIndex), (messages) =>
      modelOfGraph({
        graph,
        producer: declarations.producer,
        package: declaredSurface(declarations),
        anchorBase: 'package',
        index: emptySourceIndex,
        messages,
        reasons: [],
        tsdocConfiguration: undefined,
        enumMemberOrder: 'by-name',
      }),
    ),
  )
