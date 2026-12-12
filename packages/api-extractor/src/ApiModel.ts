/**
 * The versioned API model: one package's public surface as data.
 */
export {
  API_MODEL_SCHEMA_VERSION as SCHEMA_VERSION,
  ApiItem,
  ApiModel,
  ApiModelFromJsonText,
  type ClassItem,
  type EntryPoint,
  type EnumItem,
  type EnumMember,
  type FunctionItem,
  type InterfaceItem,
  type NamespaceItem,
  type Producer,
  sortModel as sort,
  TypeAliasItem,
  type VariableItem,
} from './model/api-model.schema.js'
export { serialiseApiModel as serialise } from './model/serialise.js'
export {
  type ArrayType,
  type CallMember,
  type FunctionType,
  type IntersectionType,
  KeywordName,
  type KeywordType,
  type LiteralType,
  Member,
  type MethodMember,
  normaliseType,
  type ObjectType,
  Parameter,
  type PropertyMember,
  type ReferenceType,
  Signature,
  type TextType,
  type TupleType,
  TypeExpr,
  typeKey,
  TypeParameter,
  type UnionType,
} from './model/type-expr.schema.js'
