import { Match, Option } from 'effect'
import type { AnalysisMessage, ExtractorMessage } from '../front-end/analysis-message.schema.js'
import type { MessageReportingRule, MessageReportingTable } from '../input/api-extractor-file.schema.js'
import type { MessageSettings } from '../input/extraction-input.service.js'

export type MessageRouting = {
  readonly ruleFor: (message: AnalysisMessage) => MessageReportingRule
  readonly reportEnabled: boolean
}

const FALLBACK_RULE: MessageReportingRule = { logLevel: 'warning' }

const tableDefault = (table: MessageReportingTable): MessageReportingRule => table['default'] ?? FALLBACK_RULE

const ruleIn = (table: MessageReportingTable) => (messageId: string): MessageReportingRule =>
  table[messageId] ?? tableDefault(table)

const tableFor = (settings: MessageSettings) => (message: AnalysisMessage): MessageReportingTable =>
  Match.value(message.category).pipe(
    Match.when('TSDoc', () => settings.tsdoc),
    Match.when('Compiler', () => settings.compiler),
    Match.orElse(() => settings.extractor),
  )

export const messageRoutingOf = (input: { readonly settings: MessageSettings; readonly reportEnabled: boolean }): MessageRouting => ({
  ruleFor: (message) => ruleIn(tableFor(input.settings)(message))(message.messageId),
  reportEnabled: input.reportEnabled,
})

const visibleRule = (routing: MessageRouting) => (message: AnalysisMessage): boolean =>
  routing.ruleFor(message).logLevel !== 'none'

const reportRouted = (routing: MessageRouting) => (message: AnalysisMessage): boolean =>
  routing.ruleFor(message).addToApiReportFile === true

const routedToReport = (routing: MessageRouting) => (message: AnalysisMessage): boolean =>
  routing.reportEnabled && reportRouted(routing)(message)

const notRoutedToReport = (routing: MessageRouting) => (message: AnalysisMessage): boolean => !routedToReport(routing)(message)

export const reportedMessages = (routing: MessageRouting) => (messages: ReadonlyArray<AnalysisMessage>): ReadonlyArray<AnalysisMessage> =>
  messages.filter(visibleRule(routing))

const sourceFileOf = (message: AnalysisMessage): string => message.sourceFile ?? ''
const lineOf = (message: AnalysisMessage): number => message.line ?? 0
const compareText = (left: string, right: string): number => (left === right ? 0 : directionOf(left, right))

const directionOf = (left: string, right: string): number => (left < right ? -1 : 1)

const firstNonZero = (values: ReadonlyArray<number>): number => values.find((value) => value !== 0) ?? 0

const compareMessages = (left: AnalysisMessage, right: AnalysisMessage): number =>
  firstNonZero([
    compareText(sourceFileOf(left), sourceFileOf(right)),
    lineOf(left) - lineOf(right),
    compareText(left.messageId, right.messageId),
  ])

const orderedMessages = (messages: ReadonlyArray<AnalysisMessage>): ReadonlyArray<AnalysisMessage> =>
  [...messages].sort(compareMessages)

export const consoleMessages = (routing: MessageRouting) => (messages: ReadonlyArray<AnalysisMessage>): ReadonlyArray<AnalysisMessage> =>
  orderedMessages(messages.filter(visibleRule(routing)).filter(notRoutedToReport(routing)))

const levelIs = (routing: MessageRouting) => (level: string) => (message: AnalysisMessage): boolean =>
  routing.ruleFor(message).logLevel === level

const countOf = (routing: MessageRouting) => (level: string) => (messages: ReadonlyArray<AnalysisMessage>): number =>
  consoleMessages(routing)(messages).filter(levelIs(routing)(level)).length

export const messageCounts = (routing: MessageRouting) => (
  messages: ReadonlyArray<AnalysisMessage>,
): { readonly errors: number; readonly warnings: number } => ({
  errors: countOf(routing)('error')(messages),
  warnings: countOf(routing)('warning')(messages),
})

const tsdocLocationOf = (message: Extract<AnalysisMessage, { readonly category: 'TSDoc' }>): string =>
  `${message.sourceFile}:${message.line}:${message.column} - `

