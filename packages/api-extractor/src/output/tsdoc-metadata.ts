import { Result, Schema } from 'effect'

type Json = Schema.Json

const canonicalJson = (value: Json): Result.Result<string, Schema.SchemaError> => Schema.encodeResult(Schema.fromJsonString(Schema.Json, { space: 2 }))(value)
import { ENGINE } from '../version.js'

const TSDOC_VERSION = '0.12'
const TOOL_PACKAGE = '@systemfsoftware/api-extractor'

const toolVersionOfEngine = (): string => ENGINE.replace(`${TOOL_PACKAGE}@`, '')

const toolPackageJson = (): Json => ({ packageName: TOOL_PACKAGE, packageVersion: toolVersionOfEngine() })

export const tsdocMetadataJson = (): Json => ({
  tsdocVersion: TSDOC_VERSION,
  toolPackages: [toolPackageJson()],
})

export const formatTsdocMetadata = (): Result.Result<string, Schema.SchemaError> => canonicalJson(tsdocMetadataJson())
