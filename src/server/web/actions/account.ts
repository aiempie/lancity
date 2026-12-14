'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { z } from 'zod'
import { getDb } from '@/db/client'
import { createAuth, isGoogleEnabled } from '@/lib/auth/auth'
import { requireActor } from '@/lib/auth/server-session'
import { findUser } from '@/server/identity/queries'
import { loadAuthSettings } from '@/server/identity/settings'
import { deactivateUser, generateEmailVerificationCodeUser, updateEmailUser } from '@/server/identity/account'
import { getSlackEmail, setSlackEmail, updateProfile, updateUser } from '@/server/identity/service'
import { clientIp } from '@/server/identity/throttle'
import { ServiceError } from '@/server/common/errors'
import { invalidInput, runAction } from '@/server/web/action'
import { getNotificationSettings, updateNotificationSettings } from '@/server/notification/service'
import type { ActionResult } from '@/types/common/schema'
import { notificationSettingsUpdateSchema, type NotificationSettings } from '@/types/notification/schema'
import { accountPreferencesSchema, accountProfileFormSchema } from '@/types/identity/schema'

/**
 * Profile tab of the account settings: first and last name (`profiles`, like PATCH /users/me), the display name
 * (Better Auth `user.name`, shown across the app) and the Slack email (`profiles.slack_email`).
 */
export async function updateAccountProfileAction(input: unknown): Promise<ActionResult> {
  const parsed = accountProfileFormSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { firstName, lastName, displayName, slackEmail } = parsed.data
  const result = await runAction(async (_db, actor) => {
    await updateUser(actor, { first_name: firstName, last_name: lastName || null })
    if (slackEmail !== undefined) await setSlackEmail(actor, slackEmail || null)
    await createAuth().api.updateUser({ headers: await headers(), body: { name: displayName } })
    return undefined
  })
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

/** Profile tab: the Slack email of the signed-in user, or "" when Slack uses the Lancity email. */
export async function getSlackEmailAction(): Promise<ActionResult<string>> {
  return runAction(async (_db, actor) => (await getSlackEmail(actor)) ?? '')
}

/** Deactivate the signed-in account (DELETE /users/me). The client then goes to the sign-in page. */
export async function deactivateAccountAction(): Promise<ActionResult> {
  return runAction(async (_db, actor) => {
    await deactivateUser(actor, { ip: clientIp(await headers()) })
    return undefined
  })
}

/**
 * The email change service answers with upstream's generic `VALIDATION_ERROR`, which the REST API keeps. The profile
 * form needs to tell the cases apart, so its actions turn the known messages into their own codes.
 */
const EMAIL_CHANGE_ERRORS: Record<string, string> = {
  'Invalid email format': 'INVALID_EMAIL',
  'New email must be different from current email': 'EMAIL_UNCHANGED',
  'An account with this email already exists': 'EMAIL_TAKEN',
  'Verification code has expired or is invalid': 'EMAIL_CODE_INVALID',
  'Invalid verification code': 'EMAIL_CODE_INVALID'
}
async function emailChange<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    const code =
      error instanceof ServiceError && error.code === 'VALIDATION_ERROR'
        ? EMAIL_CHANGE_ERRORS[error.message]
        : undefined
    throw code
      ? new ServiceError(error instanceof ServiceError ? error.status : 400, code, (error as Error).message)
      : error
  }
}

const newEmailSchema = z.string().trim().max(255)

/** Profile tab, change of email: send a 6-digit code to the new address (POST /users/me/email/generate-code). */
export async function requestEmailChangeAction(email: unknown): Promise<ActionResult> {
  const parsed = newEmailSchema.safeParse(email)
  if (!parsed.success) return invalidInput
  return runAction(async (_db, actor) => {
    await emailChange(() => generateEmailVerificationCodeUser(actor, { email: parsed.data }))
    return undefined
  })
}

/**
 * Finish the change with the code. The service signs the user out everywhere (every session is deleted), so the
 * client goes to the sign-in page afterwards.
 */
export async function confirmEmailChangeAction(email: unknown, code: unknown): Promise<ActionResult> {
  const parsedEmail = newEmailSchema.safeParse(email)
  const parsedCode = z.string().trim().max(32).safeParse(code)
  if (!parsedEmail.success || !parsedCode.success) return invalidInput
  return runAction(async (_db, actor) => {
    await emailChange(() => updateEmailUser(actor, { email: parsedEmail.data, code: parsedCode.data }))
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

/** Notifications tab: the signed-in user's flags for every channel (email, Slack). */
export async function getNotificationSettingsAction(): Promise<ActionResult<NotificationSettings>> {
  return runAction((db, actor) => getNotificationSettings(db, actor))
}

/** Save the full set of flags of one or more channels. Returns the stored settings. */
export async function updateNotificationSettingsAction(input: unknown): Promise<ActionResult<NotificationSettings>> {
  const parsed = notificationSettingsUpdateSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => updateNotificationSettings(db, actor, parsed.data))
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
