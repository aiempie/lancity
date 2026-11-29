'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { markAllNotificationsRead, setNotificationState, snoozeNotification } from '@/server/notification/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { notificationMarkAllSchema } from '@/types/notification/schema'

const slugSchema = z.string().min(1).max(48)

async function run(
  slug: unknown,
  fn: (slug: string, db: LancityDb, actor: Actor) => Promise<unknown>
): Promise<ActionResult> {
  const parsed = slugSchema.safeParse(slug)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await fn(parsed.data, db, actor)
    return undefined
  })
  // The sidebar shows the unread count, so the whole workspace layout is refreshed.
  if (result.ok) revalidatePath(linkto.workspace(parsed.data), 'layout')
  return result
}

/** Mark as read or unread, archive or restore one notification. */
export async function setNotificationStateAction(
  slug: unknown,
  notificationId: unknown,
  field: unknown,
  enabled: unknown
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(notificationId)
  const parsed = z.object({ field: z.enum(['read', 'archive']), enabled: z.boolean() }).safeParse({ field, enabled })
  if (!id.success || !parsed.success) return invalidInput
  return run(slug, (s, db, actor) =>
    setNotificationState(db, actor, s, id.data, parsed.data.field, parsed.data.enabled)
  )
}

/** Snooze until an ISO datetime, or wake it up with `null`. */
export async function snoozeNotificationAction(
  slug: unknown,
  notificationId: unknown,
  until: unknown
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(notificationId)
  const parsed = z.iso.datetime({ offset: true }).nullable().safeParse(until)
  if (!id.success || !parsed.success) return invalidInput
  const date = parsed.data ? new Date(parsed.data) : null
  if (date && date.getTime() <= Date.now()) return invalidInput
  return run(slug, (s, db, actor) => snoozeNotification(db, actor, s, id.data, date))
}

export async function markAllNotificationsReadAction(slug: unknown, filter: unknown): Promise<ActionResult> {
  const parsed = notificationMarkAllSchema.safeParse(filter)
  if (!parsed.success) return invalidInput
  return run(slug, (s, db, actor) => markAllNotificationsRead(db, actor, s, parsed.data))
}
