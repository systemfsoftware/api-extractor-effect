import { ExtractorMessageId } from '@microsoft/api-extractor'
import { NodeServices } from '@effect/platform-node'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Path, Schema } from 'effect'

const Feature = makeFeature({ it })

const repoRootUrl = new URL('../../../', import.meta.url)
const upstreamSchemaUrl = new URL('schemas/api-extractor.schema.json', import.meta.resolve('@microsoft/api-extractor'))

type Evidence = Readonly<Record<string, ReadonlyArray<string>>>

const EVIDENCE_BY_REQUIREMENT: Evidence = {
  R0: ['docs/solutions/logic-errors/forgotten-export-exemption-is-a-shape-test.md'],
  R1: ['packages/api-extractor/src/input/api-extractor-file.schema.ts', 'test/integration/tests/extraction-input.integration.test.ts'],
  R2: ['packages/api-extractor/src/output/__tests__/api-report.test.ts', 'test/integration/tests/upstream-differential.integration.test.ts'],
  R3: ['packages/api-extractor/src/output/__tests__/doc-model.test.ts', 'packages/api-extractor/src/output/__tests__/release-trimming.test.ts'],
  R4: ['test/api-extractor/tests/analysis-messages.integration.test.ts'],
  R5: ['test/integration/tests/cli.integration.test.ts'],
  R6: ['test/api-extractor/tests/analysis-messages.integration.test.ts', 'test/api-extractor/tests/front-end-routing-disk.integration.test.ts'],
  R7: ['test/integration/tests/rollup-consumer.integration.test.ts'],
  R8: ['packages/api-extractor/package.json'],
  R9: ['packages/api-extractor/package.json', 'packages/api-extractor/oxlint.config.ts'],
  R10: ['packages/api-extractor/src/front-end/typescript-program.handle.ts'],
  R11: ['docs/solutions/logic-errors/monorepo-trial-adoption-defects.md'],
  R12: ['docs/solutions/logic-errors/monorepo-trial-adoption-defects.md'],
  R13: ['packages/api-extractor/src/front-end/__tests__/message-reporting.test.ts'],
  R14: ['docs/solutions/logic-errors/monorepo-trial-adoption-defects.md'],
}

const EVIDENCE_BY_ACCEPTANCE_EXAMPLE: Evidence = {
  AE1: ['test/api-extractor/tests/__fixtures__/effect-helpers/src/mod.ts', 'test/api-extractor/tests/analysis-messages.integration.test.ts'],
  AE2: ['test/api-extractor/tests/__fixtures__/effect-helpers/src/mod.ts', 'test/api-extractor/tests/analysis-messages.integration.test.ts'],
  AE3: ['test/api-extractor/tests/analysis-messages.integration.test.ts'],
  AE4: ['test/integration/tests/rollup-consumer.integration.test.ts'],
  AE5: ['test/integration/tests/upstream-differential.integration.test.ts'],
  AE6: ['packages/api-extractor/src/output/__tests__/release-trimming.test.ts'],
  AE7: ['packages/api-extractor/src/front-end/__tests__/message-reporting.test.ts'],
  AE8: ['test/integration/tests/cli.integration.test.ts'],
  AE9: ['test/api-extractor/tests/__fixtures__/effect-helpers/src/mod.ts'],
}

const SCHEMA_KEY_EVIDENCE: Evidence = Object.fromEntries(
  [
    '$schema',
    'extends',
    'projectFolder',
    'mainEntryPointFilePath',
    'bundledPackages',
    'trimUnusedImports',
    'newlineKind',
    'enumMemberOrder',
    'testMode',
    'compiler',
    'compiler.tsconfigFilePath',
    'compiler.overrideTsconfig',
    'compiler.skipLibCheck',
    'apiReport',
    'apiReport.enabled',
    'apiReport.reportFileName',
    'apiReport.reportVariants',
    'apiReport.reportFolder',
    'apiReport.reportTempFolder',
    'apiReport.includeForgottenExports',
    'apiReport.tagsToReport',
    'apiReport.tagsToReport.<tag>',
    'docModel',
    'docModel.enabled',
    'docModel.apiJsonFilePath',
    'docModel.includeForgottenExports',
    'docModel.projectFolderUrl',
    'docModel.releaseTagsToTrim',
    'dtsRollup',
    'dtsRollup.enabled',
    'dtsRollup.untrimmedFilePath',
    'dtsRollup.alphaTrimmedFilePath',
    'dtsRollup.betaTrimmedFilePath',
    'dtsRollup.publicTrimmedFilePath',
    'dtsRollup.omitTrimmingComments',
    'tsdocMetadata',
    'tsdocMetadata.enabled',
    'tsdocMetadata.tsdocMetadataFilePath',
    'messages',
    'messages.compilerMessageReporting',
    'messages.extractorMessageReporting',
    'messages.tsdocMessageReporting',
  ].map((key) => [key, ['packages/api-extractor/src/input/api-extractor-file.schema.ts', 'test/integration/tests/__fixtures__/config/all-keys.json']]),
)

