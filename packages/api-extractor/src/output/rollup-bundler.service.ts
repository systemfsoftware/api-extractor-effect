import { Context, type Effect } from 'effect'

export type RollupEntryRequest = {
  readonly exportPath: string
  readonly declarationFile: string
}

export type RollupRequest = {
  readonly projectFolder: string
  readonly entries: ReadonlyArray<RollupEntryRequest>
  readonly bundledPackages: ReadonlyArray<string>
}

export type BundledEntry = {
  readonly exportPath: string
  readonly code: string
}

export type RollupRejected = {
  readonly issue: string
}

export type RollupBundlerShape = {
  readonly bundle: (request: RollupRequest) => Effect.Effect<ReadonlyArray<BundledEntry>, RollupRejected>
}

export class RollupBundler extends Context.Service<RollupBundler, RollupBundlerShape>()('@systemfsoftware/api-extractor/RollupBundler') {}

export type RollupBundlerId = RollupBundler
