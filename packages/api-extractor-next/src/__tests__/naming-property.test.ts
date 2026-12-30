import { describe } from '@systemfsoftware/vitest'
import { assignNames, type AssignNamesRequest } from '../naming.js'
import { AssignNamesRequestSchema } from '../naming.schema.js'

describe('assignNames laws', (it) => {
  it.prop(
    '∀c_AssignNamesRequest_≡NamesDistinctAndFreeIdealsStay',
    { of: [AssignNamesRequestSchema], subject: assignNames },
    (assign, [request]: readonly [AssignNamesRequest]): boolean => {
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
