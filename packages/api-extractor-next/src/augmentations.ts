import { Effect, Order } from 'effect'
import {
  SyntaxKind, isExportDeclaration, isExternalModule, isExternalModuleReference, isImportDeclaration,
  isImportEqualsDeclaration, isModuleDeclaration, isStringLiteral, isVariableStatement,
  type ModuleDeclaration, type Node, type SourceFile,
} from 'typescript/ast'
import { Compiler, type CompilerMethods, type CompilerSources } from './compiler.service.js'
import { cutDeclarationAt, declarationKindOfNode } from './cut.js'
import { LocalModuleAugmentation, ScriptGlobalDeclaration, type CompilerFailure, type ExtractFailure } from './errors.schema.js'
import type { FileIndex } from './file-index.js'
import type { RawAugmentation, RawDeclaration, RawPiece } from './model.js'
import { isRelativeModuleSpecifier } from './module-specifier.js'
import type { ExtractReportRequest } from './request.schema.js'
import type { ExtractionIndex } from './resolver-types.js'
import { isAugmentationModuleDeclaration, stringValueOf } from './syntax.js'

type AugmentationNode = {
  readonly node: ModuleDeclaration
  readonly kind: 'global' | 'module'
  readonly moduleName?: string
}
type AugmentationInput = {
  readonly request: ExtractReportRequest
  readonly loaded: CompilerSources
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly indexData: ExtractionIndex
}
const unique = <T>(items: ReadonlyArray<T>): ReadonlyArray<T> =>
  items.filter((item, index) => items.indexOf(item) === index)
const relativePathOf = (root: string, file: string): string => {
  const prefix = root.endsWith('/') ? root : `${root}/`
  return file.startsWith(prefix) ? file.slice(prefix.length) : file
}
const moduleSpecifierNodesOf = (sourceFile: SourceFile): ReadonlyArray<Node> => {
  const nodes: Array<Node> = []
  sourceFile.statements.forEach((statement) => {
    if (isImportDeclaration(statement)) nodes.push(statement.moduleSpecifier)
    else if (isExportDeclaration(statement) && statement.moduleSpecifier !== undefined) {
      nodes.push(statement.moduleSpecifier)
    } else if (isImportEqualsDeclaration(statement) && isExternalModuleReference(statement.moduleReference)) {
      nodes.push(statement.moduleReference.expression)
    }
  })
  return nodes
}
const normalizedPath = (segments: ReadonlyArray<string>): string => {
  const out: Array<string> = []
  segments.forEach((segment) => {
    if (segment === '' || segment === '.') return
    if (segment === '..') { out.pop(); return }
    out.push(segment)
  })
  return `/${out.join('/')}`
}
const declarationCandidatesOf = (path: string): ReadonlyArray<string> => {
  const swapped = path.replace(/\.(mjs|cjs|js)$/, (_match, extension: string) =>
    extension === 'mjs' ? '.d.mts' : extension === 'cjs' ? '.d.cts' : '.d.ts')
  return [...new Set([path, swapped, `${path}.d.ts`, `${path}/index.d.ts`])]
}
const scriptGlobalStatementOf = (sourceFile: SourceFile): Node | undefined =>
  isExternalModule(sourceFile)
    ? undefined
    : sourceFile.statements.find((statement) =>
        statement.kind !== SyntaxKind.EmptyStatement &&
        (isVariableStatement(statement) || declarationKindOfNode(statement) !== undefined))
const referencePathOf = (
  sourceFile: SourceFile, specifier: string, localPaths: ReadonlyArray<string>,
): string | undefined => {
  const dir = sourceFile.fileName.slice(0, sourceFile.fileName.lastIndexOf('/'))
  const base = specifier.startsWith('/')
    ? normalizedPath(specifier.split('/'))
    : normalizedPath(`${dir}/${specifier}`.split('/'))
  return declarationCandidatesOf(base).find((candidate) => localPaths.includes(candidate))
}
const localEdgesOf = (input: {
  readonly compiler: CompilerMethods
  readonly sourceFile: SourceFile
  readonly localPaths: ReadonlyArray<string>
}): Effect.Effect<ReadonlyArray<string>, ExtractFailure> =>
  Effect.gen(function* () {
    const modulePaths = yield* Effect.forEach(moduleSpecifierNodesOf(input.sourceFile), (specifier) =>
      input.compiler.resolvedModulePath(specifier, input.sourceFile).pipe(
        Effect.map((path) => (path !== undefined && input.localPaths.includes(path) ? [path] : [])),
      ))
    const typePaths = yield* Effect.forEach(input.sourceFile.typeReferenceDirectives, (directive) =>
      input.compiler.resolvedTypeReferencePath(directive, input.sourceFile).pipe(
        Effect.map((path) => (path !== undefined && input.localPaths.includes(path) ? [path] : [])),
      ))
    const referencePaths = input.sourceFile.referencedFiles.flatMap((reference) => {
      const path = referencePathOf(input.sourceFile, reference.fileName, input.localPaths)
      return path === undefined ? [] : [path]
    })
    return unique([...modulePaths.flat(), ...typePaths.flat(), ...referencePaths])
  })
