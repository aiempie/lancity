import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm'
import { instanceConfigurations } from '@/db/schema/instance'
import { ServiceError } from '@/server/common/errors'
import { logException } from '@/server/common/exception-logger'
import { sendConfiguredMail } from '@/server/common/mail'
import { getInstanceDisplayName } from '@/server/instance/service'
import { encryptData } from '@/server/instance/encryption'
import { getEmailConfiguration, isMailConfigured } from '@/server/instance/instance-value'
import { requireInstanceAdmin } from '@/server/instance/permissions'
import { toInstanceConfigurationResponse } from '@/server/instance/presenters'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { UpdateInstanceConfigurationValues } from '@/types/instance/instance-schema'
import { SMTP_CONFIGURATION_KEYS, smtpHostSchema, smtpPortSchema } from '@/types/mail/schema'

/**
 * Configuration keys upstream seeds with `configure_instance` (utils/instance_config_variables) and the category and
 * encryption flag each one has there. Admin updates create a row for these keys when none exists yet.
 */
const CONFIGURATION_CATALOG: Record<string, { category: string; encrypted?: boolean }> = {
  ENABLE_SIGNUP: { category: 'AUTHENTICATION' },
  ENABLE_EMAIL_PASSWORD: { category: 'AUTHENTICATION' },
  ENABLE_MAGIC_LINK_LOGIN: { category: 'AUTHENTICATION' },
  DISABLE_WORKSPACE_CREATION: { category: 'WORKSPACE_MANAGEMENT' },
  IS_GOOGLE_ENABLED: { category: 'GOOGLE' },
  GOOGLE_CLIENT_ID: { category: 'GOOGLE' },
  GOOGLE_CLIENT_SECRET: { category: 'GOOGLE', encrypted: true },
  ENABLE_GOOGLE_SYNC: { category: 'GOOGLE' },
  IS_GITHUB_ENABLED: { category: 'GITHUB' },
  GITHUB_CLIENT_ID: { category: 'GITHUB' },
  GITHUB_CLIENT_SECRET: { category: 'GITHUB', encrypted: true },
  GITHUB_ORGANIZATION_ID: { category: 'GITHUB' },
  ENABLE_GITHUB_SYNC: { category: 'GITHUB' },
  IS_GITLAB_ENABLED: { category: 'GITLAB' },
  GITLAB_HOST: { category: 'GITLAB' },
  GITLAB_CLIENT_ID: { category: 'GITLAB' },
  GITLAB_CLIENT_SECRET: { category: 'GITLAB', encrypted: true },
  ENABLE_GITLAB_SYNC: { category: 'GITLAB' },
  IS_GITEA_ENABLED: { category: 'GITEA' },
  GITEA_HOST: { category: 'GITEA' },
  GITEA_CLIENT_ID: { category: 'GITEA' },
  GITEA_CLIENT_SECRET: { category: 'GITEA', encrypted: true },
  ENABLE_GITEA_SYNC: { category: 'GITEA' },
  ENABLE_SMTP: { category: 'SMTP' },
  EMAIL_HOST: { category: 'SMTP' },
  EMAIL_HOST_USER: { category: 'SMTP' },
  EMAIL_HOST_PASSWORD: { category: 'SMTP', encrypted: true },
  EMAIL_PORT: { category: 'SMTP' },
  EMAIL_FROM: { category: 'SMTP' },
  EMAIL_USE_TLS: { category: 'SMTP' },
  EMAIL_USE_SSL: { category: 'SMTP' },
  UNSPLASH_ACCESS_KEY: { category: 'UNSPLASH', encrypted: true },
  /** Whether MCP servers may be added in workspace, project and user settings (on when no row exists). */
  ENABLE_CUSTOM_MCP: { category: 'AI' }
}
const SMTP_SETTING_KEYS = SMTP_CONFIGURATION_KEYS.filter(key => key !== 'ENABLE_SMTP')

