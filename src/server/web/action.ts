import 'server-only'

import { getDb } from '@/db/client'
import { requireActor } from '@/lib/auth/server-session'
import { ServiceError } from '@/server/common/errors'
import type { Actor } from '@/types/auth/schema'
import type { ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'

/** Service error codes with their own message in the `errors` group. Others fall back to the HTTP status. */
const knownCodes: Record<string, string> = {
  WORKSPACE_SLUG_EXISTS: 'slugTaken',
  SLUG_IN_USE: 'slugTaken',
  LAST_AUTH_METHOD: 'lastAuthMethod',
  SMTP_NOT_CONFIGURED: 'smtpNotConfigured',
  EMAIL_CHECK_FAILED: 'testEmailFailed',
  ENCRYPTION_KEY_MISSING: 'encryptionKeyMissing',
  ADMIN_PASSWORD_REQUIRED: 'adminPasswordRequired',
  WORKSPACE_CREATION_DISABLED: 'workspaceCreationDisabled',
  PROJECT_EXISTS: 'projectTaken',
  STATE_NAME_EXISTS: 'stateNameTaken',
  LABEL_NAME_EXISTS: 'labelNameTaken',
  VAULT_EXISTS: 'vaultExists',
  VAULT_NOT_FOUND: 'vaultMissing',
  VAULT_CONFLICT: 'vaultConflict',
  VAULT_HAS_NOTES: 'vaultHasNotes',
  TOO_MANY_PASSKEYS: 'tooManyPasskeys',
  PASSKEY_EXISTS: 'passkeyExists',
  STICKY_ENCRYPTED: 'stickyEncrypted',
  STICKY_NOT_ENCRYPTED: 'stickyNotEncrypted',
  STICKY_VERSION_CONFLICT: 'stickyChangedElsewhere'
}

function errorKey(error: ServiceError) {
  if (knownCodes[error.code]) return knownCodes[error.code]
  if (error.status === 401) return 'sessionExpired'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'notFound'
  if (error.status === 409) return 'conflict'
  if (error.status === 400 || error.status === 422) return 'invalidForm'
  return 'actionFailed'
}

/** Run a service call for the signed-in user. Expected failures become an error key; others are rethrown. */
export async function runAction<T>(fn: (db: LancityDb, actor: Actor) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const actor = await requireActor()
    return { ok: true, data: await fn(getDb(), actor) }
  } catch (error) {
    if (error instanceof ServiceError) return { ok: false, error: errorKey(error) }
    throw error
  }
}

export const invalidInput = { ok: false, error: 'invalidForm' } as const
