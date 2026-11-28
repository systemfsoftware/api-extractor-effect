import { Context, Effect, Layer } from 'effect'
import type { FileSystemCallbacks } from 'typescript/fs'

export class ProgramFiles extends Context.Service<ProgramFiles, FileSystemCallbacks>()('@systemfsoftware/api-extractor/ProgramFiles') {}

export type ProgramFilesId = ProgramFiles

export const operatingSystemFiles: Layer.Layer<ProgramFilesId> = Layer.effect(
  ProgramFiles,
  Effect.map(Effect.promise(() => import('typescript/fs')), (fs) => {
    const sentinel = fs.serverFS
    return {
      directoryExists: sentinel.useOS,
      fileExists: sentinel.useOS,
      getAccessibleEntries: sentinel.useOS,
      readFile: sentinel.useOS,
      realpath: sentinel.useOS,
      stat: sentinel.useOS,
      writeFile: sentinel.useOS,
      removeFile: sentinel.useOS,
    }
  }),
)
