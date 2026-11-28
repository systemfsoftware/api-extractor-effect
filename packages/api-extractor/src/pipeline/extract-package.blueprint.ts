import { Blueprint } from '@systemfsoftware/effect-cell-types'
import { Effect } from 'effect'
import type { CompilerRejected, CompilerUnavailable, ManifestRejected, NoSourceEntry, NotIsolated, UnsupportedDeclaration } from '../front-end/front-end-error.schema.ts'
import type { ConfigRejected } from '../input/extraction-input-error.schema.ts'
import type { Platform } from '../input/config-file.ts'
import type { PlatformError } from 'effect/PlatformError'
import type { RollupRejected } from '../output/rollup-bundler.service.ts'
import type { ExtractionInputId } from '../input/extraction-input.service.ts'
import type { ExtractPackageOutcome, ExtractPackageRequest } from './extraction-pipeline.schema.ts'
import { extractSurface, type SurfaceServices } from './extract-surface.cell.ts'
import { loadExtractionInput } from './load-extraction-input.cell.ts'
import { writeArtifacts } from './write-artifacts.cell.ts'

export type ExtractPackageError =
  | CompilerRejected
  | CompilerUnavailable
  | ConfigRejected
  | ManifestRejected
  | NoSourceEntry
  | NotIsolated
  | RollupRejected
  | UnsupportedDeclaration
  | PlatformError

export type ExtractPackageServices = ExtractionInputId | Platform | SurfaceServices

export const TypeId: unique symbol = Symbol.for('~systemfsoftware/api-extractor/ExtractPackage')

type ExtractPackageSpec = ExtractPackageRequest

const extractPackageEffect = (spec: ExtractPackageSpec): Effect.Effect<ExtractPackageOutcome, ExtractPackageError, ExtractPackageServices> =>
  Effect.gen(function* () {
    const loaded = yield* loadExtractionInput(spec)
    const surface = yield* extractSurface({ spec: loaded, local: spec.local })
    return yield* writeArtifacts(surface)
  })

const definition = Blueprint.make<ExtractPackageSpec>()(TypeId).steps({
  steps: {
    folder: (spec: ExtractPackageSpec, folder: string): ExtractPackageSpec => ({ ...spec, folder }),
    configFile: (spec: ExtractPackageSpec, configFile: string | undefined): ExtractPackageSpec => ({ ...spec, configFile }),
    local: (spec: ExtractPackageSpec, local: boolean): ExtractPackageSpec => ({ ...spec, local }),
  },
  targets: {
    extract: extractPackageEffect,
  },
})

export const extractPackage = (request: ExtractPackageRequest): Effect.Effect<ExtractPackageOutcome, ExtractPackageError, ExtractPackageServices> =>
  definition.of(request).extract
