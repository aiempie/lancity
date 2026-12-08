import {
  BACKUP_FORMAT,
  MAX_BACKUP_BYTES,
  backupFileSchema,
  type BackupFile,
  type BackupSticky,
  type VaultRecord
} from '@/types/vault/schema'
import type { StickyItem } from '@/types/issue/view-schema'
import { assertKdf, decryptBackupSticky, encryptForBackup } from './crypto'

// Backups of a workspace's stickies. The file holds the vault's wrapped keys and every sticky as ciphertext under the
// vault's data key: an encrypted sticky as stored, a plain one encrypted for the file. Opening it needs the note
// password or the recovery code of the vault it was made with; passkeys are left out, as they only work on this site.

/** Build the backup file of `stickies` with the unlocked data key. */
export async function buildBackup(
  dek: CryptoKey,
  vault: VaultRecord,
  workspace: string,
  stickies: StickyItem[]
): Promise<BackupFile> {
  const entries: BackupSticky[] = []
  for (const sticky of stickies) {
    const meta = {
      id: sticky.id,
      color: sticky.color,
      locked: sticky.locked,
      pinned: sticky.pinned,
      w: sticky.box?.w ?? null,
      h: sticky.box?.h ?? null
    }
    if (sticky.encrypted && sticky.ciphertext)
      entries.push({ ...meta, encrypted: true, cipherVersion: sticky.cipherVersion, ciphertext: sticky.ciphertext })
    else
      entries.push({
        ...meta,
        encrypted: false,
        cipherVersion: 0,
        ciphertext: await encryptForBackup(dek, sticky.id, sticky.html)
      })
  }
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    workspace,
    vault: { kdf: vault.kdf, wrappedDek: vault.wrappedDek, recoveryDek: vault.recoveryDek },
    stickies: entries
  }
}

export class BackupFormatError extends Error {
  constructor() {
    super('This file is not a Lancity notes backup, or it is damaged')
  }
}

/** Read and check a backup file; its key derivation parameters must be safe before any password is tried. */
export async function readBackup(file: Blob): Promise<BackupFile> {
  if (file.size > MAX_BACKUP_BYTES) throw new BackupFormatError()
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new BackupFormatError()
  }
  const parsed = backupFileSchema.safeParse(raw)
  if (!parsed.success) throw new BackupFormatError()
  assertKdf(parsed.data.vault.kdf)
  return parsed.data
}

/** The stickies of a backup in the clear, with the backup's data key. A wrong key throws `WrongSecretError`. */
export async function openBackup(dek: CryptoKey, backup: BackupFile) {
  const out: (Omit<BackupSticky, 'ciphertext' | 'cipherVersion'> & { html: string })[] = []
  for (const entry of backup.stickies) {
    const { id, color, encrypted, locked, pinned, w, h } = entry
    out.push({ id, color, encrypted, locked, pinned, w, h, html: await decryptBackupSticky(dek, entry) })
  }
  return out
}

export const backupFileName = (workspace: string, at = new Date()) =>
  `lancity-notes-${workspace}-${at.toISOString().slice(0, 10)}.json`
