import { z } from 'zod'

// Lancity's note vault (end-to-end encryption of stickies, after NoteFlare). Everything here crosses the network as
// opaque base64: the server stores wrapped keys and ciphertext, and never sees a key or a note in the clear.

/** Standard base64 of at most `max` characters. */
const b64 = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
/** A wrapped AES-256 key: 12 byte IV, 32 byte key and 16 byte tag, so 80 base64 characters. */
const wrappedKey = b64(128).min(80)

/** Argon2id parameters of the note password. The client checks them before use; the server only stores them. */
export const vaultKdfSchema = z
  .object({
    name: z.literal('argon2id'),
    salt: b64(64).min(22),
    memoryKiB: z.number().int().positive(),
    iterations: z.number().int().positive(),
    parallelism: z.number().int().positive()
  })
  .strict()
export type VaultKdf = z.infer<typeof vaultKdfSchema>

/** A passkey that unlocks the vault: `id` is the WebAuthn credential id (base64url), `salt` its PRF input. */
export type VaultPasskey = { id: string; name: string; salt: string; wrappedDek: string; createdAt: string }

/** What the client needs to unlock: the KDF and the data key wrapped by each secret. */
export type VaultRecord = {
  kdf: VaultKdf
  wrappedDek: string
  recoveryDek: string
  version: number
  passkeys: VaultPasskey[]
}

export const MAX_VAULT_PASSKEYS = 10
/** Longest ciphertext of one sticky: 100 000 characters of HTML, padded and base64 encoded, with room to spare. */
export const MAX_STICKY_CIPHERTEXT = 400_000
/** Shortest note password. */
export const MIN_NOTE_PASSWORD = 12

export const vaultCreateSchema = z
  .object({ kdf: vaultKdfSchema, wrappedDek: wrappedKey, recoveryDek: wrappedKey })
  .strict()
export type VaultCreateInput = z.infer<typeof vaultCreateSchema>

/** A new password (or a recovery): the data key wrapped again; `baseVersion` is the version the client read. */
export const vaultRewrapSchema = z
  .object({ kdf: vaultKdfSchema, wrappedDek: wrappedKey, baseVersion: z.number().int().min(0) })
  .strict()
export type VaultRewrapInput = z.infer<typeof vaultRewrapSchema>

export const vaultPasskeySchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{16,1400}$/),
    name: z.string().trim().min(1).max(64),
    // At least 32 bytes of PRF input.
    salt: b64(64).min(43),
    wrappedDek: wrappedKey
  })
  .strict()
export type VaultPasskeyInput = z.infer<typeof vaultPasskeySchema>

/** An encrypted save of a sticky; the ciphertext's AAD carries version `baseVersion + 1`. */
export const encryptedStickySchema = z
  .object({ ciphertext: b64(MAX_STICKY_CIPHERTEXT).min(40), baseVersion: z.number().int().min(0) })
  .strict()
export type EncryptedStickyInput = z.infer<typeof encryptedStickySchema>

/** Back to plain HTML; `baseVersion` is the version of the ciphertext the client decrypted. */
export const decryptedStickySchema = z
  .object({ html: z.string().max(100_000), baseVersion: z.number().int().min(0) })
  .strict()
export type DecryptedStickyInput = z.infer<typeof decryptedStickySchema>

// ---------------------------------------------------------------- backup file

export const BACKUP_FORMAT = 'lancity-notes-backup'
/** Largest backup file read, so a damaged or hostile file cannot freeze the page. */
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024

/**
 * One note of a backup. Its content is always ciphertext under the backup's data key: an encrypted note as stored
 * (AAD `lancity:sticky:<id>:v<cipherVersion>`), a plain one encrypted for the file (AAD `lancity:backup:<id>`).
 * `encrypted` says which it was, so a restore brings it back the same kind.
 */
export const backupStickySchema = z
  .object({
    id: z.number().int().positive(),
    encrypted: z.boolean(),
    cipherVersion: z.number().int().min(0),
    ciphertext: b64(MAX_STICKY_CIPHERTEXT).min(40),
    color: z.string().max(32),
    locked: z.boolean(),
    pinned: z.boolean(),
    w: z.number().int().positive().max(12).nullable(),
    h: z.number().int().positive().max(40).nullable()
  })
  .strict()
export type BackupSticky = z.infer<typeof backupStickySchema>

export const backupFileSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(1),
    exportedAt: z.string().max(40),
    workspace: z.string().max(48),
    vault: z.object({ kdf: vaultKdfSchema, wrappedDek: wrappedKey, recoveryDek: wrappedKey }).strict(),
    stickies: z.array(backupStickySchema).max(1000)
  })
  .strict()
export type BackupFile = z.infer<typeof backupFileSchema>
