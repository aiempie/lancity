import ts from 'highlight.js/lib/languages/typescript'
import { common, type createLowlight } from 'lowlight'

/** Grammars of the code block, loaded on demand by `lazy-lowlight.ts`. Upstream registers the same set. */
export function registerLowlightLanguages(lowlight: ReturnType<typeof createLowlight>) {
  lowlight.register(common)
  lowlight.register('ts', ts)
}
