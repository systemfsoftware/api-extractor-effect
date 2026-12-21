import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { FrontEnd } from '@systemfsoftware/api-extractor'
import { Effect } from 'effect'

const Feature = makeFeature({ it })

type LogLevel = 'error' | 'warning' | 'none'
type RuleValue = { readonly logLevel: LogLevel; readonly addToApiReportFile: boolean }

type Draw = {
  readonly message: FrontEnd.AnalysisMessage
  readonly compiler: RuleValue
  readonly tsdoc: RuleValue
  readonly extractor: RuleValue
  readonly override: RuleValue
  readonly hasOverride: boolean
  readonly reportEnabled: boolean
}

type RouteCheck = { readonly ok: boolean; readonly draw: Draw }

const RULES: ReadonlyArray<RuleValue> = (['error', 'warning', 'none'] as const).flatMap((logLevel) =>
  [false, true].map((addToApiReportFile) => ({ logLevel, addToApiReportFile })),
)

const MESSAGES: ReadonlyArray<FrontEnd.AnalysisMessage> = [
  { category: 'Extractor', messageId: 'ae-undocumented', entryPoint: 'index', item: 'item', symbol: 'symbol' },
  {
    category: 'TSDoc',
    messageId: 'tsdoc-undefined-tag',
    entryPoint: 'index',
    item: 'item',
    symbol: 'symbol',
    text: 'tag',
    sourceFile: 'index.d.ts',
    line: 1,
    column: 1,
  },
  { category: 'Compiler', messageId: 'TS1234', entryPoint: 'index', item: 'item', symbol: 'symbol', text: 'diagnostic' },
]

const CASES: ReadonlyArray<Draw> = MESSAGES.flatMap((message, messageIndex) =>
  RULES.flatMap((override, overrideIndex) =>
    [false, true].flatMap((hasOverride) =>
      [false, true].flatMap((reportEnabled) => {
        const index = (overrideIndex + messageIndex) % RULES.length
        return [
          {
            message,
            compiler: RULES[index] ?? override,
            tsdoc: RULES[(index + 2) % RULES.length] ?? override,
            extractor: RULES[(index + 4) % RULES.length] ?? override,
            override,
            hasOverride,
            reportEnabled,
          },
        ]
      }),
    ),
  ),
)

const table = (fallback: RuleValue, messageId: string, override: RuleValue, hasOverride: boolean) =>
  hasOverride ? { default: fallback, [messageId]: override } : { default: fallback }

const settingsOf = (draw: Draw) => ({
  compiler: table(draw.compiler, draw.message.messageId, draw.override, draw.hasOverride && draw.message.category === 'Compiler'),
  extractor: table(draw.extractor, draw.message.messageId, draw.override, draw.hasOverride && draw.message.category === 'Extractor'),
  tsdoc: table(draw.tsdoc, draw.message.messageId, draw.override, draw.hasOverride && draw.message.category === 'TSDoc'),
})

const expectedRule = (draw: Draw): RuleValue => {
  const categoryRule = draw.message.category === 'TSDoc' ? draw.tsdoc : draw.message.category === 'Compiler' ? draw.compiler : draw.extractor
  return draw.hasOverride ? draw.override : categoryRule
}

const expectedOf = (draw: Draw) => {
  const rule = expectedRule(draw)
  const visible = rule.logLevel !== 'none'
  const reportHandled = draw.reportEnabled && rule.addToApiReportFile
  const consoleCount = visible && !reportHandled ? 1 : 0
  const reportCount = visible && draw.reportEnabled && rule.addToApiReportFile ? 1 : 0
  return {
    reportEnabled: draw.reportEnabled,
    rule,
    consoleCount,
    counts: {
      errors: consoleCount === 1 && rule.logLevel === 'error' ? 1 : 0,
      warnings: consoleCount === 1 && rule.logLevel === 'warning' ? 1 : 0,
    },
    reportCount,
    reportedCount: visible ? 1 : 0,
    lineCount: consoleCount,
  }
}

const routeCase = (draw: Draw): RouteCheck => {
  const messages = [draw.message]
  const routing = FrontEnd.messageRoutingOf({ settings: settingsOf(draw), reportEnabled: draw.reportEnabled })
  const rule = routing.ruleFor(draw.message)
  const consoleMessages = FrontEnd.consoleMessages(routing)(messages)
  const warnings = FrontEnd.reportWarnings(routing)(messages)
  const reported = FrontEnd.reportedMessages(routing)(messages)
  const lines = FrontEnd.consoleLines(routing)(messages)
  const counts = FrontEnd.messageCounts(routing)(messages)
  const expected = expectedOf(draw)
  const line = lines[0] ?? ''
  const warning = warnings[0]
  const prefix = expected.rule.logLevel === 'error' ? 'Error: ' : 'Warning: '
  const ok = [
    routing.reportEnabled === expected.reportEnabled,
    rule.logLevel === expected.rule.logLevel,
    (rule.addToApiReportFile === true) === expected.rule.addToApiReportFile,
    consoleMessages.length === expected.consoleCount,
    counts.errors === expected.counts.errors,
    counts.warnings === expected.counts.warnings,
    warnings.length === expected.reportCount,
    reported.length === expected.reportedCount,
    lines.length === expected.lineCount,
    consoleMessages.length === 0 || line.startsWith(prefix),
    consoleMessages.length === 0 || line.includes(`(${draw.message.messageId})`),
    warnings.length === 0 || warning?.item === draw.message.item,
    warnings.length === 0 || (warning?.text ?? '').startsWith(`(${draw.message.messageId}) `),
  ].every(Boolean)
  return { ok, draw }
}

Feature('Message reporting routes each message by category and configured rule')
  .withLayer(FrontEnd.declarationParserLayer)
  .body(({ scenario }) => {
    scenario(
      'every generated category, rule and override routes matches the oracle',
      Gherkin.Do.pipe(
        Given('the generated matrix of messages, category rules and overrides')('cases', () => Effect.succeed(CASES)),
        When('each message is routed')('routed', (scope) => Effect.succeed(scope.cases.map(routeCase))),
        Then('no routed message differs from the oracle')((scope, expect) =>
          expect(scope.routed.filter((entry) => !entry.ok)).toEqual([]),
        ),
      ),
    )
  })
