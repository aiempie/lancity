/**
 * Adapted from NoteFlare (MIT License, Copyright (c) 2026 NoteFlare contributors),
 * packages/client/src/crypto.ts.
 *
 * End-to-end encryption of stickies. Everything here runs in the browser (Web Crypto, and hash-wasm for Argon2id);
 * the server only receives ciphertext and wrapped keys.
 *
 *   note password ──Argon2id──► KEK  ─┐
 *   recovery code ──HKDF──────► RKEK ─┼─ AES-GCM wrapKey ─► wrapped data keys (stored on the server)
 *   passkey PRF ────HKDF──────► PKEK ─┘
 *
 *   DEK (random AES-256-GCM) ──► each sticky, AAD `lancity:sticky:<id>:v<version>`
 *                            ──► each plain sticky of a backup file, AAD `lancity:backup:<id>`
 *
 * Unlike NoteFlare, the sticky's version is part of the AAD (the server cannot hand back an older ciphertext under a
 * newer version), and the plaintext is padded to a multiple of 256 bytes (the server learns less about its length).
 */
import type { VaultKdf } from '@/types/vault/schema'

// hash-wasm (Argon2id) is loaded on first use, so it is not part of the page's first download.
let argon2: Promise<(typeof import('hash-wasm'))['argon2id']> | null = null
/** Start loading the key derivation code early, e.g. while the password is being typed. */
export const preloadKdf = () => (argon2 ??= import('hash-wasm').then(module => module.argon2id))

const DEK_AAD = enc('lancity:dek:v1')
const IV_BYTES = 12
const PAD_BLOCK = 256

/** Default Argon2id parameters (OWASP: m ≥ 19 MiB, t ≥ 2). */
export const DEFAULT_KDF = { memoryKiB: 64 * 1024, iterations: 3, parallelism: 1 } as const
/** Minimum accepted from the server, against downgrade attacks. */
const MIN_KDF = { memoryKiB: 19 * 1024, iterations: 2 } as const
/** Maximum accepted, so a broken or hostile record cannot freeze or crash the device. */
const MAX_KDF = { memoryKiB: 256 * 1024, iterations: 16, parallelism: 4 } as const

/** The wrapped keys of a vault, without its passkeys and version. */
export type WrappedVault = { kdf: VaultKdf; wrappedDek: string; recoveryDek: string }

export class WrongSecretError extends Error {
  constructor() {
    super('Wrong note password, recovery code or passkey')
  }
}

export class UnsafeKdfError extends Error {
  constructor() {
    super('Unsafe key derivation parameters; refusing to unlock')
  }
}

// ---------------------------------------------------------------- vault

export async function createVault(
  password: string
): Promise<{ vault: WrappedVault; dek: CryptoKey; recoveryCode: string }> {
  const kdf: VaultKdf = { name: 'argon2id', salt: toB64(randomBytes(16)), ...DEFAULT_KDF }
  const kek = await deriveKek(password, kdf)
  const recoveryCode = generateRecoveryCode()
  const rkek = await deriveRecoveryKek(recoveryCode)
  const extractableDek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  const vault: WrappedVault = {
    kdf,
    wrappedDek: await wrap(extractableDek, kek),
    recoveryDek: await wrap(extractableDek, rkek)
  }
  // The session uses a non-extractable copy: JavaScript cannot read the key bytes back.
  return { vault, dek: await unwrap(vault.wrappedDek, kek, false), recoveryCode }
}

export async function unlockWithPassword(
  vault: Pick<WrappedVault, 'kdf' | 'wrappedDek'>,
  password: string,
  extractable = false
) {
  assertKdf(vault.kdf)
  return unwrap(vault.wrappedDek, await deriveKek(password, vault.kdf), extractable)
}

export async function unlockWithRecovery(vault: Pick<WrappedVault, 'recoveryDek'>, code: string, extractable = false) {
  return unwrap(vault.recoveryDek, await deriveRecoveryKek(code), extractable)
}

