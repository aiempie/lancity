'use server'

import { revalidatePath } from 'next/cache'
import { linkto } from '@/data/linkto'
import { ServiceError } from '@/server/common/errors'
import { loadAuthSettings } from '@/server/identity/settings'
import {
  createEmailCredentialCheck,
  deleteDisableEmailFeature,
  updateInstanceConfiguration
} from '@/server/instance/configuration'
import { updateInstanceDetails } from '@/server/instance/service'
import { createInstanceWorkspace } from '@/server/instance/workspace'
import { SUPPORTED_PROVIDERS } from '@/server/integration/llm'
import { invalidInput, runAction } from '@/server/web/action'
import type { ActionResult } from '@/types/common/schema'
import { createInstanceWorkspaceSchema } from '@/types/instance/instance-schema'
import {
  adminAuthToggleSchema,
  adminConfigurationValuesSchema,
  adminGeneralFormSchema,
  adminTestEmailSchema,
  type AdminAuthMethodKey,
  type AdminConfigurationValues
} from '@/types/instance/schema'

const refreshConsole = () => revalidatePath(linkto.admin, 'layout')

/** Admin General page: instance name (PATCH /instances/). */
export async function updateInstanceGeneralAction(input: unknown): Promise<ActionResult> {
  const parsed = adminGeneralFormSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await updateInstanceDetails(db, actor, parsed.data)
    return undefined
  })
  if (result.ok) revalidatePath(linkto.adminSettings('general'))
  return result
}

const isHttpUrl = (value: string) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

/** Checks the stored values cannot express: URLs, the port, and a model that belongs to its LLM provider. */
function configurationProblem(values: AdminConfigurationValues): string | null {
  for (const key of ['GITLAB_HOST', 'GITEA_HOST'] as const) {
    const value = values[key]
    if (value !== undefined && value !== '' && !isHttpUrl(value)) return 'invalidUrl'
  }
  if (values.EMAIL_PORT !== undefined) {
    const port = Number(values.EMAIL_PORT)
    if (!Number.isInteger(port) || port < 1 || port > 65535) return 'invalidPort'
  }
  if (values.LLM_PROVIDER !== undefined || values.LLM_MODEL !== undefined) {
    const provider = SUPPORTED_PROVIDERS[values.LLM_PROVIDER ?? '']
    if (!provider || !values.LLM_MODEL || !provider.models.includes(values.LLM_MODEL)) return 'invalidForm'
  }
  return null
}

/**
 * Store instance configuration from the Email, Authentication, AI and Images pages (PATCH /instances/configurations/).
 * Secret fields are only sent when the admin typed a new value, so leaving one blank keeps the stored secret.
 */
export async function updateAdminConfigurationAction(input: unknown): Promise<ActionResult> {
  const parsed = adminConfigurationValuesSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const problem = configurationProblem(parsed.data)
  if (problem) return { ok: false, error: problem }
  const result = await runAction(async (db, actor) => {
    await updateInstanceConfiguration(db, actor, parsed.data)
    return undefined
  })
  if (result.ok) refreshConsole()
  return result
}

/** The sign-in methods that are on now, by configuration key. */
function enabledMethods(settings: Awaited<ReturnType<typeof loadAuthSettings>>): AdminAuthMethodKey[] {
  const on: [AdminAuthMethodKey, boolean][] = [
    ['ENABLE_MAGIC_LINK_LOGIN', settings.magicLinkEnabled],
    ['ENABLE_EMAIL_PASSWORD', settings.emailPasswordEnabled],
    ['IS_GOOGLE_ENABLED', settings.google.enabled],
    ['IS_GITHUB_ENABLED', settings.github.enabled],
    ['IS_GITLAB_ENABLED', settings.gitlab.enabled],
    ['IS_GITEA_ENABLED', settings.gitea.enabled]
  ]
  return on.filter(([, enabled]) => enabled).map(([key]) => key)
}

/**
 * Turn sign-up or one sign-in method on or off. Like upstream's `canDisableAuthMethod`, the last sign-in method that
 * is on cannot be turned off. Passwords cannot be turned off here at all: `/admin/login` signs in with Better Auth's
 * email and password, which `ENABLE_EMAIL_PASSWORD=0` rejects, so turning it off would lock admins out of the console.
 */
export async function toggleAdminAuthAction(input: unknown): Promise<ActionResult> {
  const parsed = adminAuthToggleSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { key, enabled } = parsed.data
  const result = await runAction(async (db, actor) => {
    if (!enabled && key === 'ENABLE_EMAIL_PASSWORD')
      throw new ServiceError(409, 'ADMIN_PASSWORD_REQUIRED', 'Instance admins sign in with a password')
    if (!enabled && key !== 'ENABLE_SIGNUP') {
      const on = enabledMethods(await loadAuthSettings(db))
      if (on.length === 1 && on[0] === key)
        throw new ServiceError(409, 'LAST_AUTH_METHOD', 'One sign-in method must stay on')
    }
    await updateInstanceConfiguration(db, actor, { [key]: enabled ? '1' : '0' })
    return undefined
  })
  if (result.ok) refreshConsole()
  return result
}

/** Email page switch turned off: clear the stored email settings and set `ENABLE_SMTP` to 0. */
export async function disableAdminEmailAction(): Promise<ActionResult> {
  const result = await runAction(async (db, actor) => {
    await deleteDisableEmailFeature(db, actor)
    return undefined
  })
  if (result.ok) refreshConsole()
  return result
}

/** Email page "Send test email": a sample message with the stored settings. */
export async function sendAdminTestEmailAction(input: unknown): Promise<ActionResult> {
  const parsed = adminTestEmailSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'invalidEmail' }
  return runAction(async (db, actor) => {
    await createEmailCredentialCheck(db, actor, parsed.data.email)
    return undefined
  })
}

/** Workspaces page: an instance admin creates a workspace and becomes its owner. Returns the new slug. */
export async function createAdminWorkspaceAction(input: unknown): Promise<ActionResult<string>> {
  const parsed = createInstanceWorkspaceSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => (await createInstanceWorkspace(db, actor, parsed.data)).slug)
  if (result.ok) refreshConsole()
  return result
}
