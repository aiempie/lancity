import 'server-only'

import { getDb } from '@/db/client'
import { requireActor } from '@/lib/auth/server-session'
import { errorKeyFor } from '@/data/i18n/error-keys'
import { ServiceError } from '@/server/common/errors'
import type { Actor } from '@/types/auth/schema'
import type { ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'

const errorKey = (error: ServiceError) => errorKeyFor(error.code, error.status)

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
