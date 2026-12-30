import { Differential } from '@systemfsoftware/differential-spec'
import { Effect } from 'effect'
import { Digest } from 'effect/crypto'
import * as fc from 'fast-check'
import type { DifferenceSide } from './__fixtures__/differences.js'
import {
  nextMissingExportOf,
  nextMissingReportDifferencesOf,
  nextMissingRollupDifferencesOf,
  nextMissingRollupTypecheckDiagnosticsOf,
  nextReportDifferencesOf,
  nextRollupDifferencesOf,
  nextRollupTypecheckDiagnosticsOf,
  outputDifferencesOf,
} from './__fixtures__/compare.js'
import { comparisonMismatchesOf, nextComparisonMismatchesOf } from './__fixtures__/known-differences.js'
import type { PublishedPackagesError } from './__fixtures__/published-packages-error.schema.js'
import {
  MISSING_EXPORT_PACKAGES,
  MULTI_ENTRY_PACKAGES,
  NEW_EXTRACTOR_ONLY_PACKAGES,
  PUBLISHED_PACKAGES,
  type MissingExportExpectation,
} from './__fixtures__/packages.js'
import { ROLLUP_OUTPUTS, type OutputName, type RollupOutput } from './__fixtures__/prepared.js'

const HOST_BOUND = { timeout: 10_000, reason: 'reads prepared extractor output files from disk' }
const RUN_BUDGET = 1
const DIGEST_LAYER = Digest.layerWebCrypto

type DifferenceReader = (
  request: { readonly packageName: string },
) => Effect.Effect<ReadonlyArray<DifferenceSide>, PublishedPackagesError>