export async function listInstanceConfigurations(db: LancityDb, actor: Actor) {
  await requireInstanceAdmin(db, actor)
  const configurations = await db
    .select()
    .from(instanceConfigurations)
    .where(isNull(instanceConfigurations.deletedAt))
    .orderBy(instanceConfigurations.key)
  return configurations.map(toInstanceConfigurationResponse)
}

export async function setWorkspaceCreationPolicy(db: LancityDb, actor: Actor, value: '0' | '1') {
  await requireInstanceAdmin(db, actor)
  await db
    .insert(instanceConfigurations)
    .values({
      key: 'DISABLE_WORKSPACE_CREATION',
      category: 'workspace',
      value,
      isEncrypted: false,
      createdById: actor.userId
    })
    .onConflictDoUpdate({
      target: instanceConfigurations.key,
      set: { value, isEncrypted: false, deletedAt: null, updatedById: actor.userId }
    })
  return { DISABLE_WORKSPACE_CREATION: value }
}

const configurationText = (raw: string | number | boolean | null | undefined) =>
  raw === null || raw === undefined ? '' : typeof raw === 'boolean' ? (raw ? '1' : '0') : String(raw).trim()

/**
 * PD-1548 `InstanceConfigurationEndpoint.patch`: store each submitted value (trimmed, null as ""). Encrypted keys are
 * encrypted with `INSTANCE_ENCRYPTION_KEY`. Keys that are neither seeded by upstream nor already stored are ignored.
 * Omit a key to keep its value; sending "" clears it. Returns the updated rows (secrets masked).
 */
export async function updateInstanceConfiguration(
  db: LancityDb,
  actor: Actor,
  values: UpdateInstanceConfigurationValues
) {
  await requireInstanceAdmin(db, actor)
  const changesHost = Object.hasOwn(values, 'EMAIL_HOST')
  const changesUser = Object.hasOwn(values, 'EMAIL_HOST_USER')
  const passwordResetConditions: SQL[] = []
  if (changesHost || changesUser) {
    const current = await getEmailConfiguration(db)
    const host = changesHost ? configurationText(values.EMAIL_HOST) : current.host
    const user = changesUser ? configurationText(values.EMAIL_HOST_USER) : current.user
    if (host && !smtpHostSchema.safeParse(host).success)
      throw new ServiceError(400, 'INVALID_INPUT', 'SMTP host must be a hostname or IP address')
    if (changesUser && !user) {
      values = { ...values, EMAIL_HOST_PASSWORD: '' }
    } else if (!Object.hasOwn(values, 'EMAIL_HOST_PASSWORD')) {
      // Compare with the values in the database in the same batch as the write.
      const storedValue = (key: string) =>
        db
          .select({ value: instanceConfigurations.value })
          .from(instanceConfigurations)
          .where(and(eq(instanceConfigurations.key, key), isNull(instanceConfigurations.deletedAt)))
      if (changesHost) {
        passwordResetConditions.push(
          sql`lower(coalesce(nullif((${storedValue('EMAIL_HOST')}), ''), ${current.host})) <> ${host.toLowerCase()}`
        )
      }
      if (changesUser) {
        passwordResetConditions.push(sql`coalesce((${storedValue('EMAIL_HOST_USER')}), ${current.user}) <> ${user}`)
      }
    }
  }
  if (
    Object.hasOwn(values, 'EMAIL_PORT') &&
    configurationText(values.EMAIL_PORT) &&
    !smtpPortSchema.safeParse(Number(configurationText(values.EMAIL_PORT))).success
  )
    throw new ServiceError(400, 'INVALID_INPUT', 'Invalid SMTP port')
  const keys = Object.keys(values)
  const existing = await db
    .select({ key: instanceConfigurations.key, isEncrypted: instanceConfigurations.isEncrypted })
    .from(instanceConfigurations)
    .where(and(inArray(instanceConfigurations.key, keys), isNull(instanceConfigurations.deletedAt)))
  const stored = new Map(existing.map(row => [row.key, row.isEncrypted]))
  const rows = await Promise.all(
    keys
      .filter(key => stored.has(key) || key in CONFIGURATION_CATALOG)
      .map(async key => {
        const isEncrypted = CONFIGURATION_CATALOG[key]?.encrypted ?? stored.get(key) ?? false
        const text = configurationText(values[key])
        return {
          key,
          category: CONFIGURATION_CATALOG[key]?.category ?? 'CUSTOM',
          isEncrypted,
          value: isEncrypted ? await encryptData(text) : text
        }
      })
  )
  if (!rows.length) return []
  const [first, ...rest] = rows.map(row =>
    db
      .insert(instanceConfigurations)
      .values({ ...row, createdById: actor.userId, updatedById: actor.userId })
      .onConflictDoUpdate({
        target: instanceConfigurations.key,
        set: { value: row.value, isEncrypted: row.isEncrypted, deletedAt: null, updatedById: actor.userId }
      })
  )
  if (passwordResetConditions.length) {
    const reset = db
      .update(instanceConfigurations)
      .set({ value: '', updatedById: actor.userId })
      .where(and(eq(instanceConfigurations.key, 'EMAIL_HOST_PASSWORD'), or(...passwordResetConditions)))
    await db.batch([reset, first, ...rest])
  } else {
    await db.batch([first, ...rest])
  }
  return rows.map(row => toInstanceConfigurationResponse(row))
}

