import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect } from 'effect'
import {
  differenceOfBytes,
  differenceOfJson,
  differenceOfMessages,
  readBytesOutput,
  readDocModelOutput,
  readMessagesOutput,
  readMetadataOutput,
} from './__fixtures__/compare.js'
import { knownEntriesFor } from './__fixtures__/known-differences.js'
import { PUBLISHED_PACKAGES } from './__fixtures__/packages.js'
import { OUTPUT_FILES } from './__fixtures__/prepared.js'

const Feature = makeFeature({ it })

Feature('Comparing the API extractor with Microsoft on published packages')
  .withLayer(NodeServices.layer)
  .live('the prepared published-package outputs are read from disk')
  .body(({ scenarioOutline }) => {
    scenarioOutline(
      'The API report for <name> matches Microsoft\'s report byte for byte',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both report files are read from disk')('output', (scope) =>
            readBytesOutput(scope.row.name, OUTPUT_FILES.report),
          ),
          Then('the report difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfBytes(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'report'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The untrimmed rollup for <name> matches Microsoft\'s rollup byte for byte',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both untrimmed rollup files are read from disk')('output', (scope) =>
            readBytesOutput(scope.row.name, OUTPUT_FILES.untrimmed),
          ),
          Then('the untrimmed rollup difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfBytes(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'untrimmed'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The alpha-trimmed rollup for <name> matches Microsoft\'s rollup byte for byte',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both alpha rollup files are read from disk')('output', (scope) =>
            readBytesOutput(scope.row.name, OUTPUT_FILES.alpha),
          ),
          Then('the alpha rollup difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfBytes(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'alpha'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The beta-trimmed rollup for <name> matches Microsoft\'s rollup byte for byte',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both beta rollup files are read from disk')('output', (scope) =>
            readBytesOutput(scope.row.name, OUTPUT_FILES.beta),
          ),
          Then('the beta rollup difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfBytes(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'beta'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The public rollup for <name> matches Microsoft\'s rollup byte for byte',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both public rollup files are read from disk')('output', (scope) =>
            readBytesOutput(scope.row.name, OUTPUT_FILES.public),
          ),
          Then('the public rollup difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfBytes(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'public'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The doc model for <name> matches Microsoft\'s after replacing tool name and version',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both doc model files are decoded and normalized')('output', (scope) => readDocModelOutput(scope.row.name)),
          Then('the doc model difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfJson(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'doc-model'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The TSDoc metadata for <name> matches Microsoft\'s after replacing tool name and version',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both TSDoc metadata files are decoded and normalized')('output', (scope) => readMetadataOutput(scope.row.name)),
          Then('the TSDoc metadata difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfJson(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'metadata'),
            ),
          ),
        ),
    )

    scenarioOutline(
      'The message set for <name> matches Microsoft\'s with ids, texts and declarations',
      PUBLISHED_PACKAGES,
      (row) =>
        Gherkin.Do.pipe(
          Given('the prepared package and both extractors have run')('row', () => Effect.succeed(row)),
          When('both message files are read from disk')('output', (scope) => readMessagesOutput(scope.row.name)),
          Then('the message difference matches the known differences for this package')((scope, expect) =>
            expect(differenceOfMessages(scope.output.ours, scope.output.microsoft)).toEqual(
              knownEntriesFor(scope.row.name, 'messages'),
            ),
          ),
        ),
    )
  })
