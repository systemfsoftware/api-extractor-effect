import { Context, type Effect } from 'effect'
import type { Comment, Program, VisitorObject } from 'oxc-parser'
import type { UnsupportedDeclaration } from './front-end-error.schema.js'

export type ParsedDeclarations = {
  readonly program: Program
  readonly comments: ReadonlyArray<Comment>
}

export type VisitorHandlers = VisitorObject

export type DeclarationParserShape = {
  readonly parse: (file: string, text: string) => Effect.Effect<ParsedDeclarations, UnsupportedDeclaration>
  readonly visit: (program: Program, handlers: VisitorHandlers) => void
}

export class DeclarationParser extends Context.Service<DeclarationParser, DeclarationParserShape>()('@systemfsoftware/api-extractor/DeclarationParser') {}

export type DeclarationParserId = DeclarationParser
