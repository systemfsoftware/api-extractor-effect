import { describe } from '@systemfsoftware/vitest'
import { Schema } from 'effect'
import { assignNames, type AssignNamesRequest, type NameEntry } from '../naming.js'

describe('assignNames laws', (it) => {
  const Identifier = Schema.Literals(['Alpha', 'beta', 'Gamma', 'delta', '_hidden', 'default', 'Error', 'Map'])
  const GlobalName = Schema.Literals(['Error', 'Map'])
  const NameEntrySchema = Schema.Struct({
    idealName: Identifier,
    exportNames: Schema.Array(Identifier).check(Schema.isUnique()),
  })
  const uniqueExportNames = Schema.makeFilter(
    (entries: ReadonlyArray<NameEntry>) => {
      const names = entries.flatMap((entry) => [...entry.exportNames])
      return new Set(names).size === names.length
    },
    {
      expected: 'export names owned by one entity each',
      arbitraryConstraint: {
        maxLength: 4,
        uniqueBy: (entry: NameEntry) => [...entry.exportNames].sort().join(','),
      },
    },
  )
  const AssignNamesRequestSchema = Schema.Struct({
    entries: Schema.Array(NameEntrySchema).check(uniqueExportNames),
    globalNames: Schema.Array(GlobalName),
  }) satisfies Schema.Schema<AssignNamesRequest>

  it.prop(
    '∀c_AssignNamesRequest_≡NamesDistinctAndFreeIdealsStay',
    { of: { request: AssignNamesRequestSchema }, subject: assignNames },
    (assign, { request }: { readonly request: AssignNamesRequest }): boolean => {
      const names = assign(request)
      const distinct = new Set(names).size === names.length
      const avoidsGlobals = names.every((name) => !request.globalNames.includes(name))
      const freeIdealsStay = request.entries.every((entry, index) => {
        const ideal = entry.idealName.split('.')[0] ?? entry.idealName
        const otherExport = request.entries.some(
          (other, otherIndex) => otherIndex !== index && other.exportNames.includes(ideal),
        )
        const clashingIdeal = request.entries.some(
          (other, otherIndex) => otherIndex !== index && (other.idealName.split('.')[0] ?? other.idealName) === ideal,
        )
        const free = ideal !== 'default' && !request.globalNames.includes(ideal) && !otherExport && !clashingIdeal
        return !free || names[index] === ideal
      })
      return distinct && avoidsGlobals && freeIdealsStay
    },
  )
})
