// The highest version of each encrypted sticky this browser has decrypted, per user, in localStorage. The version is
// bound into the ciphertext's AAD, so the server cannot relabel an old ciphertext; this catches it handing back an
// old ciphertext with its old version. It only protects a browser that has seen the newer version.

const PREFIX = 'lancity:vault:'
const key = (userId: number) => `${PREFIX}seen:${userId}`

/** The server sent an older version of a sticky than this browser has already decrypted. */
export class StaleCiphertextError extends Error {
  constructor() {
    super('The server returned an older version of this sticky than this browser has seen')
  }
}

function read(userId: number): Record<string, number> {
  try {
    const value = JSON.parse(localStorage.getItem(key(userId)) ?? '{}') as unknown
    return value && typeof value === 'object' ? (value as Record<string, number>) : {}
  } catch {
    return {}
  }
}

/** Throw `StaleCiphertextError` when `version` is older than the newest one seen for the sticky. */
export function assertNotStale(userId: number, stickyId: number, version: number) {
  const seen = read(userId)[stickyId]
  if (typeof seen === 'number' && version < seen) throw new StaleCiphertextError()
}

/** Remember that version `version` of the sticky was seen (decrypted or saved) here. */
export function rememberVersion(userId: number, stickyId: number, version: number) {
  try {
    const seen = read(userId)
    if ((seen[stickyId] ?? -1) >= version) return
    seen[stickyId] = version
    localStorage.setItem(key(userId), JSON.stringify(seen))
  } catch {
    // Storage blocked or full: the check is a best effort.
  }
}

/** Forget every vault record of this browser, for sign-out. */
export function forgetVaultData() {
  try {
    for (const name of Object.keys(localStorage)) if (name.startsWith(PREFIX)) localStorage.removeItem(name)
  } catch {
    // Storage blocked: nothing to forget.
  }
}
