import { Array as Arr, Effect, Layer } from 'effect'
import { DeclarationParser, type DeclarationParserId } from './declaration-parser.service.js'
import { layer as declarationTypeProbeLayer, type DeclarationTypeProbeId } from './declaration-type-probe.js'
import { refuse } from './declaration-graph.js'

const parserLayer: Layer.Layer<DeclarationParserId> = Layer.effect(
  DeclarationParser,
  Effect.gen(function* () {
    const oxc = yield* Effect.promise(() => import('oxc-parser'))
    return {
      parse: (file, text) =>
        Effect.suspend(() => {
          const result = oxc.parseSync(file, text, { lang: 'dts', sourceType: 'module' })
          return Arr.match(result.errors, {
            onEmpty: () => Effect.succeed({ program: result.program, comments: result.comments }),
            onNonEmpty: (errors) => refuse(file, `unparseable declaration text (${errors[0].message})`),
          })
        }),
      visit: (program, handlers) => {
        new oxc.Visitor(handlers).visit(program)
      },
    }
  }),
)

export const layer: Layer.Layer<DeclarationParserId | DeclarationTypeProbeId> = Layer.merge(parserLayer, declarationTypeProbeLayer)
