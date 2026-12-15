/// <reference types="vitest/importMeta" />
import { Result, Schema } from 'effect'
import { canonicalJson } from '../canonical-json.schema.js'
import { ApiModel, encodeApiModel, sortModel } from './api-model.schema.js'

/** The model as canonical JSON bytes: equal surfaces give equal bytes in any environment. */
export const serialiseApiModel = (model: ApiModel): string => canonicalJson(encodeApiModel(sortModel(model)))

if (import.meta.vitest !== undefined) {
  const { it } = await import('@systemfsoftware/vitest')
  it.prop(
    '∀e_ApiModel_≡RoundTripBytes',
    { of: [ApiModel], subject: serialiseApiModel },
    (serialise, [model]) => {
      const bytes = serialise(model)
      const pinned = bytes === canonicalJson(encodeApiModel(sortModel(model)))
      const decoded = Schema.decodeResult(Schema.fromJsonString(ApiModel))(bytes)
      const roundTripped = decoded.pipe(Result.map((value) => serialise(value) === bytes), Result.getOrElse(() => false))
      return pinned && roundTripped
    },
  )
  it.prop(
    '∀e_ApiModel_≡OrderInvariantBytes',
    { of: [ApiModel], subject: serialiseApiModel },
    (serialise, [model]) => {
      const reversed = {
        ...model,
        entryPoints: [...model.entryPoints].reverse().map((entry) => ({ ...entry, items: [...entry.items].reverse() })),
      }
      return serialise(model) === canonicalJson(encodeApiModel(sortModel(model))) && serialise(model) === serialise(reversed)
    },
  )
}
