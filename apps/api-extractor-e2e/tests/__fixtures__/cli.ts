import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { Effect, Stream } from 'effect'
import type { PlatformError } from 'effect/PlatformError'

const cliPath = new URL('../../../../packages/api-extractor/dist/cli.mjs', import.meta.url).pathname

export interface CliResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export interface CliRequest {
  readonly args: ReadonlyArray<string>
  readonly cwd: string
}

export const runCli = ({ args, cwd }: CliRequest): Effect.Effect<CliResult, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(ChildProcess.make(process.execPath, [cliPath, ...args], { cwd }))
      const stdout = yield* Stream.decodeText(handle.stdout).pipe(Stream.mkString)
      const stderr = yield* Stream.decodeText(handle.stderr).pipe(Stream.mkString)
      const exitCode = yield* handle.exitCode
      return { exitCode, stdout, stderr }
    }),
  )

export const cliMustSucceed = (request: CliRequest): Effect.Effect<CliResult, PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.filterOrElse(
    runCli(request),
    (result) => result.exitCode === 0,
    (result) => Effect.die(new Error(`the extractor exited with ${result.exitCode}: ${result.stderr}`)),
  )
