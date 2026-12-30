import { describe } from '@systemfsoftware/vitest'
import { Arbitrary, Schema } from 'effect'
import { buildModel } from '../build-model.js'
import type { ExtractionFacts, RawDeclaration, RawEntityFact } from '../model.js'
import { formatApiReport } from '../report.js'

type MemberName = 'M0' | 'M1' | 'M2' | 'M3' | 'M4' | 'M5'
type NamespaceSpec = {
  readonly first: ReadonlyArray<MemberName>
  readonly second: ReadonlyArray<MemberName>
  readonly root: ReadonlyArray<MemberName>
}

const memberId = (name: string): string => `local:${name}`
const declarationOf = (name: string): RawDeclaration => ({
  id: `decl:${name}`,
  kind: 'interface',
  localName: name,
  private: false,
  content: [{ kind: 'text', text: `interface ${name} {}` }],
})
const memberFactOf = (name: string, root: boolean): RawEntityFact => ({
  id: memberId(name),
  kind: 'local',
  localName: name,
  declarations: [declarationOf(name)],
  exportNames: root ? [name] : [],
  typeOnlyExportNames: [],
  references: [],
})
const namespaceFactOf = (
  id: string,
  name: string,
  members: ReadonlyArray<string>,
): RawEntityFact => ({
  id,
  kind: 'namespace',
  localName: name,
  declarations: [],
  exportNames: [name],
  typeOnlyExportNames: [],
  references: [],
  namespaceExports: members.map((member) => ({ exportName: member, targetId: memberId(member) })),
})
const memberNamesOf = (spec: NamespaceSpec): ReadonlyArray<string> =>
  [...new Set([...spec.first, ...spec.second, ...spec.root])].sort()
const factsFor = (spec: NamespaceSpec): ExtractionFacts => {
  const rootNames = new Set<string>(spec.root)
  const entities: Array<RawEntityFact> = [
    ...memberNamesOf(spec).map((name) => memberFactOf(name, rootNames.has(name))),
    ...(spec.first.length > 0 ? [namespaceFactOf('namespace:first', 'First', spec.first)] : []),
    ...(spec.second.length > 0 ? [namespaceFactOf('namespace:second', 'Second', spec.second)] : []),
  ]
  const entryExports = [
    ...spec.root.map((name) => ({ exportName: name, entityId: memberId(name) })),
    ...(spec.first.length > 0 ? [{ exportName: 'First', entityId: 'namespace:first' }] : []),
    ...(spec.second.length > 0 ? [{ exportName: 'Second', entityId: 'namespace:second' }] : []),
  ]
  return {
    packageName: '@example/generated',
    entryPoint: 'index.d.ts',
    entities,
    entryExports,
    starExportedExternalModulePaths: [],
    typeReferenceDirectives: [],
    libReferenceDirectives: [],
    hasPackageDocumentation: false,
    globalNames: [],
  }
}
describe('namespace member printing laws', (it) => {
  const MemberNameSchema = Schema.Literals(['M0', 'M1', 'M2', 'M3', 'M4', 'M5'])
  const NamespaceSpecSchema = Schema.Struct({
    first: Schema.Array(MemberNameSchema).check(Schema.isUnique()),
    second: Schema.Array(MemberNameSchema).check(Schema.isUnique()),
    root: Schema.Array(MemberNameSchema).check(Schema.isUnique()),
  }) satisfies Schema.Schema<NamespaceSpec>
  it.prop(
    '∀c_NamespaceSpec_≡EveryMemberPrintedOnce',
    {
      of: { facts: Arbitrary.map(Arbitrary.schema(NamespaceSpecSchema), factsFor) },
      subject: buildModel,
    },
    (subject, { facts }: { readonly facts: ExtractionFacts }): boolean => {
      const report = formatApiReport(subject(facts))
      const members = facts.entities.filter((entity) => entity.kind === 'local').map((entity) => entity.localName)
      return members.every((name) => report.split(`interface ${name} {`).length - 1 === 1)
    },
  )
})
