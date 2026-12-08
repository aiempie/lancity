'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { ServiceError } from '@/server/common/errors'
import { saveDecryptedSticky, saveEncryptedSticky } from '@/server/sticky/service'
import {
  addNoteVaultPasskey,
  createNoteVault,
  deleteNoteVault,
  getNoteVault,
  removeNoteVaultPasskey,
  resetNoteVault,
  rewrapNoteVault
} from '@/server/vault/service'
import { invalidInput, runAction } from '@/server/web/action'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import {
  decryptedStickySchema,
  encryptedStickySchema,
  vaultCreateSchema,
  vaultPasskeySchema,
  vaultRewrapSchema,
  type VaultPasskey,
  type VaultRecord
} from '@/types/vault/schema'

// Server actions of the note vault. They store and hand back what the browser encrypted; none of them sees a key or
// a note in the clear, except `decryptStickyAction`, which turns encryption off for one sticky at the user's request.

const slugSchema = z.string().min(1).max(48)
const credentialIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,1400}$/)

/** The latest copy of the caller's vault, read before rewrapping or adding a passkey. */
export async function getNoteVaultAction(): Promise<ActionResult<VaultRecord | null>> {
  return runAction((db, actor) => getNoteVault(db, actor))
}

export async function createNoteVaultAction(input: unknown): Promise<ActionResult<{ version: number }>> {
  const parsed = vaultCreateSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => createNoteVault(db, actor, parsed.data))
}

export async function rewrapNoteVaultAction(input: unknown): Promise<ActionResult<{ version: number }>> {
  const parsed = vaultRewrapSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => rewrapNoteVault(db, actor, parsed.data))
}

export async function addNoteVaultPasskeyAction(input: unknown): Promise<ActionResult<VaultPasskey>> {
  const parsed = vaultPasskeySchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => addNoteVaultPasskey(db, actor, parsed.data))
}

export async function removeNoteVaultPasskeyAction(credentialId: unknown): Promise<ActionResult> {
  const parsed = credentialIdSchema.safeParse(credentialId)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await removeNoteVaultPasskey(db, actor, parsed.data)
    return undefined
  })
}

/** Turn encryption off once no sticky is encrypted any more. */
export async function deleteNoteVaultAction(): Promise<ActionResult> {
  return runAction(async (db, actor) => {
    await deleteNoteVault(db, actor)
    return undefined
  })
}

/** Delete the vault and every encrypted sticky; the page is refreshed, as those stickies are gone. */
export async function resetNoteVaultAction(slug: unknown): Promise<ActionResult> {
  const s = slugSchema.safeParse(slug)
  if (!s.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await resetNoteVault(db, actor)
    return undefined
  })
  if (result.ok) revalidatePath(linkto.workspace(s.data), 'layout')
  return result
}

function stickyArgs(slug: unknown, stickyId: unknown) {
  const s = slugSchema.safeParse(slug)
  const id = idParamSchema.safeParse(stickyId)
  return s.success && id.success ? { slug: s.data, id: id.data } : null
}

/** Encrypt a plain sticky, or save a new version of an encrypted one. The page is not refreshed. */
export async function saveEncryptedStickyAction(
  slug: unknown,
  stickyId: unknown,
  input: unknown,
  options: { first?: boolean } = {}
): Promise<ActionResult<{ cipherVersion: number }>> {
  const args = stickyArgs(slug, stickyId)
  const parsed = encryptedStickySchema.safeParse(input)
  if (!args || !parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    // Encrypting needs a vault: without one, nothing could ever open the sticky again.
    if (options.first && !(await getNoteVault(db, actor)))
      throw new ServiceError(404, 'VAULT_NOT_FOUND', 'No note vault')
    return saveEncryptedSticky(db, actor, args.slug, args.id, parsed.data, { requireEncrypted: !options.first })
  })
}

/** Turn encryption off for one sticky, with the HTML the browser decrypted. */
export async function decryptStickyAction(
  slug: unknown,
  stickyId: unknown,
  input: unknown
): Promise<ActionResult<{ cipherVersion: number }>> {
  const args = stickyArgs(slug, stickyId)
  const parsed = decryptedStickySchema.safeParse(input)
  if (!args || !parsed.success) return invalidInput
  return runAction((db, actor) => saveDecryptedSticky(db, actor, args.slug, args.id, parsed.data))
}
