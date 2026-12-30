import { Order } from 'effect'
import ts from 'typescript-5.9'
import type { DifferenceSide } from './differences.js'

type Flavor = 'value' | 'type' | 'both'

type RollupExport = {
  readonly flavor: Flavor
  readonly texts: ReadonlyArray<string>
}

type ImportBinding =
  | { readonly kind: 'named'; readonly canonical: string; readonly typeOnly: boolean }
  | { readonly kind: 'namespace'; readonly module: string }

type DeclarationPart = {
  readonly name: string
  readonly node: ts.Statement
  readonly flavor: Flavor
}

type CollectedExport = {
  readonly name: string
  readonly localName: string
  readonly flavor: Flavor
  readonly node: ts.Statement | undefined
  readonly text: string | undefined
}

const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed })

const mergeFlavor = (left: Flavor, right: Flavor): Flavor => (left === right ? left : 'both')

const modifiersOf = (node: ts.Node): ReadonlyArray<ts.ModifierLike> =>
  ts.canHaveModifiers(node) ? ts.getModifiers(node) ?? [] : []

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  modifiersOf(node).some((modifier) => modifier.kind === kind)

const flavorOf = (node: ts.Statement): Flavor => {
  if (ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)) return 'both'
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return 'type'
  return 'value'
}

const namedDeclarationNameOf = (node: ts.Statement): string | undefined => {
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isModuleDeclaration(node)
  ) {
    const name = node.name
    return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined
  }
  return undefined
}

const declarationPartsOf = (statement: ts.Statement): ReadonlyArray<DeclarationPart> => {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((declaration) =>
      ts.isIdentifier(declaration.name)
        ? [{ name: declaration.name.text, node: statement, flavor: 'value' as const }]
        : [],
    )
  }
  const name = namedDeclarationNameOf(statement)
  return name === undefined ? [] : [{ name, node: statement, flavor: flavorOf(statement) }]
}

const collectImports = (statements: ReadonlyArray<ts.Statement>): ReadonlyMap<string, ImportBinding> => {
  const imports = new Map<string, ImportBinding>()
  for (const statement of statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue
    const moduleName = statement.moduleSpecifier.text
    const clause = statement.importClause
    if (clause === undefined) continue
    if (clause.name !== undefined) {
      imports.set(clause.name.text, {
        kind: 'named',
        canonical: `${moduleName}#default`,
        typeOnly: clause.isTypeOnly,
      })
    }
    const bindings = clause.namedBindings
    if (bindings === undefined) continue
    if (ts.isNamespaceImport(bindings)) {
      imports.set(bindings.name.text, { kind: 'namespace', module: moduleName })
      continue
    }
    for (const element of bindings.elements) {
      const imported = element.propertyName?.text ?? element.name.text
      imports.set(element.name.text, {
        kind: 'named',
        canonical: `${moduleName}#${imported}`,
        typeOnly: clause.isTypeOnly || element.isTypeOnly,
      })
    }
  }
  return imports
}

const localDeclarationsOf = (
  statements: ReadonlyArray<ts.Statement>,
): ReadonlyMap<string, ReadonlyArray<DeclarationPart>> => {
  const locals = new Map<string, Array<DeclarationPart>>()
  for (const statement of statements) {
    for (const part of declarationPartsOf(statement)) {
      const existing = locals.get(part.name)
      if (existing === undefined) locals.set(part.name, [part])
      else existing.push(part)
    }
  }
  return locals
}

type NamespacePath = {
  readonly module: string
  readonly names: ReadonlyArray<string>
}

const namespacePathOfExpression = (
  node: ts.Expression,
  imports: ReadonlyMap<string, ImportBinding>,
): NamespacePath | undefined => {
  if (ts.isIdentifier(node)) {
    const binding = imports.get(node.text)
    return binding?.kind === 'namespace' ? { module: binding.module, names: [] } : undefined
  }
  if (ts.isPropertyAccessExpression(node)) {
    const left = namespacePathOfExpression(node.expression, imports)
    return left === undefined ? undefined : { ...left, names: [...left.names, node.name.text] }
  }
  return undefined
}

const namespacePathOfEntity = (
  node: ts.EntityName,
  imports: ReadonlyMap<string, ImportBinding>,
): NamespacePath | undefined => {
  if (ts.isIdentifier(node)) {
    const binding = imports.get(node.text)
    return binding?.kind === 'namespace' ? { module: binding.module, names: [] } : undefined
  }
  const left = namespacePathOfEntity(node.left, imports)
  return left === undefined ? undefined : { ...left, names: [...left.names, node.right.text] }
}

const entityNameTextOf = (node: ts.EntityName): string =>
  ts.isIdentifier(node) ? node.text : `${entityNameTextOf(node.left)}.${node.right.text}`