/**
 * A new password: unwrap the DEK (extractable, only inside this function) with the current password or the recovery
 * code, then wrap it under the new password with a new salt. No note is encrypted again, and the recovery code and
 * the passkeys keep working.
 */
export async function rewrapVault(
  vault: WrappedVault,
  secret: { password: string } | { recoveryCode: string },
  newPassword: string
): Promise<{ kdf: VaultKdf; wrappedDek: string; dek: CryptoKey }> {
  const dek =
    'password' in secret
      ? await unlockWithPassword(vault, secret.password, true)
      : await unlockWithRecovery(vault, secret.recoveryCode, true)
  const kdf: VaultKdf = { name: 'argon2id', salt: toB64(randomBytes(16)), ...DEFAULT_KDF }
  const kek = await deriveKek(newPassword, kdf)
  const wrappedDek = await wrap(dek, kek)
  return { kdf, wrappedDek, dek: await unwrap(wrappedDek, kek, false) }
}

// ---------------------------------------------------------------- passkeys

/** Random PRF input for a new passkey (stored with it; not secret). */
export const newPasskeySalt = () => toB64(randomBytes(32))

/** Wrap the data key for a passkey. `dek` must be extractable; `prfOutput` is the passkey's PRF result for its salt. */
export async function wrapDekForPasskey(dek: CryptoKey, prfOutput: BufferSource, credentialId: string) {
  return wrap(dek, await derivePasskeyKek(prfOutput, credentialId))
}

/** Unwrap the data key with a passkey's PRF output; a wrong output throws `WrongSecretError`. */
export async function unlockWithPasskey(
  wrappedDek: string,
  prfOutput: BufferSource,
  credentialId: string,
  extractable = false
) {
  return unwrap(wrappedDek, await derivePasskeyKek(prfOutput, credentialId), extractable)
}

async function derivePasskeyKek(prfOutput: BufferSource, credentialId: string): Promise<CryptoKey> {
  if (prfOutput.byteLength < 32) throw new WrongSecretError()
  const ikm = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc('lancity:passkey:v1'), info: enc(credentialId) },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  )
}

// ---------------------------------------------------------------- stickies

const stickyAad = (id: number, version: number) => enc(`lancity:sticky:${id}:v${version}`)
const backupAad = (id: number) => enc(`lancity:backup:${id}`)

/** Encrypt a sticky's HTML as version `version` of sticky `id`: base64(iv || ciphertext). */
export async function encryptSticky(dek: CryptoKey, id: number, version: number, html: string) {
  return seal(dek, stickyAad(id, version), html)
}

/**
 * Decrypt version `version` of sticky `id`. Ciphertext of another sticky, of another version, or changed in any way
 * fails to decrypt.
 */
export async function decryptSticky(dek: CryptoKey, id: number, version: number, ciphertext: string) {
  return unseal(dek, stickyAad(id, version), ciphertext)
}

/** Encrypt a plain sticky for a backup file. */
export async function encryptForBackup(dek: CryptoKey, id: number, html: string) {
  return seal(dek, backupAad(id), html)
}

/** Decrypt one sticky of a backup file, either kind. */
export async function decryptBackupSticky(
  dek: CryptoKey,
  entry: { id: number; encrypted: boolean; cipherVersion: number; ciphertext: string }
) {
  return unseal(dek, entry.encrypted ? stickyAad(entry.id, entry.cipherVersion) : backupAad(entry.id), entry.ciphertext)
}

async function seal(dek: CryptoKey, aad: Uint8Array<ArrayBuffer>, html: string) {
  const iv = randomBytes(IV_BYTES)
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    dek,
    pad(enc(JSON.stringify({ html })))
  )
  return toB64(concat(iv, new Uint8Array(ct)))
}

