import { Differential } from '@systemfsoftware/differential-spec'
import { Effect } from 'effect'
import * as fc from 'fast-check'
import {
  differenceOfBytes,
  differenceOfMessages,
  readBytesOutput,
  readDocModelOutput,
  readMessagesOutput,
  readMetadataOutput,
} from './__fixtures__/compare.js'
import { knownEntriesFor } from './__fixtures__/known-differences.js'
import { PUBLISHED_PACKAGES } from './__fixtures__/packages.js'
import { OUTPUT_FILES, type OutputName } from './__fixtures__/prepared.js'
import type { PublishedPackagesError } from './__fixtures__/published-packages-error.schema.js'

const HOST_BOUND = { timeout: 10_000, reason: 'reads prepared extractor output files from disk' }
const RUN_BUDGET = 1
const MAX_REPORTED_ENTRIES = 20

type EntryPage = {
  readonly total: number
  readonly entries: ReadonlyArray<string>
}

type ComparisonSummary = {
  readonly packageName: string
  readonly output: OutputName
  readonly unexpected: EntryPage
  readonly knownNotSeen: EntryPage
}

const NO_ENTRIES: EntryPage = { total: 0, entries: [] }

const pageOf = (entries: ReadonlyArray<string>): EntryPage => ({
  total: entries.length,
  entries: entries.slice(0, MAX_REPORTED_ENTRIES),
})

const expectedSummaryOf = (packageName: string, output: OutputName): ComparisonSummary => ({
  packageName,
  output,
  unexpected: NO_ENTRIES,
  knownNotSeen: NO_ENTRIES,
})

const unexpectedEntriesOf = (
  actual: ReadonlyArray<string>,
  known: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const knownSet = new Set(known)
  return actual.filter((entry) => !knownSet.has(entry))
}

const knownNotSeenEntriesOf = (
  actual: ReadonlyArray<string>,
  known: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const actualSet = new Set(actual)
  return known.filter((entry) => !actualSet.has(entry))
}

const summaryOf = (
  packageName: string,
  output: OutputName,
  actual: ReadonlyArray<string>,
  known: ReadonlyArray<string>,
): ComparisonSummary => ({
  packageName,
  output,
  unexpected: pageOf(unexpectedEntriesOf(actual, known)),
  knownNotSeen: pageOf(knownNotSeenEntriesOf(actual, known)),
})

const sameStrings = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean =>
  left.length === right.length && left.every((entry, index) => entry === right[index])

const samePage = (expected: EntryPage, actual: EntryPage): boolean =>
  expected.total === actual.total && sameStrings(expected.entries, actual.entries)

const sameFields = (expected: ComparisonSummary, actual: ComparisonSummary): boolean =>
  expected.packageName === actual.packageName && expected.output === actual.output

const sameSummary = (expected: ComparisonSummary, actual: ComparisonSummary): boolean =>
  sameFields(expected, actual) &&
  samePage(expected.unexpected, actual.unexpected) &&
  samePage(expected.knownNotSeen, actual.knownNotSeen)

const readEntries = <Output>(
  microsoft: Effect.Effect<Output, PublishedPackagesError>,
  ours: Effect.Effect<Output, PublishedPackagesError>,
  difference: (ours: Output, microsoft: Output) => ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<string>, PublishedPackagesError> =>
  Effect.gen(function* () {
    const microsoftOutput = yield* microsoft
    const oursOutput = yield* ours
    return difference(oursOutput, microsoftOutput)
  })

const compareOutput = (
  packageName: string,
  output: OutputName,
  label: string,
  actualEntriesOf: (packageName: string) => Effect.Effect<ReadonlyArray<string>, PublishedPackagesError>,
): void => {
  Differential.compare({
    name: `${label} for ${packageName} matches Microsoft API Extractor against the known differences`,
    reference: (name: string) => Effect.succeed(expectedSummaryOf(name, output)),
    candidate: (name: string) =>
      actualEntriesOf(name).pipe(
        Effect.map((actual) => summaryOf(name, output, actual, knownEntriesFor(name, output))),
      ),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((expected, actual) => sameSummary(expected, actual))
}

const compareBytes = (packageName: string, output: OutputName, label: string): void => {
  compareOutput(packageName, output, label, (name) =>
    readEntries(
      readBytesOutput('microsoft', { packageName: name, file: OUTPUT_FILES[output] }),
      readBytesOutput('ours', { packageName: name, file: OUTPUT_FILES[output] }),
      (ours, microsoft) => differenceOfBytes(ours, microsoft),
    ),
  )
}

const compareDocModel = (packageName: string): void => {
  compareOutput(packageName, 'doc-model', 'The doc model after replacing tool name and version', (name) =>
    readEntries(
      readDocModelOutput('microsoft', name),
      readDocModelOutput('ours', name),
      (ours, microsoft) => differenceOfBytes(ours, microsoft),
    ),
  )
}

const compareMetadata = (packageName: string): void => {
  compareOutput(packageName, 'metadata', 'The TSDoc metadata after replacing tool name and version', (name) =>
    readEntries(
      readMetadataOutput('microsoft', name),
      readMetadataOutput('ours', name),
      (ours, microsoft) => differenceOfBytes(ours, microsoft),
    ),
  )
}

const compareMessages = (packageName: string): void => {
  compareOutput(packageName, 'messages', 'The message set with ids, texts and declarations', (name) =>
    readEntries(
      readMessagesOutput('microsoft', name),
      readMessagesOutput('ours', name),
      (ours, microsoft) => differenceOfMessages(ours, microsoft),
    ),
  )
}

for (const { name } of PUBLISHED_PACKAGES) {
  compareBytes(name, 'report', 'The API report')
  compareBytes(name, 'untrimmed', 'The untrimmed rollup')
  compareBytes(name, 'alpha', 'The alpha-trimmed rollup')
  compareBytes(name, 'beta', 'The beta-trimmed rollup')
  compareBytes(name, 'public', 'The public rollup')
  compareDocModel(name)
  compareMetadata(name)
  compareMessages(name)
}
