import { Order, Schema } from 'effect'
import type { DifferenceSide } from './differences.js'

type JsonDifference = {
  readonly path: string
  readonly ours: Schema.Json | undefined
  readonly microsoft: Schema.Json | undefined
}

const valueTextOf = (value: Schema.Json | undefined): string => {
  if (value === undefined) return '<missing>'
  if (value === null) return 'null'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return `${value}`
  if (Schema.is(Schema.JsonObject)(value)) {
    const keys = Object.keys(value).sort((left, right) => Order.String(left, right))
    return `{ ${keys.map((key) => `${key}: ${valueTextOf(value[key])}`).join(', ')} }`
  }
  return `[${value.map(valueTextOf).join(', ')}]`
}

const firstJsonDifference = (
  ours: Schema.Json | undefined,
  microsoft: Schema.Json | undefined,
  path: string,
): JsonDifference | undefined => {
  if (ours === undefined && microsoft === undefined) return undefined
  if (ours === undefined || microsoft === undefined) return { path, ours, microsoft }
  if (Array.isArray(ours) && Array.isArray(microsoft)) {
    const length = Math.max(ours.length, microsoft.length)
    for (let index = 0; index < length; index += 1) {
      const difference = firstJsonDifference(ours[index], microsoft[index], `${path}[${index}]`)
      if (difference !== undefined) return difference
    }
    return undefined
  }
  if (Schema.is(Schema.JsonObject)(ours) && Schema.is(Schema.JsonObject)(microsoft)) {
    const keys = [...new Set([...Object.keys(ours), ...Object.keys(microsoft)])].sort((left, right) =>
      Order.String(left, right),
    )
    for (const key of keys) {
      const oursValue = Object.hasOwn(ours, key) ? ours[key] : undefined
      const microsoftValue = Object.hasOwn(microsoft, key) ? microsoft[key] : undefined
      const difference = firstJsonDifference(oursValue, microsoftValue, `${path}.${key}`)
      if (difference !== undefined) return difference
    }
    return undefined
  }
  return ours === microsoft ? undefined : { path, ours, microsoft }
}

const withoutMembers = (item: Schema.JsonObject): Schema.JsonObject => {
  const own: Record<string, Schema.Json> = {}
  for (const key of Object.keys(item)) {
    if (key === 'members') continue
    const value = item[key]
    if (value !== undefined) own[key] = value
  }
  return own
}

const memberPiecesOf = (root: Schema.JsonObject): ReadonlyMap<string, Schema.JsonObject> => {
  const pieces = new Map<string, Schema.JsonObject>()
  const addMember = (member: Schema.Json, path: string): void => {
    if (!Schema.is(Schema.JsonObject)(member)) return
    const canonicalReference = member['canonicalReference']
    const baseName =
      typeof canonicalReference === 'string' && canonicalReference !== '' ? canonicalReference : path
    let name = baseName
    let suffix = 2
    while (pieces.has(name)) {
      name = `${baseName}#${suffix}`
      suffix += 1
    }
    pieces.set(name, withoutMembers(member))
    const children = member['members']
    if (Array.isArray(children)) {
      children.forEach((child, index) => addMember(child, `${path}.members[${index}]`))
    }
  }
  pieces.set('package', withoutMembers(root))
  const entryPoints = root['members']
  if (Array.isArray(entryPoints)) {
    entryPoints.forEach((entryPoint, index) => addMember(entryPoint, `$.members[${index}]`))
  }
  return pieces
}

const compareJsonPieces = (
  oursPieces: ReadonlyMap<string, Schema.JsonObject>,
  microsoftPieces: ReadonlyMap<string, Schema.JsonObject>,
): ReadonlyArray<DifferenceSide> => {
  const names = [...new Set([...oursPieces.keys(), ...microsoftPieces.keys()])].sort((left, right) =>
    Order.String(left, right),
  )
  return names.flatMap((piece) => {
    const ours = oursPieces.get(piece)
    const microsoft = microsoftPieces.get(piece)
    if (ours === undefined || microsoft === undefined) {
      return [
        {
          piece,
          ours: ours === undefined ? '<missing>' : valueTextOf(ours),
          microsoft: microsoft === undefined ? '<missing>' : valueTextOf(microsoft),
        },
      ]
    }
    const difference = firstJsonDifference(ours, microsoft, '$')
    if (difference === undefined) return []
    return [
      {
        piece,
        ours: `${difference.path}: ${valueTextOf(difference.ours)}`,
        microsoft: `${difference.path}: ${valueTextOf(difference.microsoft)}`,
      },
    ]
  })
}

export const docModelDifferencePartsOf = (values: {
  readonly ours: Schema.Json
  readonly microsoft: Schema.Json
}): ReadonlyArray<DifferenceSide> => {
  if (!Schema.is(Schema.JsonObject)(values.ours) || !Schema.is(Schema.JsonObject)(values.microsoft)) {
    const difference = firstJsonDifference(values.ours, values.microsoft, '$')
    return difference === undefined
      ? []
      : [{ piece: 'package', ours: valueTextOf(values.ours), microsoft: valueTextOf(values.microsoft) }]
  }
  return compareJsonPieces(memberPiecesOf(values.ours), memberPiecesOf(values.microsoft))
}

export const metadataDifferencePartsOf = (values: {
  readonly ours: Schema.Json
  readonly microsoft: Schema.Json
}): ReadonlyArray<DifferenceSide> => {
  const difference = firstJsonDifference(values.ours, values.microsoft, '$')
  return difference === undefined
    ? []
    : [
        {
          piece: 'metadata',
          ours: `${difference.path}: ${valueTextOf(difference.ours)}`,
          microsoft: `${difference.path}: ${valueTextOf(difference.microsoft)}`,
        },
      ]
}
