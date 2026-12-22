// Derived from microsoft/rushstack: apps/api-extractor/src/generators/DtsEmitHelpers.ts
// at commit fa0eae45d388bf7cbe139007edbbec420b1cab7f.
import { Match, Option, Schema } from 'effect'

const objectOf = (value: object): Option.Option<Schema.JsonObject> =>
  Option.fromNullishOr(Schema.is(Schema.JsonObject)(value) ? value : undefined)

const propertyOf = (value: object, key: string): Schema.Json | undefined =>
  Option.match(objectOf(value), {
    onNone: () => undefined,
    onSome: (record) => record[key],
  })

const typeOf = (value: object): string | undefined => {
  const type = propertyOf(value, 'type')
  return typeof type === 'string' ? type : undefined
}

const nestedPatternOf = (value: object, key: string): Option.Option<object> =>
  Option.flatMap(Option.fromNullishOr(propertyOf(value, key)), (nested) =>
    Schema.is(Schema.JsonObject)(nested) ? Option.some(nested) : Option.none(),
  )

const destructuringPatternOf = (param: object): Option.Option<object> =>
  Match.value(typeOf(param)).pipe(
    Match.when('TSParameterProperty', () => nestedPatternOf(param, 'parameter')),
    Match.whenOr('ObjectPattern', 'ArrayPattern', () => Option.some(param)),
    Match.orElse(() => Option.none()),
  )

const nameOf = (param: object): Option.Option<string> => {
  const name = propertyOf(param, 'name')
  return typeof name === 'string' ? Option.some(name.trim()) : Option.none()
}

const parameterNameOf = (param: object): Option.Option<string> =>
  Match.value(typeOf(param)).pipe(
    Match.when('Identifier', () => nameOf(param)),
    Match.when('RestElement', () => Option.flatMap(nestedPatternOf(param, 'argument'), parameterNameOf)),
    Match.when('AssignmentPattern', () => Option.flatMap(nestedPatternOf(param, 'left'), parameterNameOf)),
    Match.when('TSParameterProperty', () => Option.flatMap(nestedPatternOf(param, 'parameter'), parameterNameOf)),
    Match.orElse(() => Option.none()),
  )

const syntheticNameFor = (used: Set<string>, counter: { value: number }): string => {
  let synthetic = 'input'
  while (used.has(synthetic)) {
    synthetic = `input${counter.value}`
    counter.value += 1
  }
  return synthetic
}

export const normalizedPatternNames = (params: ReadonlyArray<object>): ReadonlyMap<object, string> => {
  const used = new Set<string>()
  params
    .filter((param) => Option.isNone(destructuringPatternOf(param)))
    .forEach((param) => Option.map(parameterNameOf(param), (name) => used.add(name)))
  const names = new Map<object, string>()
  const counter = { value: 2 }
  params.forEach((param) =>
    Option.match(destructuringPatternOf(param), {
      onNone: () => undefined,
      onSome: (pattern) => {
        const synthetic = syntheticNameFor(used, counter)
        used.add(synthetic)
        names.set(pattern, synthetic)
      },
    }),
  )
  return names
}
