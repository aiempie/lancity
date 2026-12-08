import { index, integer, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { JsonValue } from '@/types/database/schema'
import { user } from './auth'
import { auditTimestamps } from './columns'

/**
 * Lancity: a user's vault of encrypted notes (end-to-end, after NoteFlare). The data key never reaches the server in
 * the clear: it is stored only wrapped, by the note password (Argon2id, parameters in `kdf`), by the recovery code and
 * by each passkey. One vault per user, for the notes of every workspace.
 */
export const noteVaults = sqliteTable(
  'note_vaults',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    /** `{ name: 'argon2id', salt, memoryKiB, iterations, parallelism }`; checked by the client before use. */
    kdf: text('kdf', { mode: 'json' }).$type<JsonValue>().notNull(),
    /** base64(iv || AES-GCM wrapKey(DEK)) under the key derived from the note password. */
    wrappedDek: text('wrapped_dek').notNull(),
    /** The same DEK wrapped under the key derived from the recovery code. */
    recoveryDek: text('recovery_dek').notNull(),
    /** Bumped on every rewrap, so two tabs changing the password cannot overwrite each other. */
    version: integer('version').notNull().default(0)
  },
  table => [uniqueIndex('note_vaults_user_id_unique').on(table.userId)]
)

/** A passkey that unlocks a vault through WebAuthn PRF; `salt` is its PRF input, `wrappedDek` the DEK it unwraps. */
export const noteVaultPasskeys = sqliteTable(
  'note_vault_passkeys',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    vaultId: integer('vault_id')
      .notNull()
      .references((): AnySQLiteColumn => noteVaults.id, { onDelete: 'cascade' }),
    /** WebAuthn credential id, base64url. */
    credentialId: text('credential_id').notNull(),
    name: text('name', { length: 64 }).notNull(),
    salt: text('salt').notNull(),
    wrappedDek: text('wrapped_dek').notNull()
  },
  table => [
    uniqueIndex('note_vault_passkeys_vault_id_credential_id_unique').on(table.vaultId, table.credentialId),
    index('note_vault_passkeys_vault_id_idx').on(table.vaultId)
  ]
)
