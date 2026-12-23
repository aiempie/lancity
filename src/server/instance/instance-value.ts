import { and, inArray, isNull } from 'drizzle-orm'
import { instanceConfigurations } from '@/db/schema/instance'
import { getEnv, type InfraEnv } from '@/server/common/env'
import { decryptData } from '@/server/instance/encryption'
import type { LancityDb } from '@/types/database/schema'
import {
  SMTP_CONFIGURATION_KEYS,
  smtpHostSchema,
  smtpPortSchema,
  type SmtpConfigurationValues,
  type SmtpSettings
} from '@/types/mail/schema'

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
        .select({
          key: instanceConfigurations.key,
          value: instanceConfigurations.value,
          isEncrypted: instanceConfigurations.isEncrypted
        })
        .from(instanceConfigurations)
        .where(
          and(
            inArray(
              instanceConfigurations.key,
              keys.map(item => item.key)
            ),
            isNull(instanceConfigurations.deletedAt)
          )
        )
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
  const values = await getConfigurationValue(
    db,
    keys.map(key => ({ key, default: defaults[key] })),
    env
  )
  return Object.fromEntries(keys.map((key, index) => [key, values[index]]))
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

export function resolveEmailConfiguration(values: SmtpConfigurationValues, env: Record<string, unknown>): SmtpSettings {
  const legacyHost = 'smtp.gmail.com'
  const envHost = text(env.EMAIL_HOST)
  const legacyUser = text(env.GOOGLE_MAIL_USER)
  const legacyPassword = text(env.GOOGLE_MAIL_PASSWORD)
  const storedHost = text(values.EMAIL_HOST)
  // Older versions could save a Gmail account without persisting an SMTP host.
  const hasStoredAccount = Boolean(values.EMAIL_HOST_USER && values.EMAIL_HOST_PASSWORD)
  const host = storedHost || (hasStoredAccount ? legacyHost : envHost || (legacyUser ? legacyHost : ''))
  const sameEnvHost = Boolean(envHost) && host.toLowerCase() === envHost.toLowerCase()
  const legacyGmail = host.toLowerCase() === legacyHost && !envHost
  const defaultUser = sameEnvHost ? text(env.EMAIL_HOST_USER) : legacyGmail ? legacyUser : ''
  const defaultPassword = sameEnvHost ? text(env.EMAIL_HOST_PASSWORD) : legacyGmail ? legacyPassword : ''
  const user = storedHost ? (values.EMAIL_HOST_USER ?? defaultUser) : values.EMAIL_HOST_USER || defaultUser
  const storedPassword = !storedHost && values.EMAIL_HOST_PASSWORD === '' ? undefined : values.EMAIL_HOST_PASSWORD
  const password = storedPassword === undefined && user === defaultUser ? defaultPassword : (storedPassword ?? '')
  const portValue = text(values.EMAIL_PORT) || (sameEnvHost ? text(env.EMAIL_PORT) : '')
  const useSsl = text(values.EMAIL_USE_SSL) || (sameEnvHost ? text(env.EMAIL_USE_SSL) : '')
  const useTls = text(values.EMAIL_USE_TLS) || (sameEnvHost ? text(env.EMAIL_USE_TLS) : '')
  const defaultSecurity = portValue === '465' || (legacyGmail && !portValue) ? 'ssl' : 'tls'
  const security = useSsl === '1' ? 'ssl' : useTls === '1' ? 'tls' : useTls === '0' ? 'none' : defaultSecurity
  const enabled = values.ENABLE_SMTP ?? text(env.ENABLE_SMTP)
  return {
    enabled: enabled ? enabled === '1' : Boolean(host),
    host,
    port: portValue ? Number(portValue) : security === 'ssl' ? 465 : 587,
    security,
    user,
    password,
    from: text(values.EMAIL_FROM) || text(env.EMAIL_FROM) || text(env.MAIL_FROM) || user
  }
}

/** Resolve the active SMTP settings from the instance and the Worker's environment. */
export async function getEmailConfiguration(db: LancityDb, env: Record<string, unknown> = getEnv()) {
  const fields = await getConfigurationValue(
    db,
    SMTP_CONFIGURATION_KEYS.map(key => ({ key })),
    env
  )
  return resolveEmailConfiguration(
    Object.fromEntries(SMTP_CONFIGURATION_KEYS.map((key, index) => [key, fields[index]])),
    env
  )
}

export function isMailConfigured({ enabled, host, port, from, user, password }: SmtpSettings): boolean {
  return (
    enabled &&
    smtpHostSchema.safeParse(host).success &&
    smtpPortSchema.safeParse(port).success &&
    Boolean(from) &&
    Boolean(user) === Boolean(password)
  )
}
