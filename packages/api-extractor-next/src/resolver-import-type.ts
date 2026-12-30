import { Effect } from 'effect'
import type { Symbol } from 'typescript/async'
import type { Node, SourceFile } from 'typescript/ast'
import type { CompilerFailure } from './errors.schema.js'
import { UnwritableDeclaration } from './errors.schema.js'
import { isRelativeModuleSpecifier } from './module-specifier.js'
import { registerModuleEntity } from './resolver-namespace.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { ExportResolver, ResolverState } from './resolver-types.js'
import {
  declarationNameAt, importTypeUsesOf, moduleNamespaceNameOf, type ImportTypeUse,
} from './syntax.js'

export type ImportTypeTarget = { readonly targetId: string; readonly nestedQualifier: string }
type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }

const descriptorTargetOf = (
  state: ResolverState, use: ImportTypeUse, modulePath = use.modulePath,
): ImportTypeTarget => {
  if (use.exportName === '') {
    const descriptor = state.descriptors.ensure({
      modulePath,
      importKind: 'star',
      exportName: use.localName,
      localName: use.localName,
      isTypeOnly: !use.isTypeOf,
      synthetic: true,
    })
    return { targetId: descriptor.key, nestedQualifier: '' }
  }
  const descriptor = state.descriptors.ensure({
    modulePath,
    importKind: 'importType',
    exportName: use.exportName,
    localName: use.exportName,
    isTypeOnly: !use.isTypeOf,
    synthetic: true,
  })
  return { targetId: descriptor.key, nestedQualifier: use.nestedQualifier }
}

const unwritable = (state: ResolverState, source: ImportTypeSource, reason: string) =>
  UnwritableDeclaration.make({
    entryPoint: state.entryPoint,
    declaration: declarationNameAt({ sourceFile: source.sourceFile, node: source.use.node }),
    reason,
  })
const failUnwritable = (
  state: ResolverState, source: ImportTypeSource, reason: string,
): Effect.Effect<never, CompilerFailure> =>
  Effect.fail(unwritable(state, source, reason))
const unqualifiedTypeError = (
  state: ResolverState, source: ImportTypeSource,
): Effect.Effect<never, CompilerFailure> =>
  failUnwritable(
    state,
    source,
    '`import()` without a member is not a type under strict TypeScript; use `typeof import()` or name a member',
  )

const topSegmentOf = (exportName: string): string => exportName.split('.')[0] ?? exportName
const moduleSymbolOf = (
  state: ResolverState, source: ImportTypeSource,
): Effect.Effect<Symbol | undefined, CompilerFailure> =>
  state.compiler.symbolAt(source.use.moduleSpecifier)

const localImportTypeTargetOf = (
  state: ResolverState, resolveExport: ExportResolver, source: ImportTypeSource,
): Effect.Effect<ImportTypeTarget, CompilerFailure> =>
  Effect.gen(function* () {
    const moduleSymbol = yield* moduleSymbolOf(state, source)
    if (moduleSymbol === undefined) {
      return yield* failUnwritable(state, source, `the local module "${source.use.modulePath}" could not be resolved`)
    }
    const memberName = topSegmentOf(source.use.exportName)
    if (memberName === '') {
      const hint = moduleNamespaceNameOf(source.use.modulePath) || source.use.localName
      const targetId = yield* registerModuleEntity({
        context: state,
        resolution: { kind: 'module', moduleSymbol, namespaceExport: true, exportPath: source.use.modulePath },
        hint,
        resolveEntityId: resolveExport,
      })
      return { targetId, nestedQualifier: '' }
    }
    const members = yield* state.compiler.exportsOf(moduleSymbol)
    const member = members.find((symbol) => symbol.name === memberName)
    if (member === undefined) {
      return yield* failUnwritable(
        state, source, `the local module "${source.use.modulePath}" does not export "${memberName}"`,
      )
    }
    const resolution = yield* resolveExport(member)
    if (resolution.kind === 'entity') {
      return { targetId: resolution.entityId, nestedQualifier: source.use.nestedQualifier }
    }
    return descriptorTargetOf(state, source.use, resolution.modulePath)
  })

const importTypeTargetOf = (
  state: ResolverState,
  resolveExport: ExportResolver,
  source: ImportTypeSource,
): Effect.Effect<ImportTypeTarget | undefined, CompilerFailure> => {
  if (source.use.hasAttributes) {
    return isRelativeModuleSpecifier(source.use.modulePath)
      ? failUnwritable(
          state,
          source,
          `an import type with attributes of the relative module "${source.use.modulePath}" cannot be written without a relative module specifier`,
        )
      : Effect.undefined
  }
  if (source.use.exportName === '' && !source.use.isTypeOf) return unqualifiedTypeError(state, source)
  return state.compiler.resolvedModulePath(source.use.moduleSpecifier, source.sourceFile).pipe(
    Effect.flatMap((path) => {
      if (isLocalPathOf({ path, localPaths: state.localPaths })) {
        return localImportTypeTargetOf(state, resolveExport, source)
      }
      if (isRelativeModuleSpecifier(source.use.modulePath)) {
        return failUnwritable(
          state,
          source,
          `the relative module specifier "${source.use.modulePath}" could not be resolved to a package module and cannot be written`,
        )
      }
      return Effect.succeed(descriptorTargetOf(state, source.use))
    }),
  )
}

const importTypeSourcesOf = (files: ReadonlyArray<SourceFile>): ReadonlyArray<ImportTypeSource> =>
  files.flatMap((sourceFile) => importTypeUsesOf(sourceFile).map((use) => ({ use, sourceFile })))

const importTypeTargetsMap = (
  sources: ReadonlyArray<ImportTypeSource>, targets: ReadonlyArray<ImportTypeTarget | undefined>,
): ReadonlyMap<Node, ImportTypeTarget> => {
  const map = new Map<Node, ImportTypeTarget>()
  sources.forEach((source, index) => {
    const target = targets[index]
    if (target !== undefined) map.set(source.use.node, target)
  })
  return map
}

export const importTypeTargetsOf = (input: {
  readonly state: ResolverState
  readonly files: ReadonlyArray<SourceFile>
  readonly resolveExport: ExportResolver
}): Effect.Effect<ReadonlyMap<Node, ImportTypeTarget>, CompilerFailure> => {
  const sources = importTypeSourcesOf(input.files)
  return Effect.forEach(sources, (source) =>
    importTypeTargetOf(input.state, input.resolveExport, source),
  ).pipe(
    Effect.map((targets) => importTypeTargetsMap(sources, targets)),
  )
}
