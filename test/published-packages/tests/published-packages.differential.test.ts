import { Differential } from '@systemfsoftware/differential-spec'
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

const HOST_BOUND = { timeout: 10_000, reason: 'reads prepared extractor output files from disk' }
const RUN_BUDGET = 1

const sameEntries = (ours: ReadonlyArray<string>, expected: ReadonlyArray<string>): boolean =>
  ours.length === expected.length && ours.every((entry, index) => entry === expected[index])

const compareBytes = (packageName: string, output: OutputName, label: string): void => {
  Differential.compare({
    name: `${label} for ${packageName} matches Microsoft API Extractor`,
    reference: (name: string) => readBytesOutput('microsoft', { packageName: name, file: OUTPUT_FILES[output] }),
    candidate: (name: string) => readBytesOutput('ours', { packageName: name, file: OUTPUT_FILES[output] }),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((microsoft, ours) =>
      sameEntries(differenceOfBytes(ours, microsoft), knownEntriesFor(packageName, output)),
    )
}

const compareDocModel = (packageName: string): void => {
  Differential.compare({
    name: `The doc model for ${packageName} matches Microsoft API Extractor after replacing tool name and version`,
    reference: (name: string) => readDocModelOutput('microsoft', name),
    candidate: (name: string) => readDocModelOutput('ours', name),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((microsoft, ours) =>
      sameEntries(differenceOfBytes(ours, microsoft), knownEntriesFor(packageName, 'doc-model')),
    )
}

const compareMetadata = (packageName: string): void => {
  Differential.compare({
    name: `The TSDoc metadata for ${packageName} matches Microsoft API Extractor after replacing tool name and version`,
    reference: (name: string) => readMetadataOutput('microsoft', name),
    candidate: (name: string) => readMetadataOutput('ours', name),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((microsoft, ours) =>
      sameEntries(differenceOfBytes(ours, microsoft), knownEntriesFor(packageName, 'metadata')),
    )
}

const compareMessages = (packageName: string): void => {
  Differential.compare({
    name: `The message set for ${packageName} matches Microsoft API Extractor with ids, texts and declarations`,
    reference: (name: string) => readMessagesOutput('microsoft', name),
    candidate: (name: string) => readMessagesOutput('ours', name),
  })
    .on(fc.constant(packageName), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((microsoft, ours) =>
      sameEntries(differenceOfMessages(ours, microsoft), knownEntriesFor(packageName, 'messages')),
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
