import { Differential } from '@systemfsoftware/differential-spec'
import { Effect } from 'effect'
import { Digest } from 'effect/crypto'
import * as fc from 'fast-check'
import { nextReportDifferencesOf, outputDifferencesOf } from './__fixtures__/compare.js'
import { comparisonMismatchesOf, nextComparisonMismatchesOf } from './__fixtures__/known-differences.js'
import { NEW_EXTRACTOR_ONLY_PACKAGES, PUBLISHED_PACKAGES } from './__fixtures__/packages.js'
import type { OutputName } from './__fixtures__/prepared.js'

const HOST_BOUND = { timeout: 10_000, reason: 'reads prepared extractor output files from disk' }
const RUN_BUDGET = 1
const DIGEST_LAYER = Digest.layerWebCrypto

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

const compareNextReport = (packageName: string, label: string): void => {
  Differential.compare({
    name: `${label} for ${packageName} matches Microsoft API Extractor except for known differences`,
    reference: (_name: string) => Effect.succeed(0),
    candidate: (name: string) =>
      nextReportDifferencesOf({ packageName: name }).pipe(
        Effect.flatMap((differences) =>
          nextComparisonMismatchesOf({ packageName: name, output: 'report', differences }),
        ),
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

for (const { name } of PUBLISHED_PACKAGES) {
  compareNextReport(name, 'The next API report')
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
