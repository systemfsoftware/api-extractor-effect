import { Schema } from 'effect'

const Identifier = Schema.Literals(['Alpha', 'beta', 'Gamma', 'delta', '_hidden', 'default', 'Error', 'Map'])
const GlobalName = Schema.Literals(['Error', 'Map'])

const NameEntrySchema = Schema.Struct({
  idealName: Identifier,
  exportNames: Schema.Array(Identifier),
})

export const AssignNamesRequestSchema = Schema.Struct({
  entries: Schema.Array(NameEntrySchema),
  globalNames: Schema.Array(GlobalName),
})
