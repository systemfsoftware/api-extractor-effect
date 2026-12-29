import {
  type DifferenceSide,
  formatOutputDifference,
  formatRemoveKnownDifference,
  type OutputDifference,
} from './differences.js'
import type { OutputName } from './prepared.js'

export const KNOWN_CAUSES = {
  'name-clash-not-renamed': {
    sentence:
      'When an imported name clashes with a global name, our tool keeps the imported name instead of renaming it with a numeric suffix as Microsoft does.',
    example: '"Node as Node_2" in Microsoft output versus "Node" in ours.',
  },
  'inline-import-not-listed': {
    sentence:
      'Our tool leaves out the import line for a type written as an inline import, while Microsoft lists it.',
    example:
      'import("effect/Cause").YieldableError adds "import { YieldableError } from \'effect/Cause\';" in Microsoft output.',
  },
  'default-export-order': {
    sentence: 'Our tool sorts the default export before the named exports, while Microsoft sorts by local name.',
    example: 'default first in ours and in local-name position in Microsoft output.',
  },
  'reference-unknown': {
    sentence: 'Our doc model writes !unknown for a reference where Microsoft names the package and kind.',
    example: '"canonicalReference": "!unknown" instead of a reference with the package and kind.',
  },
  'forgotten-export': {
    sentence: 'Our tool misses some forgotten-export warnings and adds others that Microsoft does not report.',
    example: 'ae-forgotten-export for Foo_base appears on only one side.',
  },
  'effect-exemption': {
    sentence:
      'Our tool reports Effect class factories (*_base) or TypeId constants as forgotten, which the R6 exemption allows.',
    example: 'StackDeployFailed_base or TypeId reported as forgotten.',
  },
  'release-tag-message': {
    sentence:
      'Our tool reports different release-tag messages: none of 1808 in stryker-ignorer-interface and 1 to 8 too many in seven other packages.',
    example: 'stryker-ignorer-interface reports 0 ae-missing-release-tag messages where Microsoft reports 1808.',
  },
} as const

export type KnownCause = keyof typeof KNOWN_CAUSES

type KnownDifference = {
  readonly package: string
  readonly output: OutputName
  readonly piece: string
  readonly cause: KnownCause
}

const KNOWN_DIFFERENCES: ReadonlyArray<KnownDifference> = []

const keyOf = (difference: { readonly package: string; readonly output: OutputName; readonly piece: string }): string =>
  `${difference.package}\u0000${difference.output}\u0000${difference.piece}`

export const comparisonMismatchesOf = (request: {
  readonly packageName: string
  readonly output: OutputName
  readonly differences: ReadonlyArray<DifferenceSide>
}): ReadonlyArray<string> => {
  const known = KNOWN_DIFFERENCES.filter(
    (entry) => entry.package === request.packageName && entry.output === request.output,
  )
  const knownKeys = new Set(known.map(keyOf))
  const actual: ReadonlyArray<OutputDifference> = request.differences.map((difference) => ({
    package: request.packageName,
    output: request.output,
    piece: difference.piece,
    ours: difference.ours,
    microsoft: difference.microsoft,
  }))
  const actualKeys = new Set(actual.map(keyOf))
  const unexpected = actual.filter((difference) => !knownKeys.has(keyOf(difference))).map(formatOutputDifference)
  const remove = known.filter((entry) => !actualKeys.has(keyOf(entry))).map(formatRemoveKnownDifference)
  return [...unexpected, ...remove]
}
