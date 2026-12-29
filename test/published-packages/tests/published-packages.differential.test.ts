import { Differential } from '@systemfsoftware/differential-spec'
import { Effect } from 'effect'
import * as fc from 'fast-check'
import { outputDifferencesOf } from './__fixtures__/compare.js'
import { comparisonMismatchesOf } from './__fixtures__/known-differences.js'
import { PUBLISHED_PACKAGES } from './__fixtures__/packages.js'
import type { OutputName } from './__fixtures__/prepared.js'

const HOST_BOUND = { timeout: 10_000, reason: 'reads prepared extractor output files from disk' }
const RUN_BUDGET = 1

const sameStrings = (expected: ReadonlyArray<string>, actual: ReadonlyArray<string>): boolean =>
  expected.length === actual.length && expected.every((entry, index) => entry === actual[index])

const compareOutput = (packageName: string, output: OutputName, label: string): void => {
  Differential.compare({
    name: `${label} for ${packageName} matches Microsoft API Extractor except for known differences`,
    reference: (_name: string) => Effect.succeed<ReadonlyArray<string>>([]),
    candidate: (name: string) =>
      outputDifferencesOf({ packageName: name, output }).pipe(
        Effect.map((differences) => comparisonMismatchesOf({ packageName: name, output, differences })),
      ),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert(sameStrings)
}

for (const { name } of PUBLISHED_PACKAGES) {
  compareOutput(name, 'report', 'The API report')
  compareOutput(name, 'untrimmed', 'The untrimmed rollup')
  compareOutput(name, 'alpha', 'The alpha-trimmed rollup')
  compareOutput(name, 'beta', 'The beta-trimmed rollup')
  compareOutput(name, 'public', 'The public rollup')
  compareOutput(name, 'doc-model', 'The doc model after replacing tool name and version')
  compareOutput(name, 'metadata', 'The TSDoc metadata after replacing tool name and version')
  compareOutput(name, 'messages', 'The message set with ids, texts and declarations')
}
