/**
 * The semver verdict between two API models: the diff, the declarative rule
 * corpus, the pure decision that judges them, and the cell that runs it.
 */
export { type Change, ChangeKind, type Changes, diffModels as diff } from './diff/change.schema.js'
export { Direction } from './diff/direction.schema.js'
export { ChannelType, Position, Variance } from './diff/position.schema.js'
export { judgeSurfaces as judge } from './judge-surfaces.workflow.js'
export { Bump, classify, maxBump, type Rule, RuleCorpus, RuleCorpusFromJsonText, type RuleMatch, UNCLASSIFIED } from './rules/corpus.schema.js'
export { defaultCorpus } from './rules/default-corpus.js'
export { bumpOf, Finding, Findings } from './rules/finding.schema.js'
export { type VerdictInput as Input, verdictCell as cell } from './verdict.cell.js'
export {
  AmbiguousRuleCorpus,
  CompareSurfaces,
  RuleCorpusRejected,
  SurfaceRejected,
  Verdict,
  VerdictFromJsonText,
  VERDICT_SCHEMA_VERSION as SCHEMA_VERSION,
  VerdictTypeId,
} from './verdict.schema.js'
export { ENGINE } from './version.js'
