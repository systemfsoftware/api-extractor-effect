import { defineConfig, sharedConfig } from '@systemfsoftware/vitest-config'

export default defineConfig({
  ...sharedConfig,
  test: {
    ...sharedConfig.test,
    include: ['tests/**/*.differential.test.ts'],
    passWithNoTests: false,
    globalSetup: ['./tests/__fixtures__/global-setup.ts'],
  },
})
