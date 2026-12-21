import { Effect, FileSystem, Match, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import type { ExtractPackageOutcome, ExtractedSurface } from './extraction-pipeline.schema.js'
import { consoleLines, consoleMessages, messageCounts, messageRoutingOf } from '../front-end/message-reporting.js'
import { type ReportOutcome } from './report-outcome.schema.js'

const writeFile = (path: Path.Path) => (written: { readonly file: string; readonly text: string }): Effect.Effect<void, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    yield* fileSystem.makeDirectory(path.dirname(written.file), { recursive: true })
    yield* fileSystem.writeFileString(written.file, written.text)
  })

const reportChanged = (outcome: ReportOutcome): boolean =>
  Match.value(outcome).pipe(
    Match.tag('Unchanged', () => false),
    Match.orElse(() => true),
  )

const reportTargetWrites = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> =>
  surface.local
    ? surface.reports.filter((report) => reportChanged(report.outcome)).map((report) => ({ file: report.file, text: report.text }))
    : []

const reportTempWrites = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> =>
  surface.reports.map((report) => ({ file: report.tempFile, text: report.text }))

const optionalWritesOf = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> =>
  [surface.docModel, surface.tsdocMetadata].flatMap((entry) => (entry === null ? [] : [entry]))

const writesOf = (surface: ExtractedSurface): ReadonlyArray<{ readonly file: string; readonly text: string }> => [
  ...reportTempWrites(surface),
  ...reportTargetWrites(surface),
  ...optionalWritesOf(surface),
  ...surface.rollups.map((rollup) => ({ file: rollup.file, text: rollup.text })),
]

export const writeArtifacts = (surface: ExtractedSurface): Effect.Effect<ExtractPackageOutcome, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const written = writesOf(surface)
    yield* Effect.forEach(written, writeFile(path), { concurrency: 1 })
    const routing = messageRoutingOf({ settings: surface.spec.messages, reportEnabled: surface.spec.apiReport.enabled })
    const counts = messageCounts(routing)(surface.messages)
    return {
      packageName: surface.spec.packageName,
      packageVersion: surface.spec.packageVersion,
      local: surface.local,
      reportChanged: surface.reports.some((report) => reportChanged(report.outcome)),
      written: written.map((entry) => entry.file),
      reports: surface.reports.map((report) => ({ file: report.file, tempFile: report.tempFile, outcome: report.outcome })),
      messages: consoleMessages(routing)(surface.messages),
      consoleLines: consoleLines(routing)(surface.messages),
      verboseLines: [],
      errors: counts.errors,
      warnings: counts.warnings,
    }
  })