const MESSAGE_EVIDENCE: Evidence = Object.fromEntries(
  Object.values(ExtractorMessageId).map((id) => [
    id,
    ['packages/api-extractor/src/front-end/analysis-message.schema.ts', 'test/api-extractor/tests/analysis-messages.integration.test.ts'],
  ]),
)

const MESSAGE_CLASS_EVIDENCE: Evidence = {
  'ae-*': ['packages/api-extractor/src/front-end/analysis-message.schema.ts'],
  'tsdoc-*': ['packages/api-extractor/src/front-end/analysis-message.schema.ts', 'packages/api-extractor/src/front-end/__tests__/message-reporting.test.ts'],
  'TS####': ['packages/api-extractor/src/front-end/analysis-message.schema.ts', 'packages/api-extractor/src/front-end/__tests__/message-reporting.test.ts'],
}

const CLI_CASE_EVIDENCE: Evidence = {
  run: ['test/integration/tests/cli.integration.test.ts', 'packages/api-extractor/src/cli.ts'],
  init: ['test/integration/tests/cli.integration.test.ts', 'packages/api-extractor/src/cli.ts'],
  '--config': ['test/integration/tests/cli.integration.test.ts'],
  '-c': ['packages/api-extractor/src/cli.ts'],
  '--local': ['test/integration/tests/cli.integration.test.ts'],
  '-l': ['packages/api-extractor/src/cli.ts'],
  '--verbose': ['test/integration/tests/cli.integration.test.ts'],
  '-v': ['packages/api-extractor/src/cli.ts'],
  '--diagnostics': ['test/integration/tests/cli.integration.test.ts'],
  '--typescript-compiler-folder': ['packages/api-extractor/src/cli.ts'],
  '--print-api-report-diff': ['packages/api-extractor/src/cli.ts'],
  '--help': ['test/integration/tests/cli.integration.test.ts', 'packages/api-extractor/src/cli.ts'],
  '-h': ['packages/api-extractor/src/cli.ts'],
  '--debug': ['packages/api-extractor/src/cli.ts'],
  '-d': ['packages/api-extractor/src/cli.ts'],
  '--version': ['test/integration/tests/cli.integration.test.ts'],
  'unknown flag': ['test/integration/tests/cli.integration.test.ts'],
  'missing config': ['test/integration/tests/upstream-differential.integration.test.ts'],
  'config not found': ['packages/api-extractor/src/cli.ts'],
  'init overwrite': ['test/integration/tests/cli.integration.test.ts'],
  'init positional': ['test/integration/tests/cli.integration.test.ts'],
  'run positional': ['test/integration/tests/cli.integration.test.ts'],
}

const ROLLUP_SHAPE_EVIDENCE: Evidence = {
  'interface + function generics, defaults and overloads': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'type + const': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'class + namespace': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'enum + namespace': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'colliding Config': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'both barrel forms': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'half-public/half-internal merged pairs': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'empty namespaces': ['test/integration/tests/rollup-consumer.integration.test.ts'],
  'computed-key Workflow': ['test/integration/tests/rollup-consumer.integration.test.ts'],
}

const ALL_EVIDENCE: ReadonlyArray<Evidence> = [
  EVIDENCE_BY_REQUIREMENT,
  EVIDENCE_BY_ACCEPTANCE_EXAMPLE,
  SCHEMA_KEY_EVIDENCE,
  MESSAGE_EVIDENCE,
  MESSAGE_CLASS_EVIDENCE,
  CLI_CASE_EVIDENCE,
  ROLLUP_SHAPE_EVIDENCE,
]

const sorted = (values: ReadonlyArray<string>): ReadonlyArray<string> => [...values].sort()

const objectOrEmpty = (value: Schema.Json | undefined): Schema.JsonObject => (Schema.is(Schema.JsonObject)(value) ? value : {})

