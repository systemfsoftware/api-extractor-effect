import { Effect, Schema } from 'effect'
import { ApiModelFromJsonText, sortModel, type ApiModel } from './api-model.schema.js'

/**
 * The model as canonical JSON bytes: `sortModel` orders items and entry points,
 * the text codec orders object keys. Equal surfaces give equal bytes in any
 * environment.
 */
export const serialiseApiModel: (model: ApiModel) => Effect.Effect<string, Schema.SchemaError> = (model) =>
  Schema.encodeEffect(ApiModelFromJsonText)(sortModel(model))
