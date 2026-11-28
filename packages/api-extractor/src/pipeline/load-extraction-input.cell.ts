import { Effect } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { Platform } from '../input/config-file.ts'
import type { ManifestRejected, NoSourceEntry } from '../front-end/front-end-error.schema.ts'
import { ExtractionInput, type ExtractionInputId, type ExtractionSpec } from '../input/extraction-input.service.ts'
import type { ConfigRejected } from '../input/extraction-input-error.schema.ts'

export type LoadError = ConfigRejected | ManifestRejected | NoSourceEntry | PlatformError

export const loadExtractionInput = (request: { readonly folder: string; readonly configFile: string | undefined }): Effect.Effect<ExtractionSpec, LoadError, ExtractionInputId | Platform> =>
  Effect.gen(function* () {
    const input = yield* ExtractionInput
    return yield* input.load(request)
  })