const compilerFilePathOf = (message: Extract<AnalysisMessage, { readonly category: 'Compiler' }>): string | undefined =>
  Option.match(Option.fromNullishOr(message.sourceFile), {
    onNone: () => undefined,
    onSome: (file) =>
      Option.match(Option.fromNullishOr(message.line), {
        onNone: () => file,
        onSome: (line) => `${file}:${line}:${Option.getOrElse(Option.fromNullishOr(message.column), () => 1)}`,
      }),
  })

const compilerLocationOf = (message: Extract<AnalysisMessage, { readonly category: 'Compiler' }>): string =>
  compilerFilePathOf(message) === undefined ? '' : `${compilerFilePathOf(message)} - `

const orOne = (value: number | undefined): number => value ?? 1

const extractorLocationOf = (message: Extract<AnalysisMessage, { readonly category: 'Extractor' }>): string =>
  message.sourceFile === undefined ? '' : `${message.sourceFile}:${orOne(message.line)}:${orOne(message.column)} - `

const lineColumnOf = (message: AnalysisMessage): string =>
  Match.value(message).pipe(
    Match.when({ category: 'TSDoc' }, tsdocLocationOf),
    Match.when({ category: 'Extractor' }, extractorLocationOf),
    Match.when({ category: 'Compiler' }, compilerLocationOf),
    Match.orElse(() => ''),
  )

const levelLabelOf = (level: string): string => (level === 'error' ? 'Error' : 'Warning')

const consoleLineOf = (routing: MessageRouting) => (message: AnalysisMessage): string =>
  `${levelLabelOf(routing.ruleFor(message).logLevel)}: ${lineColumnOf(message)}(${message.messageId}) ${messageTextOf(message)}`

export const consoleLines = (routing: MessageRouting) => (messages: ReadonlyArray<AnalysisMessage>): ReadonlyArray<string> =>
  consoleMessages(routing)(messages).map(consoleLineOf(routing))

const reportWarningOf = (message: AnalysisMessage): { readonly item: string; readonly text: string; readonly unassociated?: boolean; readonly location?: string } => {
  const base = { item: message.item, text: `(${message.messageId}) ${messageTextOf(message)}` }
  return Match.value(message).pipe(
    Match.when({ category: 'Compiler' }, (compiler) =>
      Option.match(Option.fromNullishOr(compilerFilePathOf(compiler)), {
        onNone: () => ({ ...base, unassociated: true }),
        onSome: (location) => ({ ...base, unassociated: true, location }),
      })),
    Match.orElse(() => base),
  )
}

export const reportWarnings = (routing: MessageRouting) => (
  messages: ReadonlyArray<AnalysisMessage>,
): ReadonlyArray<{ readonly item: string; readonly text: string; readonly unassociated?: boolean; readonly location?: string }> =>
  routing.reportEnabled ? orderedMessages(messages.filter(visibleRule(routing)).filter(reportRouted(routing))).map(reportWarningOf) : []

const quoted = (value: string): string => `"${value}"`

const extractorMessageText = (message: ExtractorMessage): string => {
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
      return `The doc comment for the property ${quoted(message.symbol)} must appear on the getter, not the setter.`
    case 'ae-missing-getter':
      return `The property ${quoted(message.symbol)} has a setter but no getter.`
    case 'ae-unresolved-import-path':
      return `The inline import path ${quoted(message.symbol)} could not be resolved, so it would be emitted unchanged into the .d.ts rollup, where it does not resolve to anything. Import the symbol at the top of the file instead of using an inline import() type.`
    case 'ae-wrong-input-file-type':
      return 'Incorrect file type; API Extractor expects to analyze compiler outputs with the .d.ts file extension. Troubleshooting tips: https://api-extractor.com/link/dts-error'
    case 'ae-preapproved-bad-release-tag':
      return `The @preapproved tag cannot be applied to ${quoted(message.symbol)} without an @internal release tag`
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

const extractorTextOf = (message: ExtractorMessage): string =>
  Option.getOrElse(Option.fromNullishOr(message.text), () => extractorMessageText(message))

export const messageTextOf = (message: AnalysisMessage): string =>
  Match.value(message).pipe(
    Match.when({ category: 'Extractor' }, extractorTextOf),
    Match.orElse((other) => other.text),
  )
