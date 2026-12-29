import { recursionBudgetTransform } from '@systemfsoftware/effect-schema-recursion-budget'
import { defineConfig, sharedConfig } from '@systemfsoftware/vitest-config'

export default defineConfig({
  ...sharedConfig,
  plugins: [recursionBudgetTransform()],
  test: {
    ...sharedConfig.test,
    include: ['tests/**/*.integration.test.ts'],
    passWithNoTests: false,
    testTimeout: 60_000,
  },
})
