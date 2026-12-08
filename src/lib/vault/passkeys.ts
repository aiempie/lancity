/**
 * Adapted from NoteFlare (MIT License, Copyright (c) 2026 NoteFlare contributors), src/lib/passkeys.ts.
 *
 * Passkeys that unlock the note vault, through the WebAuthn PRF extension. A passkey here is not a sign-in: it only
 * yields a secret. PRF returns 32 bytes that depend on the passkey and on a salt we pass in; the same passkey and salt
 * always give the same bytes, and they never leave the browser. `crypto.ts` derives a wrapping key from them, so no
 * server challenge is needed: a fake response cannot produce the bytes that unwrap the data key.
 */
import type { VaultPasskey } from '@/types/vault/schema'
import { fromB64 } from './crypto'

export class PasskeyCancelledError extends Error {}
/** The passkey was created, but its authenticator cannot do PRF. */
export class PasskeyNoPrfError extends Error {}

type PrfResults = { enabled?: boolean; results?: { first?: BufferSource } }

const toB64url = (bytes: ArrayBuffer | Uint8Array) => {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let text = ''
  for (const byte of array) text += String.fromCharCode(byte)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64url = (text: string) =>
  fromB64(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4))
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

/** True when this browser says it supports PRF. Browsers without `getClientCapabilities` count as unsupported. */
export async function passkeysSupported(): Promise<boolean> {
  try {
    if (typeof PublicKeyCredential === 'undefined' || !window.isSecureContext) return false
    const capabilities = await (
      PublicKeyCredential as unknown as { getClientCapabilities?: () => Promise<Record<string, boolean>> }
    ).getClientCapabilities?.()
    return capabilities?.['extension:prf'] === true
  } catch {
    return false
  }
}

const prfOf = (credential: PublicKeyCredential) => (credential.getClientExtensionResults() as { prf?: PrfResults }).prf

function cancelled(error: unknown): never {
  if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError'))
    throw new PasskeyCancelledError()
  throw error
}

/** Ask for one of `passkeys` and return its id and PRF output. */
export async function getPasskeySecret(
  passkeys: Pick<VaultPasskey, 'id' | 'salt'>[]
): Promise<{ id: string; prf: BufferSource }> {
  const evalByCredential: Record<string, { first: BufferSource }> = {}
  for (const passkey of passkeys) evalByCredential[passkey.id] = { first: fromB64(passkey.salt) }
  const credential = (await navigator.credentials
    .get({
      publicKey: {
        challenge: random(32),
        allowCredentials: passkeys.map(passkey => ({ type: 'public-key', id: fromB64url(passkey.id) })),
        userVerification: 'required',
        extensions: { prf: { evalByCredential } } as AuthenticationExtensionsClientInputs
      }
    })
    .catch(cancelled)) as PublicKeyCredential | null
  if (!credential) throw new PasskeyCancelledError()
  const first = prfOf(credential)?.results?.first
  if (!first) throw new PasskeyNoPrfError()
  return { id: toB64url(credential.rawId), prf: first }
}

/** Create a passkey for Lancity's note vault on this site and return its id and PRF output for `salt`. */
export async function createPasskey(user: { name: string; displayName: string }, salt: string) {
  const credential = (await navigator.credentials
    .create({
      publicKey: {
        rp: { name: 'Lancity' },
        user: { id: random(16), name: user.name, displayName: user.displayName },
        challenge: random(32),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 }
        ],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        extensions: { prf: { eval: { first: fromB64(salt) } } } as AuthenticationExtensionsClientInputs
      }
    })
    .catch(cancelled)) as PublicKeyCredential | null
  if (!credential) throw new PasskeyCancelledError()
  const prf = prfOf(credential)
  if (prf?.enabled === false) throw new PasskeyNoPrfError()
  const id = toB64url(credential.rawId)
  // Most browsers only report PRF support at creation; ask the new passkey once more for the output.
  if (prf?.results?.first) return { id, prf: prf.results.first }
  return getPasskeySecret([{ id, salt }])
}

/** A default name for a new passkey, e.g. "Mac · Chrome". */
export function defaultPasskeyName(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  const os = /iPhone/.test(userAgent)
    ? 'iPhone'
    : /iPad/.test(userAgent)
      ? 'iPad'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Mac OS X/.test(userAgent)
          ? 'Mac'
          : /Windows/.test(userAgent)
            ? 'Windows'
            : /Linux/.test(userAgent)
              ? 'Linux'
              : ''
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : ''
  return [os, browser].filter(Boolean).join(' · ') || 'Passkey'
}
