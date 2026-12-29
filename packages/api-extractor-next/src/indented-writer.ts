export type Writer = {
  readonly increaseIndent: (indentPrefix?: string) => void
  readonly decreaseIndent: () => void
  readonly write: (message: string) => void
  readonly writeLine: (message?: string) => void
  readonly ensureNewLine: () => void
  readonly ensureSkippedLine: () => void
  readonly peekLastCharacter: () => string
  readonly toString: () => string
  readonly setTrimLeadingSpaces: (value: boolean) => void
}

type WriterState = {
  readonly defaultIndentPrefix: string
  trimLeadingSpaces: boolean
  indentBlankLines: boolean
  readonly chunks: Array<string>
  latestChunk: string
  atStartOfLine: boolean
  readonly indentStack: Array<string>
  indentText: string
  previousLineIsBlank: boolean
  currentLineIsBlank: boolean
}

const DEFAULT_INDENT_PREFIX = '    '

const createState = (): WriterState => ({
  defaultIndentPrefix: DEFAULT_INDENT_PREFIX,
  trimLeadingSpaces: false,
  indentBlankLines: false,
  chunks: [],
  latestChunk: '',
  atStartOfLine: true,
  indentStack: [],
  indentText: '',
  previousLineIsBlank: true,
  currentLineIsBlank: true,
})

const appendChunk = (state: WriterState, value: string): void => {
  state.latestChunk = value
  state.chunks.push(value)
}

const updateIndentText = (state: WriterState): void => {
  state.indentText = state.indentStack.join('')
}

const increaseIndent = (state: WriterState, indentPrefix: string): void => {
  state.indentStack.push(indentPrefix)
  updateIndentText(state)
}

const decreaseIndent = (state: WriterState): void => {
  state.indentStack.pop()
  updateIndentText(state)
}

const isNewlineFree = (message: string): boolean => !/[\r\n]/.test(message)

const writeNonEmpty = (state: WriterState, message: string): void =>
  isNewlineFree(message) ? writeLinePart(state, message) : writeMultiline(state, message)

const writeText = (state: WriterState, message: string): void => {
  if (message.length === 0) return
  writeNonEmpty(state, message)
}

const writeMultiline = (state: WriterState, message: string): void => {
  message.split('\n').forEach((linePart, index) => writeLineAt(state, linePart, index))
}

const writeLineAt = (state: WriterState, linePart: string, index: number): void => {
  writeNewLineIfAfterFirst(state, index)
  writePartIfPresent(state, linePart)
}

const writeNewLineIfAfterFirst = (state: WriterState, index: number): void => {
  if (index > 0) writeNewLine(state)
}

const writePartIfPresent = (state: WriterState, linePart: string): void => {
  if (linePart !== '') writeLinePart(state, linePart.replace(/[\r]/g, ''))
}

const writeLine = (state: WriterState, message: string): void => {
  if (message.length > 0) writeText(state, message)
  writeNewLine(state)
}

const peekLastCharacter = (state: WriterState): string => state.latestChunk.slice(-1)

const lastCharacterExists = (last: string): boolean => [last !== '\n', last !== ''].every(Boolean)

const ensureNewLine = (state: WriterState): void => {
  const last = peekLastCharacter(state)
  if (lastCharacterExists(last)) writeNewLine(state)
}

const ensureSkippedLine = (state: WriterState): void => {
  ensureNewLine(state)
  if (!state.previousLineIsBlank) writeNewLine(state)
}

const isAtIndentedStart = (state: WriterState): boolean =>
  [state.atStartOfLine, state.indentText.length > 0].every(Boolean)

const trimIfNeeded = (state: WriterState, message: string): string =>
  [state.trimLeadingSpaces, state.atStartOfLine].every(Boolean) ? message.replace(/^ +/, '') : message

const writeIndentIfAtStart = (state: WriterState): void => {
  if (isAtIndentedStart(state)) appendChunk(state, state.indentText)
}

const markNonBlankLine = (state: WriterState, trimmed: string): void => {
  if ([state.currentLineIsBlank, /\S/.test(trimmed)].every(Boolean)) state.currentLineIsBlank = false
}

const writeLinePart = (state: WriterState, message: string): void => {
  const trimmed = trimIfNeeded(state, message)
  if (trimmed.length === 0) return
  writeIndentIfAtStart(state)
  appendChunk(state, trimmed)
  markNonBlankLine(state, trimmed)
  state.atStartOfLine = false
}

const needsBlankLineIndent = (state: WriterState): boolean =>
  [state.indentBlankLines, state.atStartOfLine, state.indentText.length > 0].every(Boolean)

const writeNewLine = (state: WriterState): void => {
  if (needsBlankLineIndent(state)) appendChunk(state, state.indentText)
  state.previousLineIsBlank = state.currentLineIsBlank
  appendChunk(state, '\n')
  state.currentLineIsBlank = true
  state.atStartOfLine = true
}

export const makeWriter = (): Writer => {
  const state = createState()
  return {
    increaseIndent: (indentPrefix = state.defaultIndentPrefix) => increaseIndent(state, indentPrefix),
    decreaseIndent: () => decreaseIndent(state),
    write: (message) => writeText(state, message),
    writeLine: (message = '') => writeLine(state, message),
    ensureNewLine: () => ensureNewLine(state),
    ensureSkippedLine: () => ensureSkippedLine(state),
    peekLastCharacter: () => peekLastCharacter(state),
    toString: () => state.chunks.join(''),
    setTrimLeadingSpaces: (value) => {
      state.trimLeadingSpaces = value
    },
  }
}
