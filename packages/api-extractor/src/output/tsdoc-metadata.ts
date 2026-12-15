import { Result, Schema } from 'effect'

import { jsonFileText } from './json-file.schema.js'
import { ENGINE } from '../version.js'

type Json = Schema.Json

const TSDOC_VERSION = '0.12'
const TOOL_PACKAGE = '@systemfsoftware/api-extractor'

const toolVersionOfEngine = (): string => ENGINE.replace(`${TOOL_PACKAGE}@`, '')

const toolPackageJson = (): Json => ({ packageName: TOOL_PACKAGE, packageVersion: toolVersionOfEngine() })

export const tsdocMetadataJson = (): Json => ({
  tsdocVersion: TSDOC_VERSION,
  toolPackages: [toolPackageJson()],
})

export const formatTsdocMetadata = (): Result.Result<string, Schema.SchemaError> => jsonFileText(tsdocMetadataJson())
