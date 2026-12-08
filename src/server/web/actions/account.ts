'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { getDb } from '@/db/client'
import { createAuth, isGoogleEnabled } from '@/lib/auth/auth'
import { requireActor } from '@/lib/auth/server-session'
import { findUser } from '@/server/identity/queries'
import { loadAuthSettings } from '@/server/identity/settings'
import { deactivateUser } from '@/server/identity/account'
import { updateProfile, updateUser } from '@/server/identity/service'
import { clientIp } from '@/server/identity/throttle'
import { invalidInput, runAction } from '@/server/web/action'
import { getNotificationPreferences, updateNotificationPreferences } from '@/server/notification/service'
import type { ActionResult } from '@/types/common/schema'
import { notificationPreferencesUpdateSchema } from '@/types/notification/schema'
import type { EmailNotificationSettings } from '@/types/workspace/schema'
import { accountPreferencesSchema, accountProfileFormSchema } from '@/types/identity/schema'

/**
 * Profile tab of the account settings: first and last name (`profiles`, like PATCH /users/me) and the display name
 * (Better Auth `user.name`, shown across the app).
 */
export async function updateAccountProfileAction(input: unknown): Promise<ActionResult> {
  const parsed = accountProfileFormSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { firstName, lastName, displayName } = parsed.data
  const result = await runAction(async (_db, actor) => {
    await updateUser(actor, { first_name: firstName, last_name: lastName || null })
    await createAuth().api.updateUser({ headers: await headers(), body: { name: displayName } })
    return undefined
  })
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

/** Deactivate the signed-in account (DELETE /users/me). The client then goes to the sign-in page. */
export async function deactivateAccountAction(): Promise<ActionResult> {
  return runAction(async (_db, actor) => {
    await deactivateUser(actor, { ip: clientIp(await headers()) })
    return undefined
  })
}

/** Preferences tab: time zone (`profiles.user_timezone`, used to show dates) and language (`profiles.language`). */
export async function updateAccountPreferencesAction(input: unknown): Promise<ActionResult> {
  const parsed = accountPreferencesSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { timeZone, language } = parsed.data
  const result = await runAction(async (_db, actor) => {
    if (timeZone !== undefined) await updateUser(actor, { user_timezone: timeZone })
    if (language !== undefined) await updateProfile(actor, { language })
    return undefined
  })
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

const emailSettingsOf = (row: Awaited<ReturnType<typeof getNotificationPreferences>>): EmailNotificationSettings => ({
  property_change: Boolean(row?.propertyChange),
  state_change: Boolean(row?.stateChange),
  issue_completed: Boolean(row?.issueCompleted),
  comment: Boolean(row?.comment),
  mention: Boolean(row?.mention)
})

/** Notifications tab: the signed-in user's email preferences (GET /users/me/notification-preferences). Read only. */
export async function getEmailNotificationsAction(): Promise<ActionResult<EmailNotificationSettings>> {
  return runAction(async (db, actor) => emailSettingsOf(await getNotificationPreferences(db, actor)))
}

/** Turn one or more email notification kinds on or off. Returns the stored settings. */
export async function updateEmailNotificationsAction(input: unknown): Promise<ActionResult<EmailNotificationSettings>> {
  const parsed = notificationPreferencesUpdateSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await updateNotificationPreferences(db, actor, parsed.data)
    return emailSettingsOf(await getNotificationPreferences(db, actor))
  })
}

export type AccountSecurity = {
  /** The account has no password of its own yet (signed up with Google or a magic code). */
  passwordAutoset: boolean
  googleLinked: boolean
  canLinkGoogle: boolean
}

/** Security tab: whether the user already has a password, and the Google sign-in link. Read only. */
export async function getAccountSecurityAction(): Promise<ActionResult<AccountSecurity>> {
  return runAction(async () => {
    const requestHeaders = await headers()
    const actor = await requireActor(requestHeaders)
    const [accounts, settings, person] = await Promise.all([
      createAuth().api.listUserAccounts({ headers: requestHeaders }),
      loadAuthSettings(getDb()),
      findUser({ userId: actor.userId })
    ])
    const hasCredential = accounts.some(item => item.providerId === 'credential')
    const googleLinked = accounts.some(item => item.providerId === 'google')
    return {
      passwordAutoset: person.isPasswordAutoset ?? !hasCredential,
      googleLinked,
      canLinkGoogle: isGoogleEnabled(settings) && !googleLinked && hasCredential
    }
  })
}
