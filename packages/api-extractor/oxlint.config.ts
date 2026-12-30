import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['**/src/**'],
      rules: {
        // Drop this entry when the shared preset without the complexity limit ships.
        complexity: 'off',
      },
    },
  ],
})