const adjacencyOf = (input: {
  readonly compiler: CompilerMethods
  readonly indexes: ReadonlyMap<string, FileIndex>
  readonly localPaths: ReadonlyArray<string>
}): Effect.Effect<ReadonlyMap<string, ReadonlyArray<string>>, ExtractFailure> =>
  Effect.forEach([...input.indexes.values()], (index) =>
    localEdgesOf({ compiler: input.compiler, sourceFile: index.sourceFile, localPaths: input.localPaths }).pipe(
      Effect.map((edges) => [index.filePath, edges] as const),
    )).pipe(Effect.map((entries) => new Map(entries)))
const fileOwnersOf = (input: {
  readonly entries: CompilerSources['entries']
  readonly adjacency: ReadonlyMap<string, ReadonlyArray<string>>
}): ReadonlyMap<string, ReadonlyArray<string>> => {
  const owners = new Map<string, Array<string>>()
  input.entries.forEach((entry) => {
    const queue: Array<string> = [String(entry.sourceFile.fileName)]
    const seen = new Set<string>(queue)
    while (queue.length > 0) {
      const file = queue.pop()
      if (file === undefined) break
      const list = owners.get(file) ?? []
      if (!list.includes(entry.exportPath)) list.push(entry.exportPath)
      owners.set(file, list)
      ;(input.adjacency.get(file) ?? []).forEach((next) => {
        if (seen.has(next)) return
        seen.add(next)
        queue.push(next)
      })
    }
  })
  return owners
}
const augmentationNodesOf = (sourceFile: SourceFile): ReadonlyArray<AugmentationNode> => {
  const nodes: Array<AugmentationNode> = []
  sourceFile.statements.forEach((statement) => {
    if (!isModuleDeclaration(statement) || !isAugmentationModuleDeclaration({ sourceFile, node: statement })) return
    if (isStringLiteral(statement.name)) {
      const moduleName = stringValueOf(statement.name)
      if (moduleName !== undefined) nodes.push({ node: statement, kind: 'module', moduleName })
      return
    }
    nodes.push({ node: statement, kind: 'global' })
  })
  return nodes
}
const cutContextOf = (index: FileIndex, indexData: ExtractionIndex) => ({
  sourceFile: index.sourceFile,
  identifierTargets: indexData.identifierTargets,
  importTypeTargets: indexData.importTypeTargets,
  shadowedNames: index.shadowedNames,
  bindingRenames: new Map<Node, string>(),
})
const fieldKeyOf = (name: string, value: string): string => `${name}:${value.length}:${value};`
const fieldsKeyOf = (fields: ReadonlyArray<readonly [string, string]>): string =>
  fields.map(([name, value]) => fieldKeyOf(name, value)).join('')
const flagKeyOf = (value: true | undefined): string => (value === true ? '1' : '0')
const namesKeyOf = (names: ReadonlyArray<string> | undefined): string =>
  names === undefined ? 'none' : names.map((name) => `${name.length}:${name}`).join('|')
const listKeyOf = (items: ReadonlyArray<string>): string =>
  items.map((item) => `${item.length}:${item}`).join('|')
const pieceKeyOf = (piece: RawPiece): string => {
  if (piece.kind === 'text') {
    return fieldsKeyOf([['kind', 'text'], ['text', piece.text], ['accessDot', flagKeyOf(piece.accessDot)]])
  }
  if (piece.kind === 'brace') return fieldsKeyOf([['kind', 'brace'], ['text', piece.text]])
  if (piece.kind === 'ref') {
    return fieldsKeyOf([
      ['kind', 'ref'],
      ['entityId', piece.entityId],
      ['originalName', piece.originalName],
      ['heritage', flagKeyOf(piece.heritage)],
      ['qualifier', flagKeyOf(piece.qualifier)],
      ['shadowedNames', namesKeyOf(piece.shadowedNames)],
    ])
  }
  if (piece.kind === 'namespaceExport') {
    return fieldsKeyOf([
      ['kind', 'namespaceExport'],
      ['entityId', piece.entityId],
      ['originalName', piece.originalName],
      ['exportedName', piece.exportedName],
    ])
  }
  if (piece.kind === 'importType') {
    return fieldsKeyOf([
      ['kind', 'importType'],
      ['entityId', piece.entityId],
      ['nestedQualifier', piece.nestedQualifier],
      ['shadowedNames', namesKeyOf(piece.shadowedNames)],
      ['typeArguments', listKeyOf(piece.typeArguments.map((argumentsList) =>
        listKeyOf(argumentsList.map(pieceKeyOf))))],
    ])
  }
  return fieldsKeyOf([
    ['kind', 'child'],
    ['separator', piece.separator],
    ['sortable', piece.sortable ? '1' : '0'],
    ['synopsis', piece.synopsis ? '1' : '0'],
    ['declaration', declarationKeyOf(piece.declaration)],
  ])
}
const declarationKeyOf = (declaration: RawDeclaration): string =>
  fieldsKeyOf([
    ['kind', declaration.kind],
    ['localName', declaration.localName],
    ['private', declaration.private ? '1' : '0'],
    ['isConst', flagKeyOf(declaration.isConst)],
    ['comment', declaration.comment ?? ''],
    ['content', listKeyOf(declaration.content.map(pieceKeyOf))],
  ])
