import { createInsertSchema, createSelectSchema } from 'drizzle-zod'
import { z } from 'zod'
import { changelogs, instanceAdmins, instanceConfigurations, instances } from '@/db/schema/instance'
import { jsonValueSchema } from '@/types/database/schema'

export const instanceSchema = createSelectSchema(instances).strict()
export const instanceInsertSchema = createInsertSchema(instances).omit({ id: true }).strict()
export type Instance = z.infer<typeof instanceSchema>
export type InstanceInsert = z.infer<typeof instanceInsertSchema>

const instanceAdminFields = {
  role: () => z.literal([20])
}
export const instanceAdminSchema = createSelectSchema(instanceAdmins, instanceAdminFields).strict()
export const instanceAdminInsertSchema = createInsertSchema(instanceAdmins, instanceAdminFields)
  .omit({ id: true })
  .strict()
export type InstanceAdmin = z.infer<typeof instanceAdminSchema>
export type InstanceAdminInsert = z.infer<typeof instanceAdminInsertSchema>

export const instanceConfigurationSchema = createSelectSchema(instanceConfigurations).strict()
export const instanceConfigurationInsertSchema = createInsertSchema(instanceConfigurations).omit({ id: true }).strict()
export type InstanceConfiguration = z.infer<typeof instanceConfigurationSchema>
export type InstanceConfigurationInsert = z.infer<typeof instanceConfigurationInsertSchema>

const changelogFields = {
  tags: () => jsonValueSchema
}
export const changelogSchema = createSelectSchema(changelogs, changelogFields).strict()
export const changelogInsertSchema = createInsertSchema(changelogs, changelogFields).omit({ id: true }).strict()
export type Changelog = z.infer<typeof changelogSchema>
export type ChangelogInsert = z.infer<typeof changelogInsertSchema>

export const instanceAdminIdSchema = z.coerce.number().int().positive().safe()
export const inviteInstanceAdminSchema = z.object({ email: z.email().max(255).toLowerCase() }).strict()
export const updateInstanceInputSchema = z
  .object({
    instanceName: z.string().trim().min(1).max(255).optional()
  })
  .strict()
  .refine(input => Object.keys(input).length > 0)
export const updateInstanceConfigurationSchema = z
  .object({
    DISABLE_WORKSPACE_CREATION: z.literal(['0', '1'])
  })
  .strict()
export type UpdateInstanceInput = z.infer<typeof updateInstanceInputSchema>

/** Pages of the instance admin console, in sidebar order (upstream `apps/admin` sidebar). */
export const ADMIN_SETTINGS_TABS = ['general', 'email', 'workspace', 'authentication', 'ai', 'image'] as const
export type AdminSettingsTab = (typeof ADMIN_SETTINGS_TABS)[number]

/** Admin sign-in form. Messages are `errors.*` keys; the server checks the same fields again. */
export const adminLoginSchema = z.object({
  email: z.string('invalidEmail').trim().toLowerCase().pipe(z.email('invalidEmail').max(255, 'invalidEmail')),
  password: z.string('requiredPassword').min(1, 'requiredPassword').max(128, 'longPassword')
})
export type AdminLoginFormValues = z.infer<typeof adminLoginSchema>

/** The signed-in instance admin, shown in the admin sidebar. */
export type AdminSidebarUser = { name: string; email: string; image: string | null }

/**
 * General page of the admin console (upstream `apps/admin` general form): the fields an admin can change. Upstream's
 * telemetry switch and instance ID are left out of the page; the backend still stores and uses both.
 */
export const adminGeneralFormSchema = z
  .object({
    instanceName: z.string().trim().min(1).max(255)
  })
  .strict()
export type AdminGeneralFormValues = z.infer<typeof adminGeneralFormSchema>

/** What the General page shows; the admin email is read-only. */
export type AdminGeneralSettings = AdminGeneralFormValues & { adminEmail: string }

/** OAuth providers the Authentication page configures, in upstream's order. */
export const ADMIN_OAUTH_PROVIDERS = ['google', 'github', 'gitlab', 'gitea'] as const
export type AdminOauthProvider = (typeof ADMIN_OAUTH_PROVIDERS)[number]
export const adminOauthProviderSchema = z.enum(ADMIN_OAUTH_PROVIDERS)

