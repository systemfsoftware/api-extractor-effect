import { recursionLaws, ruleOfSchemas } from '@systemfsoftware/effect-schema-law'
import { Json as schema_0 } from './canonical-json.schema'
import { JsonFromJsonText as schema_1 } from './canonical-json.schema'
import { ChangeKind as schema_2 } from './diff/change.schema'
import { Direction as schema_3 } from './diff/direction.schema'
import { Position as schema_4 } from './diff/position.schema'
import { Variance as schema_5 } from './diff/position.schema'
import { ChannelType as schema_6 } from './diff/position.schema'
import { AnalysisMessageId as schema_7 } from './front-end/analysis-message.schema'
import { AnalysisMessage as schema_8 } from './front-end/analysis-message.schema'
import { Declarations as schema_9 } from './front-end/declarations.schema'
import { Reported as schema_10 } from './front-end/declarations.schema'
import { Note as schema_11 } from './front-end/declarations.schema'
import { Diagnostic as schema_12 } from './front-end/declarations.schema'
import { ExportPath as schema_13 } from './front-end/export-target.schema'
import { ExportExcluded as schema_14 } from './front-end/export-target.schema'
import { ExportConditions as schema_15 } from './front-end/export-target.schema'
import { ExportFallbacks as schema_16 } from './front-end/export-target.schema'
import { ExportTarget as schema_17 } from './front-end/export-target.schema'
import { ExportTargetFromPackageExports as schema_18 } from './front-end/package-source.schema'
import { PackageManifest as schema_19 } from './front-end/package-source.schema'
import { PackageManifestFromJsonText as schema_20 } from './front-end/package-source.schema'
import { FastPath as schema_21 } from './front-end/route.schema'
import { Fallback as schema_22 } from './front-end/route.schema'
import { Route as schema_23 } from './front-end/route.schema'
import { MessageLogLevel as schema_24 } from './input/api-extractor-file.schema'
import { MessageReportingRule as schema_25 } from './input/api-extractor-file.schema'
import { MessageReportingTable as schema_26 } from './input/api-extractor-file.schema'
import { ReportVariantKind as schema_27 } from './input/api-extractor-file.schema'
import { NewlineKind as schema_28 } from './input/api-extractor-file.schema'
import { EnumMemberOrder as schema_29 } from './input/api-extractor-file.schema'
import { ReleaseTagName as schema_30 } from './input/api-extractor-file.schema'
import { ApiExtractorFile as schema_31 } from './input/api-extractor-file.schema'
import { ModelVersion as schema_32 } from './model/api-model.schema'
import { TypeAliasItem as schema_33 } from './model/api-model.schema'
import { ApiItem as schema_34 } from './model/api-model.schema'
import { ApiModel as schema_35 } from './model/api-model.schema'
import { ApiModelFromJsonText as schema_36 } from './model/api-model.schema'
import { ReleaseTag as schema_37 } from './model/doc-comment.schema'
import { DocParam as schema_38 } from './model/doc-comment.schema'
import { DocComment as schema_39 } from './model/doc-comment.schema'
import { KeywordName as schema_40 } from './model/type-expr.schema'
import { TypeParameter as schema_41 } from './model/type-expr.schema'
import { Parameter as schema_42 } from './model/type-expr.schema'
import { Signature as schema_43 } from './model/type-expr.schema'
import { Member as schema_44 } from './model/type-expr.schema'
import { TypeExpr as schema_45 } from './model/type-expr.schema'
import { ReportOutcomeCommand as schema_46 } from './pipeline/report-outcome.schema'
import { Unchanged as schema_47 } from './pipeline/report-outcome.schema'
import { Changed as schema_48 } from './pipeline/report-outcome.schema'
import { New as schema_49 } from './pipeline/report-outcome.schema'
import { ReportOutcome as schema_50 } from './pipeline/report-outcome.schema'
import { ReportRejected as schema_51 } from './pipeline/report-outcome.schema'
import { Bump as schema_52 } from './rules/corpus.schema'
import { RuleCorpus as schema_53 } from './rules/corpus.schema'
import { RuleCorpusFromJsonText as schema_54 } from './rules/corpus.schema'
import { Finding as schema_55 } from './rules/finding.schema'
import { Findings as schema_56 } from './rules/finding.schema'
import { VerdictVersion as schema_57 } from './verdict.schema'
import { Verdict as schema_58 } from './verdict.schema'
import { VerdictFromJsonText as schema_59 } from './verdict.schema'
import { CompareSurfaces as schema_60 } from './verdict.schema'

