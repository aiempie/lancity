import { forgetVaultData } from './seen-versions'

/** The channel on which a tab tells the others to lock the note vault. */
export const VAULT_CHANNEL = 'lancity:note-vault'

/**
 * On sign-out: lock the note vault in every tab (this one included, since its provider listens on its own channel
 * object) and forget what this device remembered about it.
 */
export function forgetVaultOnSignOut() {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(VAULT_CHANNEL)
    channel.postMessage('lock')
    channel.close()
  }
  forgetVaultData()
}
