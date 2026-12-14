import { Context } from 'effect'
import type { FileSystemCallbacks } from 'typescript/fs'

export class ProgramFiles extends Context.Service<ProgramFiles, FileSystemCallbacks>()('@systemfsoftware/api-extractor/ProgramFiles') {}

export type ProgramFilesId = ProgramFiles
