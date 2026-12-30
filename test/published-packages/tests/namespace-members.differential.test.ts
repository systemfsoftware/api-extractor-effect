import { NodeServices } from '@effect/platform-node'
import { Differential } from '@systemfsoftware/differential-spec'
import { Effect } from 'effect'
import * as fc from 'fast-check'
import { namespaceMemberMismatchesOf } from './__fixtures__/namespace-members.js'

const HOST_BOUND = { timeout: 10_000, reason: 'copies namespace fixtures and runs both extractors' }
const RUN_BUDGET = 1

for (const name of ['basic', 'changed'] as const) {
  Differential.compare({
    name: `Namespace member report for ${name} follows its list`,
    reference: (_name: string) => Effect.succeed(0),
    candidate: (_name: string) =>
      namespaceMemberMismatchesOf(name).pipe(
        Effect.provide(NodeServices.layer),
        Effect.map((mismatches) => {
          for (const line of mismatches) process.stdout.write(`${line}\n`)
          return mismatches.length
        }),
      ),
  })
    .on(fc.constant(name), { runBudget: RUN_BUDGET, hostBound: HOST_BOUND })
    .assert((expected, actual) => expected === actual)
}
