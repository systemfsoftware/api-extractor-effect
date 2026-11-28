import { Effect, FileSystem, Match, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { ExtractPackageOutcome, ExtractedSurface } from './extraction-pipeline.schema.ts'
import { type ReportOutcome } from './report-outcome.schema.ts'

const writeFile = (path: Path.Path) => (written: { readonly file: string; readonly text: string }): Effect.Effect<void, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    yield* fileSystem.makeDirectory(path.dirname(written.file), { recursive: true })
    yield* fileSystem.writeFileString(written.file, written.text)
  })

const reportWritten = (outcome: ReportOutcome): boolean =>
  Match.value(outcome).pipe(
    Match.tag('Unchanged', () => false),
    Match.orElse(() => true),
  )

const reportWritesOf = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> =>
  surface.reports.filter((report) => reportWritten(report.outcome)).map((report) => ({ file: report.file, text: report.text }))

const optionalWritesOf = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> =>
  [surface.docModel, surface.tsdocMetadata].flatMap((entry) => (entry === null ? [] : [entry]))

const writesOf = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> => [
  ...reportWritesOf(surface),
  ...optionalWritesOf(surface),
  ...surface.rollups.map((rollup) => ({ file: rollup.file, text: rollup.text })),
]

export const writeArtifacts = (surface: ExtractedSurface): Effect.Effect<ExtractPackageOutcome, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const written = writesOf(surface)
    yield* Effect.forEach(written, writeFile(path), { concurrency: 1 })
    return {
      packageName: surface.spec.packageName,
      packageVersion: surface.spec.packageVersion,
      written: written.map((entry) => entry.file),
      reports: surface.reports.map((report) => ({ file: report.file, outcome: report.outcome })),
      messages: surface.messages,
    }
  })
