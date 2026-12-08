import 'server-only'

import { eq } from 'drizzle-orm'
import { cache } from 'react'
import { getDb } from '@/db/client'
import { profiles } from '@/db/schema/identity'
import { defaultTimeZone, resolveTimeZone } from '@/data/i18n/config'
import { loadSessionActor } from '@/server/web/context'

/** The signed-in user's time zone (`profiles.user_timezone`), used to show dates and times; Hanoi when unset. */
export const loadUserTimeZone = cache(async (): Promise<string> => {
  const actor = await loadSessionActor()
  if (!actor) return defaultTimeZone
  const [row] = await getDb()
    .select({ timeZone: profiles.userTimezone })
    .from(profiles)
    .where(eq(profiles.userId, actor.userId))
    .limit(1)
  return resolveTimeZone(row?.timeZone)
})