/** Configuration keys the admin console may write; `updateInstanceConfiguration` accepts more for the API. */
export const ADMIN_CONFIGURATION_KEYS = [
  'ENABLE_SIGNUP',
  'ENABLE_EMAIL_PASSWORD',
  'ENABLE_MAGIC_LINK_LOGIN',
  'DISABLE_WORKSPACE_CREATION',
  'IS_GOOGLE_ENABLED',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'ENABLE_GOOGLE_SYNC',
  'IS_GITHUB_ENABLED',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_ORGANIZATION_ID',
  'ENABLE_GITHUB_SYNC',
  'IS_GITLAB_ENABLED',
  'GITLAB_HOST',
  'GITLAB_CLIENT_ID',
  'GITLAB_CLIENT_SECRET',
  'ENABLE_GITLAB_SYNC',
  'IS_GITEA_ENABLED',
  'GITEA_HOST',
  'GITEA_CLIENT_ID',
  'GITEA_CLIENT_SECRET',
  'ENABLE_GITEA_SYNC',
  'ENABLE_SMTP',
  'EMAIL_HOST',
  'EMAIL_HOST_USER',
  'EMAIL_HOST_PASSWORD',
  'EMAIL_PORT',
  'EMAIL_FROM',
  'EMAIL_USE_TLS',
  'EMAIL_USE_SSL',
  'LLM_API_KEY',
  'LLM_PROVIDER',
  'LLM_MODEL',
  'UNSPLASH_ACCESS_KEY'
] as const
export type AdminConfigurationKey = (typeof ADMIN_CONFIGURATION_KEYS)[number]
export const adminConfigurationValuesSchema = z
  .partialRecord(z.enum(ADMIN_CONFIGURATION_KEYS), z.string().trim().max(10_000))
  .refine(values => Object.keys(values).length > 0)
export type AdminConfigurationValues = z.infer<typeof adminConfigurationValuesSchema>

/** Sign-in methods on the Authentication page; at least one of them has to stay on. */
export const ADMIN_AUTH_METHOD_KEYS = [
  'ENABLE_MAGIC_LINK_LOGIN',
  'ENABLE_EMAIL_PASSWORD',
  'IS_GOOGLE_ENABLED',
  'IS_GITHUB_ENABLED',
  'IS_GITLAB_ENABLED',
  'IS_GITEA_ENABLED'
] as const
export type AdminAuthMethodKey = (typeof ADMIN_AUTH_METHOD_KEYS)[number]
export const adminAuthToggleSchema = z
  .object({ key: z.enum([...ADMIN_AUTH_METHOD_KEYS, 'ENABLE_SIGNUP']), enabled: z.boolean() })
  .strict()

/** Email page. Stored secrets never reach the browser; `passwordSet` only says one exists. */
export type AdminEmailSecurity = 'tls' | 'ssl' | 'none'
export type AdminEmailSettings = {
  enabled: boolean
  host: string
  port: string
  from: string
  user: string
  passwordSet: boolean
  security: AdminEmailSecurity
}
export const adminTestEmailSchema = z.object({ email: z.email('invalidEmail').max(255, 'invalidEmail') }).strict()

/** One OAuth provider on the Authentication pages. `configured`: client ID and secret (and host for Gitea) exist. */
export type AdminProviderSettings = {
  enabled: boolean
  configured: boolean
  clientId: string
  secretSet: boolean
  host: string
  organizationId: string
  sync: boolean
}
export type AdminAuthSettings = {
  signupEnabled: boolean
  passwordEnabled: boolean
  magicEnabled: boolean
  smtpConfigured: boolean
  providers: Record<AdminOauthProvider, AdminProviderSettings>
}
/** Provider detail page: the settings plus the URLs to paste into the provider's OAuth app. */
export type AdminProviderPage = AdminProviderSettings & { originUrl: string; callbackUrl: string }

/** AI page: provider and model come from `SUPPORTED_PROVIDERS`, which `getLlmConfig` checks. */
export type AdminLlmProvider = { value: string; label: string; models: string[]; defaultModel: string }
export type AdminAiSettings = { provider: string; model: string; apiKeySet: boolean; providers: AdminLlmProvider[] }

export type AdminImageSettings = { accessKeySet: boolean }

/** Workspaces page: one page of the instance's workspaces (10 per page, upstream's size). */
export type AdminWorkspaceRow = {
  id: number
  name: string
  slug: string
  ownerName: string
  ownerEmail: string
  totalProjects: number
  totalMembers: number
  createdAt: string
}
export type AdminWorkspacesPage = {
  rows: AdminWorkspaceRow[]
  total: number
  page: number
  pageCount: number
  search: string
  creationDisabled: boolean
}
export const adminWorkspaceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
  search: z.string().trim().max(255).catch('')
})
