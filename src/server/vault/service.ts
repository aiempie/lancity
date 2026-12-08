import { and, count, eq, isNull } from 'drizzle-orm'
import { stickies } from '@/db/schema/notification'
import { noteVaultPasskeys, noteVaults } from '@/db/schema/vault'
import { ServiceError } from '@/server/common/errors'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import {
  MAX_VAULT_PASSKEYS,
  type VaultCreateInput,
  type VaultKdf,
  type VaultPasskeyInput,
  type VaultRecord,
  type VaultRewrapInput
} from '@/types/vault/schema'

// Lancity's note vault: one per user, for the encrypted stickies of every workspace. The server stores what the
// browser sends (wrapped keys, KDF parameters) and never sees a key in the clear; the browser checks everything
// it reads back.

async function vaultRow(db: LancityDb, actor: Actor) {
  const [row] = await db.select().from(noteVaults).where(eq(noteVaults.userId, actor.userId))
  return row ?? null
}

async function requireVault(db: LancityDb, actor: Actor) {
  const row = await vaultRow(db, actor)
  if (!row) throw new ServiceError(404, 'VAULT_NOT_FOUND', 'No note vault')
  return row
}

/** The caller's vault with its passkeys, or null before they create one. */
export async function getNoteVault(db: LancityDb, actor: Actor): Promise<VaultRecord | null> {
  const row = await vaultRow(db, actor)
  if (!row) return null
  const passkeys = await db
    .select()
    .from(noteVaultPasskeys)
    .where(eq(noteVaultPasskeys.vaultId, row.id))
    .orderBy(noteVaultPasskeys.createdAt)
  return {
    kdf: row.kdf as VaultKdf,
    wrappedDek: row.wrappedDek,
    recoveryDek: row.recoveryDek,
    version: row.version,
    passkeys: passkeys.map(passkey => ({
      id: passkey.credentialId,
      name: passkey.name,
      salt: passkey.salt,
      wrappedDek: passkey.wrappedDek,
      createdAt: passkey.createdAt.toISOString()
    }))
  }
}

/** Store a new vault; a user has at most one. */
export async function createNoteVault(db: LancityDb, actor: Actor, input: VaultCreateInput) {
  const [row] = await db
    .insert(noteVaults)
    .values({ userId: actor.userId, kdf: input.kdf, wrappedDek: input.wrappedDek, recoveryDek: input.recoveryDek })
    .onConflictDoNothing()
    .returning({ version: noteVaults.version })
  if (!row) throw new ServiceError(409, 'VAULT_EXISTS', 'A note vault already exists')
  return row
}

/** A new note password (after a change or a recovery), if nobody rewrapped since the client read `baseVersion`. */
export async function rewrapNoteVault(db: LancityDb, actor: Actor, input: VaultRewrapInput) {
  const [row] = await db
    .update(noteVaults)
    .set({ kdf: input.kdf, wrappedDek: input.wrappedDek, version: input.baseVersion + 1 })
    .where(and(eq(noteVaults.userId, actor.userId), eq(noteVaults.version, input.baseVersion)))
    .returning({ version: noteVaults.version })
  if (!row) {
    await requireVault(db, actor)
    throw new ServiceError(409, 'VAULT_CONFLICT', 'The note vault changed in the meantime')
  }
  return row
}

export async function addNoteVaultPasskey(db: LancityDb, actor: Actor, input: VaultPasskeyInput) {
  const vault = await requireVault(db, actor)
  const [{ total }] = await db
    .select({ total: count() })
    .from(noteVaultPasskeys)
    .where(eq(noteVaultPasskeys.vaultId, vault.id))
  if (total >= MAX_VAULT_PASSKEYS) throw new ServiceError(409, 'TOO_MANY_PASSKEYS', 'Too many passkeys')
  const [row] = await db
    .insert(noteVaultPasskeys)
    .values({
      vaultId: vault.id,
      credentialId: input.id,
      name: input.name,
      salt: input.salt,
      wrappedDek: input.wrappedDek
    })
    .onConflictDoNothing()
    .returning()
  if (!row) throw new ServiceError(409, 'PASSKEY_EXISTS', 'This passkey is already added')
  return {
    id: row.credentialId,
    name: row.name,
    salt: row.salt,
    wrappedDek: row.wrappedDek,
    createdAt: row.createdAt.toISOString()
  }
}

export async function removeNoteVaultPasskey(db: LancityDb, actor: Actor, credentialId: string) {
  const vault = await requireVault(db, actor)
  await db
    .delete(noteVaultPasskeys)
    .where(and(eq(noteVaultPasskeys.vaultId, vault.id), eq(noteVaultPasskeys.credentialId, credentialId)))
}

const ownEncrypted = (actor: Actor) =>
  and(eq(stickies.ownerId, actor.userId), eq(stickies.isEncrypted, true), isNull(stickies.deletedAt))

/** How many encrypted stickies the caller has, in every workspace. */
export async function countEncryptedStickies(db: LancityDb, actor: Actor) {
  const [{ total }] = await db.select({ total: count() }).from(stickies).where(ownEncrypted(actor))
  return total
}

/** Turn encryption off: delete the vault, only once no sticky of any workspace is encrypted with it. */
export async function deleteNoteVault(db: LancityDb, actor: Actor) {
  await requireVault(db, actor)
  if ((await countEncryptedStickies(db, actor)) > 0)
    throw new ServiceError(409, 'VAULT_HAS_NOTES', 'Some stickies are still encrypted')
  await db.delete(noteVaults).where(eq(noteVaults.userId, actor.userId))
}

/**
 * Reset a vault nobody can open any more (password and recovery code both lost): delete the vault and every
 * encrypted sticky of the caller, in every workspace, which no key can read now.
 */
export async function resetNoteVault(db: LancityDb, actor: Actor) {
  await requireVault(db, actor)
  await db.update(stickies).set({ deletedAt: new Date(), updatedById: actor.userId }).where(ownEncrypted(actor))
  await db.delete(noteVaults).where(eq(noteVaults.userId, actor.userId))
}