/** PD-1549 `DisableEmailFeatureEndpoint.delete`: clear the stored email settings and switch `ENABLE_SMTP` off. */
export async function deleteDisableEmailFeature(db: LancityDb, actor: Actor) {
  await requireInstanceAdmin(db, actor)
  await db.batch([
    db
      .update(instanceConfigurations)
      .set({ value: '', updatedById: actor.userId })
      .where(inArray(instanceConfigurations.key, SMTP_SETTING_KEYS)),
    db
      .insert(instanceConfigurations)
      .values({
        key: 'ENABLE_SMTP',
        category: 'SMTP',
        value: '0',
        createdById: actor.userId,
        updatedById: actor.userId
      })
      .onConflictDoUpdate({
        target: instanceConfigurations.key,
        set: { value: '0', isEncrypted: false, deletedAt: null, updatedById: actor.userId }
      })
  ])
}

const SMTP_ERRORS: Record<string, string> = {
  EAUTH: 'Invalid credentials provided',
  ECONNECTION: 'Could not connect with the SMTP server.',
  ESOCKET: 'Could not connect with the SMTP server.',
  ETLS: 'Could not establish a TLS connection to the SMTP server.',
  ETIMEDOUT: 'Timeout error while trying to connect to the SMTP server.',
  ECONNRESET: 'SMTP server disconnected unexpectedly.',
  EENVELOPE: 'All recipient addresses were refused.',
  EMESSAGE: 'Invalid email header.'
}

/** PD-1550 `EmailCredentialCheckEndpoint.post`: send a sample message with the active SMTP settings. */
export async function createEmailCredentialCheck(db: LancityDb, actor: Actor, receiverEmail: string) {
  await requireInstanceAdmin(db, actor)
  const config = await getEmailConfiguration(db)
  const instanceName = await getInstanceDisplayName(db)
  if (!isMailConfigured(config))
    throw new ServiceError(400, 'SMTP_NOT_CONFIGURED', 'Could not send email. Please check your configuration')
  try {
    const result = await sendConfiguredMail(
      {
        to: receiverEmail,
        subject: `Email Notification from ${instanceName}`,
        text: `This is a sample email notification sent from ${instanceName}.`
      },
      config
    )
    if (!result.sent) throw new Error('Email was not sent')
  } catch (error) {
    const { code, command, responseCode } = (error ?? {}) as {
      code?: string
      command?: string
      responseCode?: number
    }
    logException(error, { warning: true, context: { label: 'smtp.test', code, command, responseCode } })
    throw new ServiceError(
      400,
      'EMAIL_CHECK_FAILED',
      (code && SMTP_ERRORS[code]) || 'Could not send email. Please check your configuration'
    )
  }
  return { message: 'Email successfully sent.' }
}
