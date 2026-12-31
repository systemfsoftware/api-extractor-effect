import { Function } from 'effect'

import type { DeclarationKind } from './model.js'

type HeritageReference = { readonly heritage?: true }

type HeritageBaseTarget = {
  readonly kind: 'local' | 'import' | 'namespace'
  readonly hasConstructSignatures?: true
  readonly declarations: ReadonlyArray<{ readonly kind: DeclarationKind; readonly isConst?: true }>
}

export const isHeritageBaseReference: {
  (reference: HeritageReference, target: HeritageBaseTarget | undefined): boolean
  (target: HeritageBaseTarget | undefined): (reference: HeritageReference) => boolean
} = Function.dual(
  2,
  (reference: HeritageReference, target: HeritageBaseTarget | undefined): boolean =>
    reference.heritage === true &&
    target !== undefined &&
    target.kind === 'local' &&
    target.hasConstructSignatures === true &&
    target.declarations.some((declaration) => declaration.kind === 'variable' && declaration.isConst === true),
)
