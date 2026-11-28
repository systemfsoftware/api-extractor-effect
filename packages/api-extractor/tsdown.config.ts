import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: { mod: 'src/mod.ts', cli: 'src/cli.ts' },
  deps: {
    alwaysBundle: ['@microsoft/tsdoc', '@microsoft/tsdoc-config', '@microsoft/tsdoc/lib/beta/DeclarationReference.js'],
  },
})
