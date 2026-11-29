import { createLowlight } from 'lowlight'

/**
 * Lancity: the editor's lowlight instance starts without grammars. The `common` languages (about 400 kB) load in a
 * separate chunk the first time a document shows a code block; `LowlightPlugin` re-highlights once they are in.
 */
export const lowlight = createLowlight()

let loaded = false
let pending: Promise<void> | undefined

export const areLowlightLanguagesLoaded = () => loaded

export function loadLowlightLanguages(): Promise<void> {
  pending ??= import('./lowlight-languages').then(({ registerLowlightLanguages }) => {
    registerLowlightLanguages(lowlight)
    loaded = true
  })
  return pending
}