const compareKnownOutput = (
  packageName: string,
  output: OutputName,
  label: string,
  readDifferences: DifferenceReader,
): void => {
  Differential.compare({
    name: `${label} for ${packageName} matches Microsoft API Extractor except for known differences`,
    reference: (_name: string) => Effect.succeed(0),
    candidate: (name: string) =>
      readDifferences({ packageName: name }).pipe(
        Effect.flatMap((differences) => nextComparisonMismatchesOf({ packageName: name, output, differences })),
        Effect.provide(DIGEST_LAYER),
        Effect.map((mismatches) => {
          for (const line of mismatches) process.stdout.write(`${line}\n`)
          return mismatches.length
        }),
      ),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((expected, actual) => expected === actual)
}

const compareOutput = (packageName: string, output: OutputName, label: string): void => {
  Differential.compare({
    name: `${label} for ${packageName} matches Microsoft API Extractor except for known differences`,
    reference: (_name: string) => Effect.succeed(0),
    candidate: (name: string) =>
      outputDifferencesOf({ packageName: name, output }).pipe(
        Effect.flatMap((differences) => comparisonMismatchesOf({ packageName: name, output, differences })),
        Effect.provide(DIGEST_LAYER),
        Effect.map((mismatches) => {
          for (const line of mismatches) process.stdout.write(`${line}\n`)
          return mismatches.length
        }),
      ),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((expected, actual) => expected === actual)
}

const nextRollupLabelOf = (output: RollupOutput): string => {
  if (output === 'untrimmed') return 'The next untrimmed rollup'
  if (output === 'alpha') return 'The next alpha-trimmed rollup'
  if (output === 'beta') return 'The next beta-trimmed rollup'
  return 'The next public rollup'
}

const compareNextReport = (packageName: string, label: string): void => {
  compareKnownOutput(packageName, 'report', label, nextReportDifferencesOf)
}

const compareNextRollup = (packageName: string, output: RollupOutput): void => {
  compareKnownOutput(
    packageName,
    output,
    nextRollupLabelOf(output),
    (request) => nextRollupDifferencesOf({ ...request, output }),
  )
}

type DiagnosticsReader = (
  packageName: string,
) => Effect.Effect<ReadonlyArray<string>, PublishedPackagesError>

const compareRollupTypecheck = (
  packageName: string,
  label: string,
  readDiagnostics: DiagnosticsReader,
): void => {
  Differential.compare({
    name: `${label} for ${packageName} typecheck strictly with skipLibCheck off`,
    reference: (_name: string) => Effect.succeed(0),
    candidate: (name: string) =>
      readDiagnostics(name).pipe(
        Effect.map((diagnostics) => {
          for (const line of diagnostics) process.stdout.write(`${line}\n`)
          return diagnostics.length
        }),
      ),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((expected, actual) => expected === actual)
}

const compareNextRollupTypecheck = (packageName: string): void => {
  compareRollupTypecheck(packageName, 'The next rollups', nextRollupTypecheckDiagnosticsOf)
}

const compareNextMissingExport = (packageName: string, expected: MissingExportExpectation): void => {
  Differential.compare({
    name: `The next extractor fails ${packageName} with the missing export ${expected.typeName}`,
    reference: (_name: string) => Effect.succeed(0),
    candidate: (name: string) =>
      nextMissingExportOf(name).pipe(
        Effect.map((missing) => {
          const mismatches: Array<string> = []
          if (missing.typeName !== expected.typeName) {
            mismatches.push(`expected type ${expected.typeName}, got ${missing.typeName}`)
          }
          if (missing.declaration !== expected.declaration) {
            mismatches.push(`expected declaration ${expected.declaration}, got ${missing.declaration}`)
          }
          if (missing.missing.length === 0) {
            mismatches.push('expected the error to name every missing type')
          }
          if (
            !missing.missing.some(
              (item) => item.typeName === expected.typeName && item.declaration === expected.declaration,
            )
          ) {
            mismatches.push(`expected the missing list to include ${expected.typeName} in ${expected.declaration}`)
          }
          for (const line of mismatches) process.stdout.write(`${name}: ${line}\n`)
          return mismatches.length
        }),
      ),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((expectedCount, actual) => expectedCount === actual)
}

const compareNextMissingReport = (packageName: string): void => {
  compareKnownOutput(
    packageName,
    'report',
    'The next missing-exports report',
    nextMissingReportDifferencesOf,
  )
}

const compareNextMissingRollup = (packageName: string, output: RollupOutput): void => {
  compareKnownOutput(
    packageName,
    output,
    `${nextRollupLabelOf(output)} on the missing-exports entry`,
    (request) => nextMissingRollupDifferencesOf({ ...request, output }),
  )
}

const compareNextMissingRollupTypecheck = (packageName: string): void => {
  compareRollupTypecheck(
    packageName,
    'The next missing-exports rollups',
    nextMissingRollupTypecheckDiagnosticsOf,
  )
}

for (const { name } of PUBLISHED_PACKAGES) {
  const missing = MISSING_EXPORT_PACKAGES.get(name)
  if (missing !== undefined) {
    compareNextMissingExport(name, missing)
    compareNextMissingReport(name)
    for (const output of ROLLUP_OUTPUTS) compareNextMissingRollup(name, output)
    compareNextMissingRollupTypecheck(name)
  } else {
    if (!MULTI_ENTRY_PACKAGES.has(name)) {
      compareNextReport(name, 'The next API report')
      for (const output of ROLLUP_OUTPUTS) compareNextRollup(name, output)
    }
    compareNextRollupTypecheck(name)
  }
  if (NEW_EXTRACTOR_ONLY_PACKAGES.has(name)) continue
  compareOutput(name, 'report', 'The API report')
  compareOutput(name, 'untrimmed', 'The untrimmed rollup')
  compareOutput(name, 'alpha', 'The alpha-trimmed rollup')
  compareOutput(name, 'beta', 'The beta-trimmed rollup')
  compareOutput(name, 'public', 'The public rollup')
  compareOutput(name, 'doc-model', 'The doc model after replacing tool name and version')
  compareOutput(name, 'metadata', 'The TSDoc metadata after replacing tool name and version')
  compareOutput(name, 'messages', 'The message set with ids, texts and declarations')
}