const canonicalNamespaceTextOf = (path: NamespacePath): string =>
  `${path.module}#${path.names.length === 0 ? '*' : path.names.join('.')}`

const isNamePosition = (node: ts.Identifier): boolean => {
  const parent = node.parent
  if (parent === undefined) return true
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return true
  if (ts.isQualifiedName(parent) && parent.right === node) return true
  if (ts.isExportSpecifier(parent) && (parent.propertyName === node || parent.name === node)) return true
  if (ts.isPropertySignature(parent) && parent.name === node) return true
  if (ts.isPropertyDeclaration(parent) && parent.name === node) return true
  if (ts.isMethodSignature(parent) && parent.name === node) return true
  if (ts.isMethodDeclaration(parent) && parent.name === node) return true
  if (ts.isGetAccessorDeclaration(parent) && parent.name === node) return true
  if (ts.isSetAccessorDeclaration(parent) && parent.name === node) return true
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true
  if (ts.isEnumMember(parent) && parent.name === node) return true
  if (ts.isParameter(parent) && parent.name === node) return true
  if (ts.isTypeParameterDeclaration(parent) && parent.name === node) return true
  if (ts.isVariableDeclaration(parent) && parent.name === node) return true
  if (
    (ts.isClassDeclaration(parent) ||
      ts.isClassExpression(parent) ||
      ts.isInterfaceDeclaration(parent) ||
      ts.isTypeAliasDeclaration(parent) ||
      ts.isEnumDeclaration(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isFunctionExpression(parent) ||
      ts.isModuleDeclaration(parent)) &&
    parent.name === node
  ) {
    return true
  }
  return false
}

const makeVisitor = (
  context: ts.TransformationContext,
  imports: ReadonlyMap<string, ImportBinding>,
): ts.Visitor => {
  const visit: ts.Visitor = (node) => {
    if (ts.isImportTypeNode(node)) {
      const argument = node.argument
      if (ts.isLiteralTypeNode(argument) && ts.isStringLiteral(argument.literal)) {
        const qualifier = node.qualifier === undefined ? '*' : entityNameTextOf(node.qualifier)
        const typeArguments = node.typeArguments?.map((typeArgument) => {
          const transformed = ts.visitNode(typeArgument, visit)
          return transformed !== undefined && ts.isTypeNode(transformed) ? transformed : typeArgument
        })
        return ts.factory.createTypeReferenceNode(`${argument.literal.text}#${qualifier}`, typeArguments)
      }
    }
    if (ts.isQualifiedName(node)) {
      const path = namespacePathOfEntity(node, imports)
      if (path !== undefined) return ts.factory.createIdentifier(canonicalNamespaceTextOf(path))
      return ts.visitEachChild(node, visit, context)
    }
    if (ts.isPropertyAccessExpression(node)) {
      const path = namespacePathOfExpression(node, imports)
      if (path !== undefined) return ts.factory.createIdentifier(canonicalNamespaceTextOf(path))
      return ts.visitEachChild(node, visit, context)
    }
    if (ts.isExportSpecifier(node)) {
      return ts.factory.updateExportSpecifier(node, node.isTypeOnly, undefined, node.name)
    }
    if (ts.isIdentifier(node)) {
      if (isNamePosition(node)) return node
      const binding = imports.get(node.text)
      if (binding === undefined) return node
      return binding.kind === 'namespace'
        ? ts.factory.createIdentifier(`${binding.module}#*`)
        : ts.factory.createIdentifier(binding.canonical)
    }
    return ts.visitEachChild(node, visit, context)
  }
  return visit
}

const declarationModifiersOf = (node: ts.Statement): ReadonlyArray<ts.ModifierLike> =>
  modifiersOf(node).filter(
    (modifier) =>
      modifier.kind !== ts.SyntaxKind.ExportKeyword &&
      modifier.kind !== ts.SyntaxKind.DefaultKeyword &&
      modifier.kind !== ts.SyntaxKind.DeclareKeyword,
  )

const renamedVariableStatement = (
  statement: ts.VariableStatement,
  localName: string,
  exportedName: string,
): ts.VariableStatement =>
  ts.factory.updateVariableStatement(
    statement,
    declarationModifiersOf(statement),
    ts.factory.updateVariableDeclarationList(
      statement.declarationList,
      statement.declarationList.declarations.map((declaration) =>
        ts.isIdentifier(declaration.name) && declaration.name.text === localName
          ? ts.factory.updateVariableDeclaration(
              declaration,
              ts.factory.createIdentifier(exportedName),
              declaration.exclamationToken,
              declaration.type,
              declaration.initializer,
            )
          : declaration,
      ),
    ),
  )

const renamedDeclaration = (node: ts.Statement, localName: string, exportedName: string): ts.Statement => {
  if (ts.isVariableStatement(node)) {
    return renamedVariableStatement(node, localName, exportedName === 'default' || exportedName === 'export=' ? localName : exportedName)
  }
  const modifiers = declarationModifiersOf(node)
  const targetName = exportedName === 'default' || exportedName === 'export=' ? localName : exportedName
  const name = ts.factory.createIdentifier(targetName)
  if (ts.isClassDeclaration(node)) {
    return ts.factory.updateClassDeclaration(node, modifiers, name, node.typeParameters, node.heritageClauses, node.members)
  }
  if (ts.isInterfaceDeclaration(node)) {
    return ts.factory.updateInterfaceDeclaration(node, modifiers, name, node.typeParameters, node.heritageClauses, node.members)
  }
  if (ts.isTypeAliasDeclaration(node)) {
    return ts.factory.updateTypeAliasDeclaration(node, modifiers, name, node.typeParameters, node.type)
  }
  if (ts.isFunctionDeclaration(node)) {
    return ts.factory.updateFunctionDeclaration(
      node,
      modifiers,
      node.asteriskToken,
      name,
      node.typeParameters,
      node.parameters,
      node.type,
      node.body,
    )
  }
  if (ts.isEnumDeclaration(node)) {
    return ts.factory.updateEnumDeclaration(node, modifiers, name, node.members)
  }
  if (ts.isModuleDeclaration(node)) {
    const moduleName = ts.isStringLiteral(node.name) ? ts.factory.createStringLiteral(targetName) : name
    return ts.factory.updateModuleDeclaration(node, modifiers, moduleName, node.body)
  }
  return node
}

const printCanonical = (
  node: ts.Node,
  sourceFile: ts.SourceFile,
  imports: ReadonlyMap<string, ImportBinding>,
  hint: ts.EmitHint,
): string => {
  const transformer: ts.TransformerFactory<ts.Node> = (context) => {
    const visit = makeVisitor(context, imports)
    return (root) => ts.visitNode(root, visit) ?? root
  }
  const result = ts.transform(node, [transformer])
  const transformed = result.transformed[0] ?? node
  const printed = printer.printNode(hint, transformed, sourceFile)
  result.dispose()
  return printed.trim()
}

const collectExports = (
  statements: ReadonlyArray<ts.Statement>,
  imports: ReadonlyMap<string, ImportBinding>,
  locals: ReadonlyMap<string, ReadonlyArray<DeclarationPart>>,
): ReadonlyMap<string, RollupExport> => {
  const collected: Array<CollectedExport> = []
  for (const statement of statements) {
    if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) continue
    const isDefault = hasModifier(statement, ts.SyntaxKind.DefaultKeyword)
    for (const part of declarationPartsOf(statement)) {
      collected.push({
        name: isDefault ? 'default' : part.name,
        localName: part.name,
        flavor: part.flavor,
        node: part.node,
        text: undefined,
      })
    }
  }
  for (const statement of statements) {
    if (ts.isExportDeclaration(statement)) {
      const moduleName =
        statement.moduleSpecifier !== undefined && ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : undefined
      const clause = statement.exportClause
      if (clause === undefined) {
        if (moduleName !== undefined) {
          collected.push({
            name: `* from ${moduleName}`,
            localName: `* from ${moduleName}`,
            flavor: statement.isTypeOnly ? 'type' : 'both',
            node: undefined,
            text: moduleName,
          })
        }
        continue
      }
      if (ts.isNamespaceExport(clause)) {
        if (moduleName !== undefined) {
          collected.push({
            name: clause.name.text,
            localName: clause.name.text,
            flavor: statement.isTypeOnly ? 'type' : 'both',
            node: undefined,
            text: statement.isTypeOnly ? `type ${moduleName}#*` : `${moduleName}#*`,
          })
        }
        continue
      }
      for (const element of clause.elements) {
        const exportedName = element.name.text
        const localName = element.propertyName?.text ?? element.name.text
        const typeOnly = statement.isTypeOnly || element.isTypeOnly
        if (moduleName !== undefined) {
          collected.push({
            name: exportedName,
            localName,
            flavor: typeOnly ? 'type' : 'both',
            node: undefined,
            text: `${moduleName}#${localName}`,
          })
          continue
        }
        const localParts = locals.get(localName)
        if (localParts !== undefined) {
          for (const part of localParts) {
            collected.push({
              name: exportedName,
              localName: part.name,
              flavor: part.flavor,
              node: part.node,
              text: undefined,
            })
          }
          continue
        }
        const binding = imports.get(localName)
        if (binding?.kind === 'namespace') {
          collected.push({ name: exportedName, localName, flavor: 'both', node: undefined, text: `${binding.module}#*` })
        } else if (binding?.kind === 'named') {
          collected.push({
            name: exportedName,
            localName,
            flavor: typeOnly || binding.typeOnly ? 'type' : 'both',
            node: undefined,
            text: binding.canonical,
          })
        } else {
          collected.push({
            name: exportedName,
            localName,
            flavor: typeOnly ? 'type' : 'both',
            node: undefined,
            text: localName,
          })
        }
      }
    }
    if (ts.isExportAssignment(statement)) {
      const name = statement.isExportEquals === true ? 'export=' : 'default'
      const expression = statement.expression
      if (ts.isIdentifier(expression)) {
        const localParts = locals.get(expression.text)
        if (localParts !== undefined) {
          for (const part of localParts) {
            collected.push({
              name,
              localName: part.name,
              flavor: part.flavor,
              node: part.node,
              text: undefined,
            })
          }
          continue
        }
        const binding = imports.get(expression.text)
        if (binding?.kind === 'named') {
          collected.push({
            name,
            localName: expression.text,
            flavor: binding.typeOnly ? 'type' : 'both',
            node: undefined,
            text: binding.canonical,
          })
          continue
        }
        if (binding?.kind === 'namespace') {
          collected.push({
            name,
            localName: expression.text,
            flavor: 'both',
            node: undefined,
            text: `${binding.module}#*`,
          })
          continue
        }
      }
      collected.push({
        name,
        localName: name,
        flavor: 'both',
        node: undefined,
        text: printCanonical(expression, statement.getSourceFile(), imports, ts.EmitHint.Expression),
      })
    }
  }
  const grouped = new Map<string, { flavor: Flavor; texts: Array<string> }>()
  for (const entry of collected) {
    const text =
      entry.node === undefined
        ? entry.text ?? ''
        : printCanonical(
            renamedDeclaration(entry.node, entry.localName, entry.name),
            entry.node.getSourceFile(),
            imports,
            ts.EmitHint.Unspecified,
          )
    const existing = grouped.get(entry.name)
    if (existing === undefined) {
      grouped.set(entry.name, { flavor: entry.flavor, texts: [text] })
    } else {
      existing.flavor = mergeFlavor(existing.flavor, entry.flavor)
      if (!existing.texts.includes(text)) existing.texts.push(text)
    }
  }
  const exportsMap = new Map<string, RollupExport>()
  for (const [name, value] of grouped) exportsMap.set(name, { flavor: value.flavor, texts: value.texts })
  return exportsMap
}

