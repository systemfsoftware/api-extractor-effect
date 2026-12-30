import { Effect } from 'effect'
import type { Node, SourceFile } from 'typescript/ast'
import type { CompilerFailure } from './errors.schema.js'
import { UnwritableDeclaration } from './errors.schema.js'
import { isLocalPathOf } from './resolver-symbol.js'
import type { ResolverState } from './resolver-types.js'
import { declarationNameAt, importTypeUsesOf, type ImportTypeUse } from './syntax.js'

export type ImportTypeTarget = { readonly targetId: string; readonly nestedQualifier: string }
type ImportTypeSource = { readonly use: ImportTypeUse; readonly sourceFile: SourceFile }

const descriptorTargetOf = (state: ResolverState, use: ImportTypeUse): ImportTypeTarget => {
  if (use.exportName === '') {
    const descriptor = state.descriptors.ensure({
      modulePath: use.modulePath,
      importKind: 'star',
      exportName: use.localName,
      localName: use.localName,
      isTypeOnly: !use.isTypeOf,
      synthetic: true,
    })
    return { targetId: descriptor.key, nestedQualifier: '' }
  }
  const descriptor = state.descriptors.ensure({
    modulePath: use.modulePath,
    importKind: 'importType',
    exportName: use.exportName,
    localName: use.exportName,
    isTypeOnly: !use.isTypeOf,
    synthetic: true,
  })
  return { targetId: descriptor.key, nestedQualifier: use.nestedQualifier }
}

const unqualifiedTypeError = (
  state: ResolverState, source: ImportTypeSource,
): Effect.Effect<never, CompilerFailure> =>
  Effect.fail(UnwritableDeclaration.make({
    entryPoint: state.entryPoint,
    declaration: declarationNameAt({ sourceFile: source.sourceFile, node: source.use.node }),
    reason: '`import()` without a member is not a type under strict TypeScript; use `typeof import()` or name a member',
  }))

const importTypeTargetOf = (
  state: ResolverState, source: ImportTypeSource,
): Effect.Effect<ImportTypeTarget | undefined, CompilerFailure> => {
  if (source.use.hasAttributes) return Effect.undefined
  if (source.use.exportName === '' && !source.use.isTypeOf) return unqualifiedTypeError(state, source)
  return state.compiler.resolvedModulePath(source.use.moduleSpecifier, source.sourceFile).pipe(
    Effect.map((path) =>
      isLocalPathOf({ path, localPaths: state.localPaths }) ? undefined : descriptorTargetOf(state, source.use)),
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
}): Effect.Effect<ReadonlyMap<Node, ImportTypeTarget>, CompilerFailure> => {
  const sources = importTypeSourcesOf(input.files)
  return Effect.forEach(sources, (source) => importTypeTargetOf(input.state, source)).pipe(
    Effect.map((targets) => importTypeTargetsMap(sources, targets)),
  )
}
