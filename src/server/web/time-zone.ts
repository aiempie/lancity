import 'server-only'

import { cache } from 'react'
import { defaultTimeZone, resolveTimeZone } from '@/data/i18n/config'
import { getUserTimeZoneForRender } from '@/server/identity/service'
import { loadSessionActor } from '@/server/web/context'

/** The signed-in user's time zone (`profiles.user_timezone`), used to show dates and times; Hanoi when unset. */
export const loadUserTimeZone = cache(async (): Promise<string> => {
  const actor = await loadSessionActor()
  if (!actor) return defaultTimeZone
  return resolveTimeZone(await getUserTimeZoneForRender(actor))
})