const rawAugmentationOf = (input: {
  readonly request: ExtractReportRequest
  readonly index: FileIndex
  readonly indexData: ExtractionIndex
  readonly owners: ReadonlyArray<string>
} & AugmentationNode): RawAugmentation => {
  const { node } = input
  const { sourceFile } = input.index
  const declaration = cutDeclarationAt({
    node,
    context: cutContextOf(input.index, input.indexData),
    options: {
      isRoot: true,
      localName: input.moduleName ?? 'global',
      mode: { insideTypeLiteral: false, insideNamespace: false, preserveExports: true },
    },
  })
  return {
    id: `augmentation:${sourceFile.fileName}:${node.getStart(sourceFile)}`,
    kind: input.kind,
    ...(input.moduleName === undefined ? {} : { moduleName: input.moduleName }),
    owners: input.owners,
    sortKey: `${input.moduleName ?? 'global'}\u0000${node.getText(sourceFile)}\u0000${declarationKeyOf(declaration)}`,
    declaration,
  }
}
const augmentationKeyOf = (augmentation: RawAugmentation): string =>
  fieldsKeyOf([
    ['kind', augmentation.kind],
    ['moduleName', augmentation.moduleName ?? ''],
    ['declaration', declarationKeyOf(augmentation.declaration)],
  ])
const mergeAugmentations = (
  augmentations: ReadonlyArray<RawAugmentation>,
): ReadonlyArray<RawAugmentation> => {
  const byKey = new Map<string, RawAugmentation>()
  for (const augmentation of augmentations) {
    const key = augmentationKeyOf(augmentation)
    const existing = byKey.get(key)
    if (existing === undefined) {
      byKey.set(key, augmentation)
      continue
    }
    const owners = [...new Set([...existing.owners, ...augmentation.owners])]
      .sort((left, right) => Order.String(left, right))
    byKey.set(key, { ...existing, owners })
  }
  return [...byKey.values()]
}
export const extractAugmentations = (input: AugmentationInput): Effect.Effect<
  ReadonlyArray<RawAugmentation>, CompilerFailure, Compiler
> =>
  Effect.gen(function* () {
    const compiler = yield* Compiler
    const localPaths = [...input.indexes.keys()]
    const adjacency = yield* adjacencyOf({ compiler, indexes: input.indexes, localPaths })
    const ownersByFile = fileOwnersOf({ entries: input.loaded.entries, adjacency })
    const augmentations: Array<RawAugmentation> = []
    for (const [filePath, index] of input.indexes) {
      const owners = ownersByFile.get(filePath)
      if (owners === undefined) continue
      const orderedOwners = [...owners].sort((left, right) => Order.String(left, right))
      const scriptGlobal = scriptGlobalStatementOf(index.sourceFile)
      if (scriptGlobal !== undefined) {
        return yield* ScriptGlobalDeclaration.make({
          file: relativePathOf(input.request.projectFolder, filePath),
          block: scriptGlobal.getText(index.sourceFile),
          change: 'Ship it as its own declaration file beside the rollup, or move it into a declaration file that is a module.',
        })
      }
      for (const augmentation of augmentationNodesOf(index.sourceFile)) {
        if (augmentation.moduleName !== undefined && isRelativeModuleSpecifier(augmentation.moduleName)) {
          const resolved = yield* compiler.resolvedModulePath(augmentation.node.name, index.sourceFile)
          const localTarget = resolved !== undefined && localPaths.includes(resolved) ? resolved : undefined
          return yield* LocalModuleAugmentation.make({
            file: relativePathOf(input.request.projectFolder, filePath),
            block: augmentation.node.getText(index.sourceFile),
            change: localTarget === undefined
              ? 'Rewrite the block to augment an external package module or remove it.'
              : `Write its members directly in "${relativePathOf(input.request.projectFolder, localTarget)}" on the declaration they augment, and remove the block.`,
          })
        }
        augmentations.push(rawAugmentationOf({
          request: input.request, index, indexData: input.indexData, owners: orderedOwners, ...augmentation,
        }))
      }
    }
    return mergeAugmentations(augmentations)
  })