ruleOfSchemas('Json', schema_0)
recursionLaws('Json', schema_0)
ruleOfSchemas('JsonFromJsonText', schema_1)
recursionLaws('JsonFromJsonText', schema_1)
ruleOfSchemas('ChangeKind', schema_2)
recursionLaws('ChangeKind', schema_2)
ruleOfSchemas('Direction', schema_3)
recursionLaws('Direction', schema_3)
ruleOfSchemas('Position', schema_4)
recursionLaws('Position', schema_4)
ruleOfSchemas('Variance', schema_5)
recursionLaws('Variance', schema_5)
ruleOfSchemas('ChannelType', schema_6)
recursionLaws('ChannelType', schema_6)
ruleOfSchemas('AnalysisMessageId', schema_7)
recursionLaws('AnalysisMessageId', schema_7)
ruleOfSchemas('AnalysisMessage', schema_8)
recursionLaws('AnalysisMessage', schema_8)
ruleOfSchemas('Declarations', schema_9)
recursionLaws('Declarations', schema_9)
ruleOfSchemas('Reported', schema_10)
recursionLaws('Reported', schema_10)
ruleOfSchemas('Note', schema_11)
recursionLaws('Note', schema_11)
ruleOfSchemas('Diagnostic', schema_12)
recursionLaws('Diagnostic', schema_12)
ruleOfSchemas('ExportPath', schema_13)
recursionLaws('ExportPath', schema_13)
ruleOfSchemas('ExportExcluded', schema_14)
recursionLaws('ExportExcluded', schema_14)
ruleOfSchemas('ExportConditions', schema_15)
recursionLaws('ExportConditions', schema_15)
ruleOfSchemas('ExportFallbacks', schema_16)
recursionLaws('ExportFallbacks', schema_16)
ruleOfSchemas('ExportTarget', schema_17)
recursionLaws('ExportTarget', schema_17)
ruleOfSchemas('ExportTargetFromPackageExports', schema_18)
recursionLaws('ExportTargetFromPackageExports', schema_18)
ruleOfSchemas('PackageManifest', schema_19)
recursionLaws('PackageManifest', schema_19)
ruleOfSchemas('PackageManifestFromJsonText', schema_20)
recursionLaws('PackageManifestFromJsonText', schema_20)
ruleOfSchemas('FastPath', schema_21)
recursionLaws('FastPath', schema_21)
ruleOfSchemas('Fallback', schema_22)
recursionLaws('Fallback', schema_22)
ruleOfSchemas('Route', schema_23)
recursionLaws('Route', schema_23)
ruleOfSchemas('MessageLogLevel', schema_24)
recursionLaws('MessageLogLevel', schema_24)
ruleOfSchemas('MessageReportingRule', schema_25)
recursionLaws('MessageReportingRule', schema_25)
ruleOfSchemas('MessageReportingTable', schema_26)
recursionLaws('MessageReportingTable', schema_26)
ruleOfSchemas('ReportVariantKind', schema_27)
recursionLaws('ReportVariantKind', schema_27)
ruleOfSchemas('NewlineKind', schema_28)
recursionLaws('NewlineKind', schema_28)
ruleOfSchemas('EnumMemberOrder', schema_29)
recursionLaws('EnumMemberOrder', schema_29)
ruleOfSchemas('ReleaseTagName', schema_30)
recursionLaws('ReleaseTagName', schema_30)
ruleOfSchemas('ApiExtractorFile', schema_31)
recursionLaws('ApiExtractorFile', schema_31)
ruleOfSchemas('ModelVersion', schema_32)
recursionLaws('ModelVersion', schema_32)
ruleOfSchemas('TypeAliasItem', schema_33)
recursionLaws('TypeAliasItem', schema_33)
ruleOfSchemas('ApiItem', schema_34)
recursionLaws('ApiItem', schema_34)
ruleOfSchemas('ApiModel', schema_35)
recursionLaws('ApiModel', schema_35)
ruleOfSchemas('ApiModelFromJsonText', schema_36)
recursionLaws('ApiModelFromJsonText', schema_36)
ruleOfSchemas('ReleaseTag', schema_37)
recursionLaws('ReleaseTag', schema_37)
ruleOfSchemas('DocParam', schema_38)
recursionLaws('DocParam', schema_38)
ruleOfSchemas('DocComment', schema_39)
recursionLaws('DocComment', schema_39)
ruleOfSchemas('KeywordName', schema_40)
recursionLaws('KeywordName', schema_40)
ruleOfSchemas('TypeParameter', schema_41)
recursionLaws('TypeParameter', schema_41)
ruleOfSchemas('Parameter', schema_42)
recursionLaws('Parameter', schema_42)
ruleOfSchemas('Signature', schema_43)
recursionLaws('Signature', schema_43)
ruleOfSchemas('Member', schema_44)
recursionLaws('Member', schema_44)
ruleOfSchemas('TypeExpr', schema_45)
recursionLaws('TypeExpr', schema_45)
ruleOfSchemas('ReportOutcomeCommand', schema_46)
recursionLaws('ReportOutcomeCommand', schema_46)
ruleOfSchemas('Unchanged', schema_47)
recursionLaws('Unchanged', schema_47)
ruleOfSchemas('Changed', schema_48)
recursionLaws('Changed', schema_48)
ruleOfSchemas('New', schema_49)
recursionLaws('New', schema_49)
ruleOfSchemas('ReportOutcome', schema_50)
recursionLaws('ReportOutcome', schema_50)
ruleOfSchemas('ReportRejected', schema_51)
recursionLaws('ReportRejected', schema_51)
ruleOfSchemas('Bump', schema_52)
recursionLaws('Bump', schema_52)
ruleOfSchemas('RuleCorpus', schema_53)
recursionLaws('RuleCorpus', schema_53)
ruleOfSchemas('RuleCorpusFromJsonText', schema_54)
recursionLaws('RuleCorpusFromJsonText', schema_54)
ruleOfSchemas('Finding', schema_55)
recursionLaws('Finding', schema_55)
ruleOfSchemas('Findings', schema_56)
recursionLaws('Findings', schema_56)
ruleOfSchemas('VerdictVersion', schema_57)
recursionLaws('VerdictVersion', schema_57)
ruleOfSchemas('Verdict', schema_58)
recursionLaws('Verdict', schema_58)
ruleOfSchemas('VerdictFromJsonText', schema_59)
recursionLaws('VerdictFromJsonText', schema_59)
ruleOfSchemas('CompareSurfaces', schema_60)
recursionLaws('CompareSurfaces', schema_60)