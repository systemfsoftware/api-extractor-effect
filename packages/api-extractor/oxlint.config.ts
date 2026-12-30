import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  rules: {
    '@systemfsoftware/oxlint-plugin-test-discipline/no-integration-test-in-library': [
      'error',
      { applications: ['../../apps/', '../../test/'] },
    ],
    '@systemfsoftware/oxlint-plugin-test-discipline/no-test-folder-in-library': [
      'error',
      { applications: ['../../apps/', '../../test/'] },
    ],
  },
  overrides: [{ files: ['**/*'], rules: { complexity: 'off' } }],
})
