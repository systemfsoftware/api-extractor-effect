import { Effect } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { Platform } from '../input/config-file.js'
import type { ManifestRejected, NoSourceEntry } from '../front-end/front-end-error.schema.js'
import { ExtractionInput, type ExtractionInputId, type ExtractionSpec } from '../input/extraction-input.service.js'
import type { ConfigRejected } from '../input/extraction-input-error.schema.js'

export type LoadError = ConfigRejected | ManifestRejected | NoSourceEntry | PlatformError

export const loadExtractionInput = (request: { readonly folder: string; readonly configFile: string | undefined }): Effect.Effect<ExtractionSpec, LoadError, ExtractionInputId | Platform> =>
  Effect.gen(function* () {
    const input = yield* ExtractionInput
    return yield* input.load(request)
  })