const exportsOf = (text: string): ReadonlyMap<string, RollupExport> => {
  const sourceFile = ts.createSourceFile('rollup.d.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const statements = sourceFile.statements
  const imports = collectImports(statements)
  const locals = localDeclarationsOf(statements)
  return collectExports(statements, imports, locals)
}

const sideTextOf = (value: RollupExport | undefined): string =>
  value === undefined ? '<missing>' : `${value.flavor} ${value.texts.join('\n')}`

const packageDocumentationTextOf = (text: string): string => {
  for (const range of ts.getLeadingCommentRanges(text, 0) ?? []) {
    if (range.kind !== ts.SyntaxKind.MultiLineCommentTrivia) continue
    const comment = text.slice(range.pos, range.end)
    if (!/^\s*\/\*\*/.test(comment)) continue
    return /@packageDocumentation/i.test(comment) ? comment : '<missing>'
  }
  return '<missing>'
}

export const rollupDifferencePartsOf = (texts: {
  readonly ours: string
  readonly microsoft: string
}): ReadonlyArray<DifferenceSide> => {
  const ours = exportsOf(texts.ours)
  const microsoft = exportsOf(texts.microsoft)
  const names = [...new Set([...ours.keys(), ...microsoft.keys()])].sort((left, right) => Order.String(left, right))
  const packageDocumentation = packageDocumentationTextOf(texts.ours)
  const microsoftPackageDocumentation = packageDocumentationTextOf(texts.microsoft)
  const headDifferences: ReadonlyArray<DifferenceSide> = packageDocumentation === microsoftPackageDocumentation
    ? []
    : [{ piece: 'packageDocumentation', ours: packageDocumentation, microsoft: microsoftPackageDocumentation }]
  const exportDifferences = names.flatMap((name) => {
    const oursExport = ours.get(name)
    const microsoftExport = microsoft.get(name)
    if (oursExport !== undefined && microsoftExport !== undefined) {
      if (oursExport.flavor === microsoftExport.flavor && oursExport.texts.join('\n') === microsoftExport.texts.join('\n')) {
        return []
      }
    }
    return [
      {
        piece: name,
        ours: sideTextOf(oursExport),
        microsoft: sideTextOf(microsoftExport),
      },
    ]
  })
  return [...headDifferences, ...exportDifferences]
}
