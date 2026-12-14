/// <reference types="vitest/importMeta" />
import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { Effect, Match, Result, Schema } from 'effect'
import { canonicalJson } from './canonical-json.schema.js'
import { judgeSurfaces } from './judge-surfaces.workflow.js'
import { API_MODEL_SCHEMA_VERSION, type ApiItem, type ApiModel } from './model/api-model.schema.js'
import type { RuleCorpus } from './rules/corpus.schema.js'
import { defaultCorpus } from './rules/default-corpus.js'
import { RuleCorpusRejected, SurfaceRejected, Verdict } from './verdict.schema.js'
import { ENGINE } from './version.js'

/** Two encoded surfaces of one package, and the corpus to judge them by (the shipped one when absent). */
export type VerdictInput = {
  readonly before: ApiModel
  readonly after: ApiModel
  readonly corpus?: RuleCorpus
}

/**
 * Judges two surfaces and answers the verdict document as canonical JSON bytes,
 * stamped with this engine. Both surfaces and the corpus are decoded before the
 * decision sees them.
 */
const commandOf = (input: VerdictInput) => ({
  _tag: 'CompareSurfaces' as const,
  engine: ENGINE,
  before: input.before,
  after: input.after,
  corpus: input.corpus ?? defaultCorpus,
})

export const verdictCell: Sandwich.WrittenCell<VerdictInput, never, never, typeof Verdict, string, RuleCorpusRejected | SurfaceRejected, never> = Sandwich.named(
  'api_extractor.verdict',
)(
  // The encoded command, not `new CompareSurfaces(...)`: the constructor validates and would throw
  // on an undecodable surface, where the cell must answer `SurfaceRejected`.
  (input: VerdictInput) => Effect.succeed(commandOf(input)),
)
  .decide(judgeSurfaces)
  .write({
    Verdict: (verdict) => Effect.succeed(canonicalJson(verdict)),
    AmbiguousRuleCorpus: ({ corpusVersion, ambiguities }) => Effect.fail(new RuleCorpusRejected({ corpusVersion, ambiguities })),
    CommandRejected: ({ issue }) => Effect.fail(new SurfaceRejected({ issue })),
  })

if (import.meta.vitest !== undefined) {
  const { it } = await import('@systemfsoftware/vitest')
  const emptyModel: ApiModel = {
    schemaVersion: API_MODEL_SCHEMA_VERSION,
    producer: { engine: 'fixture@0.0.0', declarations: 'hand-written' },
    package: { name: 'fixture', version: '1.0.0', exports: [], imports: [] },
    anchorBase: 'package',
    entryPoints: [{ path: '.', target: { key: '.', condition: null, path: 'index.d.ts' }, items: [], locals: [] }],
    messages: [],
    coverage: { complete: true, reasons: [] },
  }
  const modelWith = (items: ReadonlyArray<ApiItem>): ApiModel => ({
    ...emptyModel,
    entryPoints: [{ path: '.', target: { key: '.', condition: null, path: 'index.d.ts' }, items, locals: [] }],
  })
  const ref = (name: string) => ({ kind: 'reference', name, args: [] }) as const
  const widenedAfter: ApiModel = modelWith([
    {
      kind: 'function',
      name: 'target',
      signatures: [
        {
          typeParameters: [],
          parameters: [],
          returns: {
            kind: 'reference',
            name: 'Effect',
            args: [
              ref('User'),
              { kind: 'union', members: [ref('NotFound'), ref('Timeout')] },
              { kind: 'keyword', name: 'never' },
            ],
          },
        },
      ],
      anchor: null,
      stability: null,
    },
  ])
  const entryOf = (path: string): ApiModel['entryPoints'][number] => ({
    path,
    target: { key: path, condition: null, path: './src/mod.ts' },
    items: [],
    locals: [],
  })
  const enumOf = (...names: ReadonlyArray<string>): ApiItem => ({
    kind: 'enum',
    name: 'Mode',
    const: false,
    members: names.map((name) => ({ name })),
    anchor: null,
    stability: null,
  })
  const repeatedSurfaceOf = (kind: 'entry' | 'enum', name: string): ApiModel =>
    kind === 'entry' ? { ...emptyModel, entryPoints: [entryOf(name), entryOf(name)] } : modelWith([enumOf(name, name)])
  const distinctSurfaceOf = (kind: 'entry' | 'enum', name: string): ApiModel =>
    kind === 'entry' ? emptyModel : modelWith([enumOf(name, `${name}-other`)])
  const decodeVerdict = (document: string) => Schema.decodeResult(Schema.fromJsonString(Verdict))(document)

  it.effect.prop(
    '∀e_Surface_≡RepeatedKeyRefusedDistinctJudged',
    {
      of: [Schema.Tuple([Schema.Literals(['entry', 'enum']), Schema.String])],
      subject: verdictCell.run,
      cover: {
        entry: [(draw) => draw[0] === 'entry', 0.05],
        enum: [(draw) => draw[0] === 'enum', 0.05],
      },
    },
    (run, [[kind, name]]) =>
      Effect.gen(function* () {
        const repeatedInput = { before: repeatedSurfaceOf(kind, name), after: widenedAfter }
        const repeated = yield* Effect.flip(run(commandOf(repeatedInput)))
        const document = yield* run({ before: distinctSurfaceOf(kind, name), after: widenedAfter })
        const decodedOk = Result.isSuccess(decodeVerdict(document))
        const refused = Match.value(repeated).pipe(Match.when({ _tag: 'SurfaceRejected' }, () => true), Match.orElse(() => false))
        return canonicalJson({ refused, decodedOk }) === canonicalJson({ refused: true, decodedOk: true })
      }),
  )
}
