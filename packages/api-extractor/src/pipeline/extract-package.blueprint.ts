import { Blueprint } from '@systemfsoftware/effect-cell-types'
import { Effect } from 'effect'
import type { CompilerRejected, CompilerUnavailable, ManifestRejected, NoSourceEntry, NotIsolated, UnsupportedDeclaration } from '../front-end/front-end-error.schema.js'
import type { ConfigRejected } from '../input/extraction-input-error.schema.js'
import type { Platform } from '../input/config-file.js'
import type { PlatformError } from 'effect/PlatformError'
import type { RollupRejected } from '../output/rollup-bundler.service.js'
import type { ExtractionInputId } from '../input/extraction-input.service.js'
import type { ExtractPackageOutcome, ExtractPackageRequest, ExtractedSurface } from './extraction-pipeline.schema.js'
import { extractSurface, type SurfaceServices } from './extract-surface.cell.js'
import { loadExtractionInput } from './load-extraction-input.cell.js'
import { writeArtifacts } from './write-artifacts.cell.js'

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

const verboseLinesOf = (surface: ExtractedSurface): ReadonlyArray<string> => [
  ...(surface.docModel === null ? [] : [`Writing: ${surface.docModel.file}`]),
  ...surface.reports.map((report) => `Generating ${report.kind} API report: ${report.file}`),
  ...surface.rollups.map((rollup) => `Writing package typings: ${rollup.file}`),
]

const extractPackageEffect = (spec: ExtractPackageSpec): Effect.Effect<ExtractPackageOutcome, ExtractPackageError, ExtractPackageServices> =>
  Effect.gen(function* () {
    const loaded = yield* loadExtractionInput(spec)
    const surface = yield* extractSurface({ spec: loaded, local: spec.local })
    const outcome = yield* writeArtifacts(surface)
    return {
      ...outcome,
      verboseLines: verboseLinesOf(surface),
    }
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