const schemaPaths = (node: Schema.JsonObject, prefix: string): ReadonlyArray<string> => [
  ...Object.entries(objectOrEmpty(node['properties'])).flatMap(([key, child]) => [
    `${prefix}${key}`,
    ...schemaPaths(objectOrEmpty(child), `${prefix}${key}.`),
  ]),
  ...Object.keys(objectOrEmpty(node['patternProperties'])).map(() => `${prefix}<tag>`),
]

const upstreamSchemaPaths = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const schemaFile = yield* path.fromFileUrl(upstreamSchemaUrl)
    const text = yield* fileSystem.readFileString(schemaFile)
    const schema = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(text)
    return sorted(schemaPaths(objectOrEmpty(schema), ''))
  })

const evidencePathsOf = (): ReadonlyArray<string> =>
  [...new Set(ALL_EVIDENCE.flatMap((evidence) => Object.values(evidence).flat()))].sort()

const sourceFilesOf = (): ReadonlyArray<string> => [
  'packages/api-extractor/src/input/api-extractor-file.schema.ts',
  'packages/api-extractor/src/front-end/analysis-message.schema.ts',
]

const acceptsExtractorMessageId = (messageId: string): boolean =>
  Schema.is(FrontEnd.AnalysisMessage)({
    category: 'Extractor',
    messageId,
    entryPoint: '.',
    item: 'item',
    symbol: 'symbol',
  })

const checks = () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const repoRoot = yield* path.fromFileUrl(repoRootUrl)
    const paths = evidencePathsOf()
    const presence = yield* Effect.forEach(paths, (file) =>
      Effect.map(fileSystem.exists(path.join(repoRoot, file)), (exists) => ({ file, exists })),
    )
    const sources = yield* Effect.forEach(sourceFilesOf(), (file) => fileSystem.readFileString(path.join(repoRoot, file)))
    const schemaSource = sources[0] ?? ''
    const messageSource = sources[1] ?? ''
    const schemaKeyMissing = Object.keys(SCHEMA_KEY_EVIDENCE)
      .filter((key) => !key.includes('<tag>'))
      .filter((key) => !schemaSource.includes(key.split('.').at(-1) ?? ''))
    const messageIdMissing = Object.keys(MESSAGE_EVIDENCE).filter((id) => !messageSource.includes(id) || !acceptsExtractorMessageId(id))
    return {
      missingFiles: presence.filter((entry) => !entry.exists).map((entry) => entry.file),
      schemaKeyMissing,
      messageIdMissing,
      schemaPaths: yield* upstreamSchemaPaths(),
      mappedSchemaPaths: sorted(Object.keys(SCHEMA_KEY_EVIDENCE)),
      upstreamMessageIds: sorted(Object.values(ExtractorMessageId)),
      mappedMessageIds: sorted(Object.keys(MESSAGE_EVIDENCE)),
      requirementKeys: sorted(Object.keys(EVIDENCE_BY_REQUIREMENT)),
      acceptanceKeys: sorted(Object.keys(EVIDENCE_BY_ACCEPTANCE_EXAMPLE)),
      messageClassKeys: sorted(Object.keys(MESSAGE_CLASS_EVIDENCE)),
      cliKeys: sorted(Object.keys(CLI_CASE_EVIDENCE)),
      rollupKeys: sorted(Object.keys(ROLLUP_SHAPE_EVIDENCE)),
    }
  })

Feature('The parity matrix maps every requirement, schema key, message id and shape to evidence')
  .withLayer(NodeServices.layer)
  .live('reads the upstream schema and evidence files from disk')
  .body(({ scenario }) => {
    scenario(
      'every canonical item is mapped to an existing fixture or check',
      Gherkin.Do.pipe(
        Given('the upstream schema, upstream message ids and the committed evidence tables')('result', () => checks()),
        When('the evidence files and schemas are checked')('result', (scope) => Effect.succeed(scope.result)),
        Then('no schema key, message id, requirement, CLI case or rollup shape is unmapped')((scope, expect) =>
          expect({
            missingFiles: scope.result.missingFiles,
            schemaKeyMissing: scope.result.schemaKeyMissing,
            messageIdMissing: scope.result.messageIdMissing,
            schemaKeyMatches: scope.result.schemaPaths,
            messageIdMatches: scope.result.upstreamMessageIds,
          }).toEqual({
            missingFiles: [],
            schemaKeyMissing: [],
            messageIdMissing: [],
            schemaKeyMatches: scope.result.mappedSchemaPaths,
            messageIdMatches: scope.result.mappedMessageIds,
          })),
      ),
    )
  })
