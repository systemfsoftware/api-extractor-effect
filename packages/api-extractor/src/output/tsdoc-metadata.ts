import type { Result, Schema } from 'effect'
import { canonicalJson, type Json } from '../canonical-json.schema.js'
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
