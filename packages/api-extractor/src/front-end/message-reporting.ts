import type { AnalysisMessage } from '../front-end/analysis-message.schema.js'
import type { MessageReportingRule, MessageReportingTable } from '../input/api-extractor-file.schema.js'
import type { MessageSettings } from '../input/extraction-input.service.js'

export type MessageRouting = {
  readonly ruleFor: (messageId: string) => MessageReportingRule
}

const FALLBACK_RULE: MessageReportingRule = { logLevel: 'warning' }

const tableDefault = (table: MessageReportingTable): MessageReportingRule => table['default'] ?? FALLBACK_RULE

const ruleIn = (table: MessageReportingTable) => (messageId: string): MessageReportingRule =>
  table[messageId] ?? tableDefault(table)

export const messageRoutingOf = (settings: MessageSettings): MessageRouting => {
  const extractorRule = ruleIn(settings.extractor)
  return { ruleFor: extractorRule }
}

export const reportedMessages = (routing: MessageRouting) => (messages: ReadonlyArray<AnalysisMessage>): ReadonlyArray<AnalysisMessage> =>
  messages.filter((message) => routing.ruleFor(message.messageId).logLevel !== 'none')

export const messageCounts = (routing: MessageRouting) => (
  messages: ReadonlyArray<AnalysisMessage>,
): { readonly errors: number; readonly warnings: number } => {
  const counted = reportedMessages(routing)(messages)
  return {
    errors: counted.filter((message) => routing.ruleFor(message.messageId).logLevel === 'error').length,
    warnings: counted.filter((message) => routing.ruleFor(message.messageId).logLevel === 'warning').length,
  }
}

export const reportWarnings = (routing: MessageRouting) => (
  messages: ReadonlyArray<AnalysisMessage>,
): ReadonlyArray<{ readonly item: string; readonly text: string }> =>
  messages
    .filter((message) => {
      const rule = routing.ruleFor(message.messageId)
      return rule.logLevel !== 'none' && rule.addToApiReportFile === true
    })
    .map((message) => ({ item: message.item, text: `(${message.messageId}) ${messageTextOf(message)}` }))

const quoted = (value: string): string => `"${value}"`

export const messageTextOf = (message: AnalysisMessage): string => {
  switch (message.messageId) {
    case 'ae-forgotten-export':
      return `The symbol ${quoted(message.symbol)} needs to be exported by the entry point ${message.entryPoint}`
    case 'ae-internal-missing-underscore':
      return `The name ${quoted(message.symbol)} should be prefixed with an underscore because the declaration is marked as @internal`
    case 'ae-different-release-tags':
      return 'This symbol has another declaration with a different release tag'
    case 'ae-internal-mixed-release-tag':
      return `Mixed release tags are not allowed for ${quoted(message.symbol)} because one of its declarations is marked as @internal`
    case 'ae-incompatible-release-tags':
      return `The symbol ${quoted(message.symbol)} is marked as @public, but its signature references ${quoted(message.item)} which is marked with a lower release tag`
    case 'ae-extra-release-tag':
      return 'The doc comment should not contain more than one release tag'
    case 'ae-undocumented':
      return `Missing documentation for ${quoted(message.symbol)}.`
    case 'ae-misplaced-package-tag':
      return 'The @packageDocumentation comment must appear at the top of entry point *.d.ts file'
    case 'ae-missing-release-tag':
      return `${quoted(message.symbol)} is part of the package's API, but it is missing a release tag (@alpha, @beta, @public, or @internal)`
    case 'ae-setter-with-docs':
      return `The doc comment for the property ${quoted(message.symbol)} must appear on the getter, not the setter`
    case 'ae-missing-getter':
      return `The property ${quoted(message.symbol)} has a setter but no getter.`
    case 'ae-unresolved-import-path':
      return `The inline import path ${quoted(message.symbol)} could not be resolved, so it would be emitted unchanged into the .d.ts rollup, where it does not resolve to anything`
    case 'ae-wrong-input-file-type':
      return 'Incorrect file type; API Extractor expects to analyze compiler outputs with the .d.ts file extension'
    case 'ae-preapproved-bad-release-tag':
      return `The @preapproved tag cannot be applied to ${quoted(message.symbol)} because it is not marked as @internal`
    case 'ae-preapproved-unsupported-type':
      return `The @preapproved tag cannot be applied to ${quoted(message.symbol)} because it is not a supported declaration type`
    case 'ae-cyclic-inherit-doc':
      return `The @inheritDoc tag for ${quoted(message.symbol)} refers to its own declaration`
    case 'ae-unresolved-inheritdoc-base':
      return 'The @inheritDoc tag needs a TSDoc declaration reference; signature matching is not supported yet'
    case 'ae-unresolved-inheritdoc-reference':
      return `The @inheritDoc reference could not be resolved: ${quoted(message.item)} is not exported`
    case 'ae-unresolved-link':
      return `The @link reference could not be resolved: ${quoted(message.symbol)} is not exported`
  }
}
