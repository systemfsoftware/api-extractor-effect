import { Effect, FileSystem, Function as Fn, Match, Option, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { isAbsent } from '../front-end/package-file.js'
import { type JsonObject, isJsonObject } from './config-merge.js'
import { ConfigRejected } from './extraction-input-error.schema.js'

export type Platform = FileSystem.FileSystem | Path.Path

export const rejected: {
  (configFile: string, issue: string): ConfigRejected
  (issue: string): (configFile: string) => ConfigRejected
} = Fn.dual(2, (configFile: string, issue: string): ConfigRejected => new ConfigRejected({ configFile, issue }))

const stripComments = (text: string): string => {
  let out = ''
  let index = 0
  let inString = false
  while (index < text.length) {
    const character = text[index] ?? ''
    const next = text[index + 1] ?? ''
    if (inString) {
      out += character
      if (character === '\\') {
        out += next
        index += 2
        continue
      }
      if (character === '"') inString = false
      index += 1
      continue
    }
    if (character === '"') {
      inString = true
      out += character
      index += 1
      continue
    }
    if (character === '/' && next === '/') {
      index += 2
      while (index < text.length && text[index] !== '\n') index += 1
      continue
    }
    if (character === '/' && next === '*') {
      index += 2
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) {
        if (text[index] === '\n') out += '\n'
        index += 1
      }
      index += 2
      continue
    }
    out += character
    index += 1
  }
  return out
}

const stripTrailingCommas = (text: string): string => {
  let out = ''
  let index = 0
  let inString = false
  while (index < text.length) {
    const character = text[index] ?? ''
    if (inString) {
      out += character
      if (character === '\\') {
        out += text[index + 1] ?? ''
        index += 2
        continue
      }
      if (character === '"') inString = false
      index += 1
      continue
    }
    if (character === '"') {
      inString = true
      out += character
      index += 1
      continue
    }
    if (character === ',') {
      let probe = index + 1
      while (probe < text.length && /\s/.test(text[probe] ?? '')) probe += 1
      if (text[probe] === '}' || text[probe] === ']') {
        index += 1
        continue
      }
    }
    out += character
    index += 1
  }
  return out
}

const parseJson = (configFile: string, text: string): Effect.Effect<JsonObject, ConfigRejected> =>
  Effect.flatMap(
    Effect.try({
      try: () => JSON.parse(stripTrailingCommas(stripComments(text))),
      catch: () => rejected(configFile, 'the file is not JSON'),
    }),
    (value) => (isJsonObject(value) ? Effect.succeed(value) : Effect.fail(rejected(configFile, 'the file does not hold a JSON object'))),
  )

export const readJson = (configFile: string): Effect.Effect<JsonObject, ConfigRejected | PlatformError, Platform> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const text = yield* fileSystem.readFileString(configFile).pipe(Effect.catchIf(isAbsent, () => Effect.fail(rejected(configFile, 'the file does not exist'))))
    return yield* parseJson(configFile, text)
  })

const parentFolder = (path: Path.Path) => (folder: string): Option.Option<string> =>
  Option.filter(Option.some(path.dirname(folder)), (parent) => parent !== folder)

const nearestFrom = (path: Path.Path, name: string) => (current: string): Effect.Effect<string | undefined, PlatformError, Platform> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const found = yield* fileSystem.exists(path.join(current, name))
    if (found) return current
    return yield* Option.match(parentFolder(path)(current), {
      onNone: () => Effect.succeed<string | undefined>(undefined),
      onSome: (parent) => nearestFrom(path, name)(parent),
    })
  })

export const nearestWith: {
  (start: string, name: string): (path: Path.Path) => Effect.Effect<string | undefined, PlatformError, Platform>
  (path: Path.Path, start: string, name: string): Effect.Effect<string | undefined, PlatformError, Platform>
} = Fn.dual(3, (path: Path.Path, start: string, name: string): Effect.Effect<string | undefined, PlatformError, Platform> => nearestFrom(path, name)(path.resolve(start)))

const packageSpecifierParts = (specifier: string): { readonly name: string; readonly subpath: string } => {
  const parts = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  return { name: parts.slice(0, nameLength).join('/'), subpath: parts.slice(nameLength).join('/') }
}

const isRelativeSpecifier = (specifier: string): boolean => specifier.startsWith('./') || specifier.startsWith('../')

const inNodeModules = (path: Path.Path, from: string, specifier: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> => {
  const { name, subpath } = packageSpecifierParts(specifier)
  const search = (folder: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const candidate = path.join(folder, 'node_modules', name, subpath)
      const found = yield* fileSystem.exists(candidate)
      if (found) return candidate
      return yield* Effect.fromOption(parentFolder(path)(folder), () =>
        rejected(from, `the "extends" path "${specifier}" names no file in a node_modules folder at or above ${path.resolve(folder)}`),
      ).pipe(Effect.flatMap(search))
    })
  return search(path.dirname(from))
}

export const extendsPathOf: {
  (from: string, specifier: string): (path: Path.Path) => Effect.Effect<string, ConfigRejected | PlatformError, Platform>
  (path: Path.Path, from: string, specifier: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform>
} = Fn.dual(3, (path: Path.Path, from: string, specifier: string): Effect.Effect<string, ConfigRejected | PlatformError, Platform> =>
  Match.value(specifier).pipe(
    Match.when((value) => path.isAbsolute(value), (value) => Effect.succeed(value)),
    Match.when(isRelativeSpecifier, (value) => Effect.succeed(path.resolve(path.dirname(from), value))),
    Match.orElse((value) => inNodeModules(path, from, value)),
  ))
