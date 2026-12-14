import type { Entry } from './ledger.js'
import type { Shape } from './shapes.js'

/** @public */
export interface ArchivedEntry {
  readonly entry: Entry
  readonly note: string
}

/** @public */
export interface ArchiveRequest {
  readonly entry: Entry
  readonly note: string
}

/** @public */
export const archivedOf = (request: ArchiveRequest): ArchivedEntry => ({ entry: request.entry, note: request.note })

/** @public */
export type ArchiveShapes = ReadonlyArray<Shape>

interface Sealed {
  readonly note: string
}

/** @public */
export const sealedOf = (request: ArchiveRequest): Sealed => ({ note: request.note })
