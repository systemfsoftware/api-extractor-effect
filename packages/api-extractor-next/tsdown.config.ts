import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { defineConfig } from 'tsdown'

export default defineConfig({
  ...quietBuild,
  entry: { cli: './src/cli.ts' },
  format: 'esm',
  dts: false,
  outExtensions: () => ({ js: '.mjs' }),
  deps: { onlyBundle: false },
  define: { 'import.meta.vitest': 'undefined' },
  exports: false,
})