async function unseal(dek: CryptoKey, aad: Uint8Array<ArrayBuffer>, ciphertext: string): Promise<string> {
  const bytes = fromB64(ciphertext)
  if (bytes.length <= IV_BYTES) throw new WrongSecretError()
  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES), additionalData: aad },
      dek,
      bytes.slice(IV_BYTES)
    )
  } catch {
    throw new WrongSecretError()
  }
  const raw = JSON.parse(new TextDecoder().decode(unpad(new Uint8Array(plain)))) as { html?: unknown }
  return typeof raw.html === 'string' ? raw.html : '<p></p>'
}

/** Length (4 bytes, big endian) || bytes || zeros, to a multiple of `PAD_BLOCK` bytes. */
export function pad(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const size = Math.ceil((bytes.length + 4) / PAD_BLOCK) * PAD_BLOCK
  const out = new Uint8Array(size)
  new DataView(out.buffer).setUint32(0, bytes.length)
  out.set(bytes, 4)
  return out
}

export function unpad(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4) throw new WrongSecretError()
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0)
  if (length > bytes.length - 4) throw new WrongSecretError()
  return bytes.subarray(4, 4 + length)
}

// ---------------------------------------------------------------- internals

async function deriveKek(password: string, kdf: VaultKdf): Promise<CryptoKey> {
  const argon2id = await preloadKdf()
  const raw = await argon2id({
    password: password.normalize('NFKC'),
    salt: fromB64(kdf.salt),
    memorySize: kdf.memoryKiB,
    iterations: kdf.iterations,
    parallelism: kdf.parallelism,
    hashLength: 32,
    outputType: 'binary'
  })
  return crypto.subtle.importKey('raw', raw as Uint8Array<ArrayBuffer>, 'AES-GCM', false, ['wrapKey', 'unwrapKey'])
}

async function deriveRecoveryKek(code: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', enc(normalizeRecoveryCode(code)), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc('lancity:recovery:v1'), info: new Uint8Array() },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  )
}

async function wrap(key: CryptoKey, kek: CryptoKey): Promise<string> {
  const iv = randomBytes(IV_BYTES)
  const ct = await crypto.subtle.wrapKey('raw', key, kek, { name: 'AES-GCM', iv, additionalData: DEK_AAD })
  return toB64(concat(iv, new Uint8Array(ct)))
}

async function unwrap(wrapped: string, kek: CryptoKey, extractable: boolean): Promise<CryptoKey> {
  const bytes = fromB64(wrapped)
  try {
    return await crypto.subtle.unwrapKey(
      'raw',
      bytes.slice(IV_BYTES),
      kek,
      { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES), additionalData: DEK_AAD },
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt']
    )
  } catch {
    throw new WrongSecretError()
  }
}

/** Refuse KDF parameters outside the safe range, whoever sent them (the server, or a backup file). */
export function assertKdf(kdf: VaultKdf) {
  if (
    kdf.name !== 'argon2id' ||
    !Number.isInteger(kdf.memoryKiB) ||
    !Number.isInteger(kdf.iterations) ||
    !Number.isInteger(kdf.parallelism) ||
    kdf.memoryKiB < MIN_KDF.memoryKiB ||
    kdf.memoryKiB > MAX_KDF.memoryKiB ||
    kdf.iterations < MIN_KDF.iterations ||
    kdf.iterations > MAX_KDF.iterations ||
    kdf.parallelism < 1 ||
    kdf.parallelism > MAX_KDF.parallelism ||
    fromB64(kdf.salt).length < 16
  )
    throw new UnsafeKdfError()
}

// Crockford base32 without look-alike characters (I, L, O, U). 25 characters ≈ 125 bits.
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function generateRecoveryCode(): string {
  const chars = Array.from(randomBytes(25), byte => B32[byte & 31])
  return chars.join('').match(/.{5}/g)!.join('-')
}

export function normalizeRecoveryCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
}

function randomBytes(n: number) {
  return crypto.getRandomValues(new Uint8Array(n))
}

function enc(text: string) {
  return new TextEncoder().encode(text)
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

export function toB64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const text = atob(b64)
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i)
  return out
}
