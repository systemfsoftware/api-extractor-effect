import { registerHooks } from 'node:module'

// Sources import siblings by the `.js` name the build emits; under plain Node, retry a missing
// relative `.js` specifier from a workspace source as its `.ts` source. Anything else rethrows.
const relativeJs = /^(\.{1,2}\/[^?#]*)\.js((?:[?#].*)?)$/

const fromWorkspaceSource = (parentURL: string | undefined): boolean =>
  parentURL !== undefined && !parentURL.includes('/node_modules/')

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      const match = relativeJs.exec(specifier)
      if (match === null || !fromWorkspaceSource(context.parentURL) || (error as NodeJS.ErrnoException).code !== 'ERR_MODULE_NOT_FOUND') {
        throw error
      }
      return nextResolve(`${match[1]}.ts${match[2]}`, context)
    }
  },
})
