export { type Analysis, analyse } from './front-end/analyse.js'
export { AnalysisMessage } from './front-end/analysis-message.schema.js'
export { buildModel } from './front-end/build-model.js'
export {
  CompilerEmitter,
  type CompilerEmitterId,
  type DeclarationEmitter,
  IsolatedEmitter,
  type IsolatedEmitterId,
} from './front-end/declaration-emitter.service.js'
export { type DeclarationFile, Declarations, Diagnostic, Note, type PackageSource, Reported, type SourceEntryPoint } from './front-end/declarations.schema.js'
export { CompilerRejected, ManifestRejected, NoSourceEntry, NotIsolated, UnsupportedDeclaration } from './front-end/front-end-error.schema.js'
export { layer as isolatedEmitterLayer, OXC_TRANSFORM_PRODUCER } from './front-end/oxc-isolated-emitter.js'
export { FAMILY_SOURCE_CONDITION, readPackage, type ReadPackageRequest } from './front-end/read-package.js'
export { resolveMessages } from './front-end/resolve-messages.js'
export { Fallback, FastPath, Route } from './front-end/route.schema.js'
export {
  compilerEmitPolicy,
  type CompilerEmitPolicy,
  type CompilerEmitPolicyRequest,
  writeDerivedTsconfig,
  type DerivedTsconfigRequest,
  layer as compilerEmitterLayer,
  TYPESCRIPT_PRODUCER,
} from './front-end/typescript-7-compiler.js'
