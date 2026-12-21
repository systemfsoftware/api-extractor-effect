import { describe } from '@systemfsoftware/vitest'
import { Schema as S } from 'effect'
import type { MessageSettings } from '../../input/extraction-input.service.js'
import { AnalysisMessage } from '../analysis-message.schema.js'
import {
  consoleLines,
  consoleMessages,
  messageCounts,
  messageRoutingOf,
  reportedMessages,
  reportWarnings,
} from '../message-reporting.js'

const Level = S.Literals(['error', 'warning', 'none'])
const Rule = S.Struct({ logLevel: Level, addToApiReportFile: S.Boolean })
const Draw = S.Struct({
  message: AnalysisMessage,
  extractor: Rule,
  tsdoc: Rule,
  compiler: Rule,
  override: Rule,
  hasOverride: S.Boolean,
  reportEnabled: S.Boolean,
})
type Draw = typeof Draw.Type
type RuleValue = Draw['extractor']

const table = (fallback: RuleValue, messageId: string, override: RuleValue, hasOverride: boolean) =>
  hasOverride ? { default: fallback, [messageId]: override } : { default: fallback }

const settingsOf = (draw: Draw): MessageSettings => ({
  compiler: table(draw.compiler, draw.message.messageId, draw.override, draw.hasOverride),
  extractor: table(draw.extractor, draw.message.messageId, draw.override, draw.hasOverride),
  tsdoc: table(draw.tsdoc, draw.message.messageId, draw.override, draw.hasOverride),
})

const expectedRule = (draw: Draw): RuleValue => {
  const categoryRule = draw.message.category === 'TSDoc' ? draw.tsdoc : draw.message.category === 'Compiler' ? draw.compiler : draw.extractor
  return draw.hasOverride ? draw.override : categoryRule
}

const routeMessage = (draw: Draw) => {
  const routing = messageRoutingOf({ settings: settingsOf(draw), reportEnabled: draw.reportEnabled })
  const messages = [draw.message]
  return {
    reportEnabled: routing.reportEnabled,
    rule: routing.ruleFor(draw.message),
    console: consoleMessages(routing)(messages),
    counts: messageCounts(routing)(messages),
    warnings: reportWarnings(routing)(messages),
    reported: reportedMessages(routing)(messages),
    lines: consoleLines(routing)(messages),
  }
}

const expectedOf = (draw: Draw) => {
  const rule = expectedRule(draw)
  const visible = rule.logLevel !== 'none'
  const reportHandled = draw.reportEnabled && rule.addToApiReportFile === true
  const consoleCount = visible && !reportHandled ? 1 : 0
  const reportCount = visible && draw.reportEnabled && rule.addToApiReportFile === true ? 1 : 0
  return {
    reportEnabled: draw.reportEnabled,
    rule: { logLevel: rule.logLevel, addToApiReportFile: rule.addToApiReportFile === true },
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

const actualOf = (draw: Draw, output: ReturnType<typeof routeMessage>) => {
  const consoleCount = output.console.length
  const reportCount = output.warnings.length
  const line = output.lines[0] ?? ''
  const warning = output.warnings[0]
  const prefix = expectedRule(draw).logLevel === 'error' ? 'Error: ' : 'Warning: '
  return {
    reportEnabled: output.reportEnabled,
    rule: { logLevel: output.rule.logLevel, addToApiReportFile: output.rule.addToApiReportFile === true },
    consoleCount,
    counts: output.counts,
    reportCount,
    reportedCount: output.reported.length,
    lineCount: output.lines.length,
    lineLabelOk: consoleCount === 0 || line.startsWith(prefix),
    lineIdOk: consoleCount === 0 || line.includes(`(${draw.message.messageId})`),
    warningItemOk: reportCount === 0 || warning?.item === draw.message.item,
    warningTextOk: reportCount === 0 || (warning?.text ?? '').startsWith(`(${draw.message.messageId}) `),
  }
}

const expectedChecks = (draw: Draw) => {
  const expected = expectedOf(draw)
  return {
    ...expected,
    lineLabelOk: true,
    lineIdOk: true,
    warningItemOk: true,
    warningTextOk: true,
  }
}

describe('message routing invariants', (it) => {
  it.prop(
    'a generated message routes by category, honours an id override and places visible messages in exactly one output',
    {
      of: [Draw],
      subject: routeMessage,
      cover: {
        visible: [(draw: Draw) => expectedRule(draw).logLevel !== 'none', 0.05],
        suppressed: [(draw: Draw) => expectedRule(draw).logLevel === 'none', 0.05],
        reportRouted: [(draw: Draw) => expectedRule(draw).logLevel !== 'none' && draw.reportEnabled && expectedRule(draw).addToApiReportFile === true, 0.05],
        consoleRouted: [(draw: Draw) => expectedRule(draw).logLevel !== 'none' && !(draw.reportEnabled && expectedRule(draw).addToApiReportFile === true), 0.05],
      },
    },
    (route, [draw]) => {
      const output = route(draw)
      return JSON.stringify(actualOf(draw, output)) === JSON.stringify(expectedChecks(draw))
    },
  )
})
