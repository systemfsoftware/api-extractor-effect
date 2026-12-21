import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer } from 'effect'

const Feature = makeFeature({ it })

const rule = (logLevel: 'error' | 'warning' | 'none', addToApiReportFile?: boolean) =>
  addToApiReportFile === undefined ? { logLevel } : { logLevel, addToApiReportFile }

const settingsOf = (overrides: {
  readonly tsdoc?: Record<string, { readonly logLevel: 'error' | 'warning' | 'none'; readonly addToApiReportFile?: boolean }>
  readonly compiler?: Record<string, { readonly logLevel: 'error' | 'warning' | 'none'; readonly addToApiReportFile?: boolean }>
} = {}) => ({
  extractor: { default: rule('warning') },
  tsdoc: { default: rule('warning'), ...overrides.tsdoc },
  compiler: { default: rule('warning'), ...overrides.compiler },
})

const tsdocMessage: FrontEnd.TSDocMessage = {
  category: 'TSDoc',
  messageId: 'tsdoc-undefined-tag',
  entryPoint: '.',
  item: 'x',
  symbol: 'x',
  text: 'The TSDoc tag "@bogus" is not defined in this configuration',
  sourceFile: 'index.d.ts',
  line: 1,
  column: 5,
}

const compilerMessage: FrontEnd.CompilerMessage = {
  category: 'Compiler',
  messageId: 'TS2322',
  entryPoint: '.',
  item: 'src/mod.ts',
  symbol: '',
  text: "Type 'string' is not assignable to type 'number'.",
  sourceFile: 'src/mod.ts',
}

Feature('Message routing applies each category reporting table')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'a TSDoc message is counted as a warning by default and can be suppressed with logLevel none',
      Gherkin.Do.pipe(
        Given('the TSDoc warning and its default and suppressed reporting tables')('inputs', () =>
          Effect.succeed({
            message: tsdocMessage,
            defaultRouted: FrontEnd.messageRoutingOf({ settings: settingsOf(), reportEnabled: true }),
            suppressedRouted: FrontEnd.messageRoutingOf({ settings: settingsOf({ tsdoc: { 'tsdoc-undefined-tag': rule('none') } }), reportEnabled: true }),
          })),
        When('the message is counted under both tables')('counts', (scope) =>
          Effect.sync(() => ({
            default: FrontEnd.messageCounts(scope.inputs.defaultRouted)([scope.inputs.message]),
            suppressed: FrontEnd.messageCounts(scope.inputs.suppressedRouted)([scope.inputs.message]),
          }))),
        Then('the default counts one warning and none counts nothing')((scope, expect) =>
          expect(scope.counts).toEqual({
            default: { errors: 0, warnings: 1 },
            suppressed: { errors: 0, warnings: 0 },
          })),
      ),
    )

    scenario(
      'a TSDoc message routed to the API report appears as a warning and is not double-counted on the console',
      Gherkin.Do.pipe(
        Given('a TSDoc warning whose table adds it to the report')('inputs', () =>
          Effect.succeed({
            message: tsdocMessage,
            routing: FrontEnd.messageRoutingOf({
              settings: settingsOf({ tsdoc: { 'tsdoc-undefined-tag': rule('warning', true) } }),
              reportEnabled: true,
            }),
          })),
        When('the message is routed to the report and console')('output', (scope) =>
          Effect.sync(() => ({
            report: FrontEnd.reportWarnings(scope.inputs.routing)([scope.inputs.message]),
            counts: FrontEnd.messageCounts(scope.inputs.routing)([scope.inputs.message]),
            console: FrontEnd.consoleMessages(scope.inputs.routing)([scope.inputs.message]),
          }))),
        Then('the report warning carries the item and message text while the console count is zero')((scope, expect) =>
          expect(scope.output).toEqual({
            report: [{
              item: 'x',
              text: '(tsdoc-undefined-tag) The TSDoc tag "@bogus" is not defined in this configuration',
            }],
            counts: { errors: 0, warnings: 0 },
            console: [],
          })),
      ),
    )

    scenario(
      'a compiler diagnostic follows error, warning and none rules and its report placement',
      Gherkin.Do.pipe(
        Given('a TS2322 compiler diagnostic with error, warning, none and report-routed tables')('inputs', () =>
          Effect.succeed({
            message: compilerMessage,
            errorRouting: FrontEnd.messageRoutingOf({ settings: settingsOf({ compiler: { TS2322: rule('error') } }), reportEnabled: false }),
            warningRouting: FrontEnd.messageRoutingOf({ settings: settingsOf({ compiler: { TS2322: rule('warning') } }), reportEnabled: false }),
            noneRouting: FrontEnd.messageRoutingOf({ settings: settingsOf({ compiler: { TS2322: rule('none') } }), reportEnabled: false }),
            reportRouting: FrontEnd.messageRoutingOf({ settings: settingsOf({ compiler: { TS2322: rule('warning', true) } }), reportEnabled: true }),
          })),
        When('the diagnostic is counted under each routing')('counts', (scope) =>
          Effect.sync(() => ({
            error: FrontEnd.messageCounts(scope.inputs.errorRouting)([scope.inputs.message]),
            warning: FrontEnd.messageCounts(scope.inputs.warningRouting)([scope.inputs.message]),
            none: FrontEnd.messageCounts(scope.inputs.noneRouting)([scope.inputs.message]),
            report: {
              counts: FrontEnd.messageCounts(scope.inputs.reportRouting)([scope.inputs.message]),
              warnings: FrontEnd.reportWarnings(scope.inputs.reportRouting)([scope.inputs.message]),
            },
          }))),
        Then('error counts one error, warning one warning, none zero, and report placement drops the console count')((scope, expect) =>
          expect(scope.counts).toEqual({
            error: { errors: 1, warnings: 0 },
            warning: { errors: 0, warnings: 1 },
            none: { errors: 0, warnings: 0 },
            report: {
              counts: { errors: 0, warnings: 0 },
              warnings: [{ item: 'src/mod.ts', text: '(TS2322) Type \'string\' is not assignable to type \'number\'.' }],
            },
          })),
      ),
    )
  })
