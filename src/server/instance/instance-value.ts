import { and, inArray, isNull } from 'drizzle-orm'
import { instanceConfigurations } from '@/db/schema/instance'
import { getEnv, type InfraEnv } from '@/server/common/env'
import { SMTP_HOST } from '@/server/common/mail'
import { decryptData } from '@/server/instance/encryption'
import type { LancityDb } from '@/types/database/schema'

export type ConfigurationKey = { key: string; default?: string | null }

/**
 * Upstream `get_configuration_value` (with `SKIP_ENV_VAR` on, upstream's default): a stored instance configuration wins,
 * encrypted values are decrypted, and the key's default (usually an env value) applies when no row exists.
 * An existing row with an empty value returns "" like upstream. Returns one value per requested key, in order.
 */
export async function getConfigurationValue(
  db: LancityDb,
  keys: ConfigurationKey[],
  env: Record<string, unknown> = getEnv()
): Promise<(string | null | undefined)[]> {
  const rows = keys.length
    ? await db
        .select({ key: instanceConfigurations.key, value: instanceConfigurations.value, isEncrypted: instanceConfigurations.isEncrypted })
        .from(instanceConfigurations)
        .where(and(inArray(instanceConfigurations.key, keys.map(item => item.key)), isNull(instanceConfigurations.deletedAt)))
    : []
  const byKey = new Map(rows.map(row => [row.key, row]))
  return Promise.all(
    keys.map(async item => {
      const row = byKey.get(item.key)
      if (!row) return item.default
      return row.isEncrypted ? decryptData(row.value, env.INSTANCE_ENCRYPTION_KEY as string | undefined) : row.value
    })
  )
}

/**
 * Upstream `get_configuration_value`: a stored instance configuration (decrypted when encrypted) wins over the
 * environment variable. A blank or undecryptable row falls back to the environment value.
 */
export async function getConfigurationValues<K extends string>(
  db: LancityDb,
  env: InfraEnv,
  keys: readonly K[]
): Promise<Record<K, string | undefined>> {
  const values = await getConfigurationValue(
    db,
    keys.map(key => ({ key, default: undefined })),
    env as Record<string, unknown>
  )
  const result = {} as Record<K, string | undefined>
  keys.forEach((key, index) => {
    const fromEnv = env[key]
    result[key] = values[index]?.trim() || (typeof fromEnv === 'string' && fromEnv.trim() ? fromEnv.trim() : undefined)
  })
  return result
}

/** Read keys whose default is the same-named env var, as a record. */
export async function getConfigurationMap(
  db: LancityDb,
  defaults: Record<string, string | undefined>,
  env: Record<string, unknown> = getEnv()
): Promise<Record<string, string | null | undefined>> {
  const keys = Object.keys(defaults)
  const values = await getConfigurationValue(db, keys.map(key => ({ key, default: defaults[key] })), env)
  return Object.fromEntries(keys.map((key, index) => [key, values[index]]))
}

export type EmailConfiguration = {
  host?: string | null
  user?: string | null
  password?: string | null
  port: number
  useTls: boolean
  useSsl: boolean
  from?: string | null
}

const str = (value: unknown) => (typeof value === 'string' ? value : undefined)

/**
 * Upstream `get_email_configuration`: EMAIL_* values from the instance configuration, defaulting to env.
 * Lancity sends through Gmail SMTP (see `sendMail`), so `user`/`password` act as the Gmail account and app password
 * and `host`/`port`/`useTls`/`useSsl` are reported for the admin screen only. Without stored or EMAIL_* values the
 * defaults are what `sendMail` uses with the Gmail env credentials: smtp.gmail.com, 587 with TLS, and MAIL_FROM or the
 * Gmail account as the sender.
 */
export async function getEmailConfiguration(db: LancityDb, env: Record<string, unknown> = getEnv()): Promise<EmailConfiguration> {
  const [host, user, password, port, useTls, useSsl, from] = await getConfigurationValue(
    db,
    [
      { key: 'EMAIL_HOST', default: str(env.EMAIL_HOST) ?? (str(env.GOOGLE_MAIL_USER) ? SMTP_HOST : undefined) },
      { key: 'EMAIL_HOST_USER', default: str(env.EMAIL_HOST_USER) ?? str(env.GOOGLE_MAIL_USER) },
      { key: 'EMAIL_HOST_PASSWORD', default: str(env.EMAIL_HOST_PASSWORD) ?? str(env.GOOGLE_MAIL_PASSWORD) },
      { key: 'EMAIL_PORT', default: str(env.EMAIL_PORT) ?? '587' },
      { key: 'EMAIL_USE_TLS', default: str(env.EMAIL_USE_TLS) ?? '1' },
      { key: 'EMAIL_USE_SSL', default: str(env.EMAIL_USE_SSL) ?? '0' },
      {
        key: 'EMAIL_FROM',
        default: str(env.EMAIL_FROM) ?? str(env.MAIL_FROM) ?? str(env.GOOGLE_MAIL_USER) ?? 'Team Lancity <team@lancity.local>'
      }
    ],
    env
  )
  return { host, user, password, port: Number(port) || 587, useTls: useTls === '1', useSsl: useSsl === '1', from }
}
