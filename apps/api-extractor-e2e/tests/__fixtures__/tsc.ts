import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { Effect, Stream } from 'effect'
import type { PlatformError } from 'effect/PlatformError'

const decoder = new TextDecoder()

const textOf = (stream: Stream.Stream<Uint8Array, PlatformError>): Effect.Effect<string, PlatformError> =>
  Stream.runFold(stream, () => '', (acc, bytes) => acc + decoder.decode(bytes))

export const tscDiagnostics = (projectFile: string): Effect.Effect<string, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* ChildProcess.make(`${process.cwd()}/node_modules/.bin/tsc`, ['-p', projectFile], { stdout: 'pipe', stderr: 'pipe' })
      const stdout = yield* textOf(handle.stdout)
      const stderr = yield* textOf(handle.stderr)
      yield* handle.exitCode
      return `${stdout}${stderr}`.trim()
    }),
  )

export const compiledDeclarations = (projectFile: string): Effect.Effect<void, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.flatMap(tscDiagnostics(projectFile), (diagnostics) => (diagnostics === '' ? Effect.void : Effect.die(new Error(diagnostics))))
