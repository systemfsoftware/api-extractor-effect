import { describe } from '@systemfsoftware/vitest'
import { Schema as S } from 'effect'
import type { MessageSettings } from '../../input/extraction-input.service.js'
import { AnalysisMessage } from '../analysis-message.schema.js'
import {
  consoleLines,
  consoleMessages,
  messageCounts,
  messageRoutingOf,
  messageTextOf,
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

const table = (fallback: Draw['extractor'], messageId: string, override: Draw['override'], hasOverride: boolean) =>
  hasOverride ? { default: fallback, [messageId]: override } : { default: fallback }

const settingsOf = (draw: Draw): MessageSettings => ({
  compiler: table(draw.compiler, draw.message.messageId, draw.override, draw.hasOverride),
  extractor: table(draw.extractor, draw.message.messageId, draw.override, draw.hasOverride),
  tsdoc: table(draw.tsdoc, draw.message.messageId, draw.override, draw.hasOverride),
})

const expectedRule = (draw: Draw) => {
  const categoryRule = draw.message.category === 'TSDoc' ? draw.tsdoc : draw.message.category === 'Compiler' ? draw.compiler : draw.extractor
  return draw.hasOverride ? draw.override : categoryRule
}

describe('message routing invariants', (it) => {
  it.prop(
    'a generated message routes by category, honours an id override and places visible messages in exactly one output',
    { of: [Draw], subject: messageRoutingOf },
    (messageRoutingOf, [draw]) => {
      const routing = messageRoutingOf({ settings: settingsOf(draw), reportEnabled: draw.reportEnabled })
      const messages = [draw.message]
      const rule = expectedRule(draw)
      const routed = routing.ruleFor(draw.message)
      const visible = rule.logLevel !== 'none'
      const reportHandled = draw.reportEnabled && rule.addToApiReportFile === true
      const onConsole = visible && !reportHandled
      const console = consoleMessages(routing)(messages)
      const counts = messageCounts(routing)(messages)
      const warnings = reportWarnings(routing)(messages)
      const reported = reportedMessages(routing)(messages)
      const lines = consoleLines(routing)(messages)
      const levelLabel = rule.logLevel === 'error' ? 'Error' : 'Warning'

      if (routed.logLevel !== rule.logLevel || (routed.addToApiReportFile === true) !== (rule.addToApiReportFile === true)) {
        return false
      }
      if ((visible ? 1 : 0) !== reported.length) return false
      if ((onConsole ? 1 : 0) !== console.length) return false
      if ((onConsole ? 1 : 0) !== lines.length) return false
      if ((visible && draw.reportEnabled && rule.addToApiReportFile === true ? 1 : 0) !== warnings.length) return false
      if (counts.errors !== (onConsole && rule.logLevel === 'error' ? 1 : 0)) return false
      if (counts.warnings !== (onConsole && rule.logLevel === 'warning' ? 1 : 0)) return false
      if (onConsole && !(lines[0] ?? '').startsWith(`${levelLabel}: `)) return false
      if (onConsole && !(lines[0] ?? '').includes(`(${draw.message.messageId}) ${messageTextOf(draw.message)}`)) return false
      if (
        warnings.length === 1 &&
        (warnings[0]?.item !== draw.message.item ||
          warnings[0]?.text !== `(${draw.message.messageId}) ${messageTextOf(draw.message)}`)
      ) {
        return false
      }
      return true
    },
  )
})
