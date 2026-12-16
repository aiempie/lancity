import 'server-only'

import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'
import { getDb } from '@/db/client'
import { getActor } from '@/lib/auth/server-session'
import { ServiceError } from '@/server/common/errors'
import { getCurrentUser, retrieveUserSettings } from '@/server/identity/service'
import { loadAdminMe, queryInstanceAdmins } from '@/server/instance/admin'
import { currentInstance, findInstanceAdmin } from '@/server/instance/permissions'
import { instanceDisplayName, workspaceCreationDisabled } from '@/server/instance/service'
import { getConfigurationValue, getConfigurationValues, getEmailConfiguration } from '@/server/instance/instance-value'
import { toInstanceWorkspaceResponse } from '@/server/instance/presenters'
import { queryInstanceWorkspaces } from '@/server/instance/workspace'
import { loadAuthSettings, type OauthProviderSettings } from '@/server/identity/settings'
import { getEnv } from '@/server/common/env'
import {
  getProvider,
  listAgents,
  listModelOptions,
  listModels,
  listProviders,
  listSkills,
  usageSummary
} from '@/server/ai/admin'
import { aiFunctionViews } from '@/server/ai/functions'
import { getChat, listChats } from '@/server/ai/chat'
import { agentMcpEditors, customMcpEnabled, getMcpServer, listMcpServers, workspaceMcpEditors } from '@/server/ai/mcp'
import { getMemberAiOptions, workspaceHasAi } from '@/server/ai/member'
import { sharedDocument, workspaceShares } from '@/server/ai/shares'
import { aiIdSchema, aiUsageQuerySchema } from '@/types/ai/schema'
import { listProjectMembers } from '@/server/project/member'
import { projectMemberIds } from '@/server/project/queries'
import { getProject, listProjects } from '@/server/project/service'
import { listLabels } from '@/server/issue/label'
import { getWorkspaceStates, listStates } from '@/server/issue/state'
import { listWorkspaceMembers } from '@/server/workspace/member'
import { getPage, listLinkablePages, listPageBacklinks, listPages } from '@/server/page/service'
import { getWorkspace, listWorkspaces } from '@/server/workspace/service'
import { getStickyCompactType, getWorkspaceUserActivity } from '@/server/workspace/user'
import { getNoteVault } from '@/server/vault/service'
import type { PageListItem } from '@/types/content/schema'
import {
  adminWorkspaceQuerySchema,
  type AdminAuthSettings,
  type AdminEmailSettings,
  type AdminGeneralSettings,
  type AdminImageSettings,
  type AdminOauthProvider,
  type AdminProviderPage,
  type AdminProviderSettings,
  type AdminWorkspacesPage
} from '@/types/instance/schema'
import { idParamSchema } from '@/types/common/schema'
import { getProjectUserDisplayProperty } from '@/server/issue/properties'
import { listIssuesPaginated } from '@/server/issue/list'
import { listIssueComments } from '@/server/issue/comment'
import { listIssueHistory } from '@/server/issue/activity'
import { listArchivedCycles } from '@/server/cycle/archive'
import {
  getCycleAnalytics,
  getCycleProgress,
  getCycleUserProperties,
  listCycles,
  retrieveCycle
} from '@/server/cycle/service'
import { projectUsesPoints as cycleProjectUsesPoints } from '@/server/cycle/queries'
import { listEstimates } from '@/server/estimate/service'
import { getIntakeIssue, listIntakeIssues } from '@/server/intake/issue'
import { getSlackConnection } from '@/server/notification/channels'
import { listNotificationItems, unreadNotificationCounts } from '@/server/notification/service'
import { notificationListQuerySchema } from '@/types/notification/schema'
import { listStickies } from '@/server/sticky/service'
import { getWorkspaceHomePreference } from '@/server/workspace/home'
import { listQuickLinks } from '@/server/workspace/quick-link'
import { createRecentVisit, listUserRecentVisits } from '@/server/workspace/recent-visit'
import { getAdvanceAnalytics, getAdvanceAnalyticsChart, getAdvanceAnalyticsStats } from '@/server/analytics/advance'
import {
  getProjectAdvanceAnalytics,
  getProjectAdvanceAnalyticsChart,
  getProjectAdvanceAnalyticsStats
} from '@/server/analytics/project-analytics'
import { monthsInDuration, toChartPoints } from '@/lib/analytics/chart'
import { listWorkspaceInvitations } from '@/server/workspace/invite'
import { listExports } from '@/server/export/service'
import { listApiTokens } from '@/server/integration/api'
import { listWebhooks } from '@/server/webhook/service'
import { getView, listProjectViews, listViews, listWorkspaceViewIssues } from '@/server/view/service'
import { listArchivedModules } from '@/server/module/archive'
import { getModuleUserProperties } from '@/server/module/user-properties'
import { getModuleDetail, listModules } from '@/server/module/service'
import { listIssueAttachments } from '@/server/issue/attachment'
import { listIssueLinks } from '@/server/issue/link'
import { listIssueReactions } from '@/server/issue/reaction'
import { listDescriptionVersionsPage } from '@/server/issue/version'
import { getIssueVotes } from '@/server/issue/vote'
import { listIssueRelations } from '@/server/issue/relation'
import { getSubIssues } from '@/server/issue/sub-issue'
import { retrieveIssueDetail } from '@/server/issue/list'
import { sql } from 'drizzle-orm'
import {
  issueViewSettingsSchema,
  workItemIdentifierSchema,
  type CycleView,
  type ModuleLinkItem,
  type ModuleView,
  type ProgressAnalytics,
  type ProgressBreakdownRow,
  type ProgressStats,
  STATE_GROUPS,
  type StateGroup,
  INTAKE_TAB_STATUSES,
  type IntakeDetail,
  type IntakeItem,
  type IntakeTab,
  type NotificationFilters,
  type NotificationItem,
  HOME_WIDGETS,
  STICKY_COLORS,
  type HomeWidget,
  type HomeWidgetPreference,
  type QuickLinkItem,
  type RecentVisitItem,
  type StickyColor,
  type StickyItem,
  type AnalyticsFilters,
  type AnalyticsStatsRow,
  type WorkItemCounts,
  type WorkspaceGeneral,
  type WorkspaceInvitationRow,
  type WorkspaceMemberRow,
  type ApiTokenItem,
  type ExportItem,
  type WebhookItem,
  type SavedViewItem,
  type WorkspaceIssueRow,
  type EstimateView,
  type IssueActivityView,
  type IssueActor,
  type IssueCommentView,
  type IssueDetailData,
  type IssueRow,
  type LabelOption,
  type MemberOption,
  type StateOption
} from '@/types/issue/schema'
import { EUserRole } from '@/types/permission/schema'
import type { ProjectCardData } from '@/types/project/schema'
import type { MyWorkActivity } from '@/types/workspace/schema'

/**
 * Loaders of the web app. Pages and layouts call them instead of the services so that one request reads each
 * record once (React `cache`) and every failure the user may cause (unknown slug, id, no access) becomes a 404.
 */

/** Rethrow anything that is not an expected service failure; turn the rest into the not-found page. */
export function notFoundOnServiceError(error: unknown): never {
  if (error instanceof ServiceError && [400, 403, 404].includes(error.status)) notFound()
  throw error
}

/** The signed-in actor or `null`, from one Better Auth session lookup per request. */
export const loadSessionActor = cache(async () => getActor().catch(() => null))

export const requireWebActor = cache(async () => {
  const actor = await loadSessionActor()
  if (!actor) redirect(linkto.login)
  return actor
})

export const loadCurrentUser = cache(async () => getCurrentUser(await requireWebActor()))

/** The instance row, read once per request and shared by the instance loaders below. */
export const loadCurrentInstance = cache(async () => currentInstance(getDb()))

/**
 * Instance admin access of the current session, checked once per request: the actor, instance and admin row, or
 * `null` when signed out, the instance is missing or the user is not an instance admin.
 */
const loadInstanceAdminAccess = cache(async () => {
  const [actor, instance] = await Promise.all([loadSessionActor(), loadCurrentInstance()])
  if (!actor || !instance) return null
  const admin = await findInstanceAdmin(getDb(), instance, actor)
  return admin ? { actor, instance, admin } : null
})

/** Instance admin access for console pages; anyone else goes to the admin sign-in page. */
const requireInstanceAdminAccess = cache(async () => {
  const access = await loadInstanceAdminAccess()
  if (!access) redirect(linkto.adminLogin)
  return access
})

/** The signed-in instance admin for the admin console sidebar. */
export const loadInstanceAdmin = cache(async () => {
  const { actor } = await requireInstanceAdminAccess()
  return loadAdminMe(getDb(), actor.userId)
})

/** Instance details for the admin General page. */
export const loadInstanceGeneral = cache(async (): Promise<AdminGeneralSettings> => {
  const { instance } = await requireInstanceAdminAccess()
  const [admin] = await queryInstanceAdmins(getDb(), instance.id)
  return { instanceName: instance.instanceName, adminEmail: admin?.email ?? '' }
})

/** Email page: stored SMTP settings (env values as defaults), without the password itself. */
export const loadAdminEmailSettings = cache(async (): Promise<AdminEmailSettings> => {
  await requireInstanceAdminAccess()
  const db = getDb()
  const env = getEnv() as Record<string, unknown>
  const [config, [enableSmtp]] = await Promise.all([
    getEmailConfiguration(db, env),
    getConfigurationValue(
      db,
      [{ key: 'ENABLE_SMTP', default: typeof env.ENABLE_SMTP === 'string' ? env.ENABLE_SMTP : undefined }],
      env
    )
  ])
  return {
    enabled: enableSmtp === '1',
    host: config.host ?? '',
    port: String(config.port),
    from: config.from ?? '',
    user: config.user ?? '',
    passwordSet: Boolean(config.password),
    security: config.useSsl ? 'ssl' : config.useTls ? 'tls' : 'none'
  }
})

/** Authentication pages: sign-up and sign-in methods as they apply now (stored values, then env). No secrets. */
export const loadAdminAuthSettings = cache(async (): Promise<AdminAuthSettings> => {
  await requireInstanceAdminAccess()
  const settings = await loadAuthSettings(getDb())
  const provider = (item: OauthProviderSettings, needsHost: boolean): AdminProviderSettings => ({
    enabled: item.enabled,
    configured: Boolean(item.clientId && item.clientSecret && (!needsHost || item.host)),
    clientId: item.clientId ?? '',
    secretSet: Boolean(item.clientSecret),
    host: item.host ?? '',
    organizationId: item.organizationId ?? '',
    sync: item.sync
  })
  return {
    signupEnabled: settings.signupEnabled,
    passwordEnabled: settings.emailPasswordEnabled,
    magicEnabled: settings.magicLinkEnabled,
    smtpConfigured: settings.smtpConfigured,
    providers: {
      google: provider(settings.google, false),
      github: provider(settings.github, false),
      gitlab: provider(settings.gitlab, true),
      gitea: provider(settings.gitea, true)
    }
  }
})

/**
 * One OAuth provider's page, with the URLs its OAuth app needs. Better Auth serves the callbacks under `/api/auth`:
 * `/callback/:provider` for the built-in providers and `/oauth2/callback/gitea` for the generic one.
 */
export async function loadAdminProviderPage(provider: AdminOauthProvider): Promise<AdminProviderPage> {
  const settings = await loadAdminAuthSettings()
  const originUrl = String(getEnv().BETTER_AUTH_URL ?? '').replace(/\/+$/, '')
  const callbackPath = provider === 'gitea' ? `/oauth2/callback/${provider}` : `/callback/${provider}`
  return { ...settings.providers[provider], originUrl, callbackUrl: `${originUrl}${linkto.authApi}${callbackPath}` }
}

/** AI providers page: every provider with its masked key and model count. */
export const loadAdminAiProviders = cache(async () => {
  await requireInstanceAdminAccess()
  return listProviders(getDb())
})

/** One provider's page: the provider and its models with prices. Unknown ids show the not-found page. */
export const loadAdminAiProvider = cache(async (rawId: string) => {
  await requireInstanceAdminAccess()
  const id = idParamSchema.safeParse(rawId)
  if (!id.success) notFound()
  const db = getDb()
  const provider = await getProvider(db, id.data).catch(notFoundOnServiceError)
  return { provider, models: await listModels(db, id.data) }
})

/** AI agents page. */
export const loadAdminAiAgents = cache(async () => {
  await requireInstanceAdminAccess()
  return listAgents(getDb())
})

/** One agent's page (`new` for the create form), with every model, skill, MCP server and function it may use. */
export const loadAdminAiAgent = cache(async (rawId: string) => {
  await requireInstanceAdminAccess()
  const db = getDb()
  const [modelOptions, skills, mcpServers] = await Promise.all([
    listModelOptions(db),
    listSkills(db),
    listMcpServers(db)
  ])
  const options = { modelOptions, skills, mcpServers, functions: aiFunctionViews() }
  if (rawId === 'new') return { agent: null, mcpEditors: [], ...options }
  const id = idParamSchema.safeParse(rawId)
  if (!id.success) notFound()
  const agent = (await listAgents(db)).find(item => item.id === id.data)
  if (!agent) notFound()
  return { agent, mcpEditors: await agentMcpEditors(db, agent.id), ...options }
})

/** Skills page. */
export const loadAdminAiSkills = cache(async () => {
  await requireInstanceAdminAccess()
  return listSkills(getDb())
})

/** MCP servers page. */
export const loadAdminAiMcpServers = cache(async () => {
  await requireInstanceAdminAccess()
  const db = getDb()
  const [servers, customEnabled] = await Promise.all([listMcpServers(db), customMcpEnabled(db)])
  return { servers, customEnabled }
})

/** One MCP server's page (`new` for the create form), with its default values. */
export const loadAdminAiMcpServer = cache(async (rawId: string) => {
  await requireInstanceAdminAccess()
  if (rawId === 'new') return null
  const id = idParamSchema.safeParse(rawId)
  if (!id.success) notFound()
  return getMcpServer(getDb(), id.data).catch(notFoundOnServiceError)
})

/** Workspace settings, AI tab: MCP settings the workspace's admins fill in for the workspace. */
export async function loadWorkspaceAiSettings(slug: string) {
  const { workspace } = await loadWorkspaceSettings(slug, EUserRole.ADMIN)
  return workspaceMcpEditors(getDb(), workspace.id)
}

/** What the member can pick for AI in the workspace; no agents means AI is off there. */
export const loadMemberAiOptions = cache(async (slug: string) =>
  getMemberAiOptions(getDb(), await requireWebActor(), slug)
)

/** Whether AI features show in the workspace (it has a usable agent). */
export const loadWorkspaceAiEnabled = cache(async (slug: string) => {
  const { workspace } = await loadWorkspace(slug)
  return workspaceHasAi(getDb(), workspace.id)
})

/** Projects the member has joined, for the chat's project picker and history groups. */
export const loadAiChatProjects = cache(async (slug: string) =>
  (await loadProjects(slug))
    .filter(project => project.memberRole !== null)
    .map(project => ({ id: project.id, name: project.name, identifier: project.identifier }))
)

/** The member's chats in the workspace, newest first. */
export const loadAiChats = cache(async (slug: string) => listChats(getDb(), await requireWebActor(), slug))

/** One of the member's chats with its messages, or 404. */
export async function loadAiChat(slug: string, rawChatId: string) {
  const chatId = aiIdSchema.safeParse(rawChatId)
  if (!chatId.success) notFound()
  return getChat(getDb(), await requireWebActor(), slug, chatId.data).catch(notFoundOnServiceError)
}

/** Every document link of the workspace, for its admins (settings). */
export async function loadWorkspaceShares(slug: string) {
  await loadWorkspaceSettings(slug, EUserRole.ADMIN)
  return workspaceShares(getDb(), await requireWebActor(), slug)
}

/** Workspace settings, notifications: the Slack connection, for workspace admins. */
export async function loadWorkspaceSlack(slug: string) {
  await loadWorkspaceSettings(slug, EUserRole.ADMIN)
  return getSlackConnection(getDb(), await requireWebActor(), slug)
}

/** The document behind a link, for whoever opens it (signed in or not). */
export const loadSharedDocument = cache(async (token: string) =>
  sharedDocument(getDb(), await loadSessionActor(), token)
)

/** AI usage page: spend per workspace and agent in a month (`YYYY-MM`, this month by default). */
export async function loadAdminAiUsage(raw: { period?: unknown }) {
  await requireInstanceAdminAccess()
  const { period } = aiUsageQuerySchema.parse({ period: raw.period })
  return { period, rows: await usageSummary(getDb(), period) }
}

/** Images page: whether an Unsplash access key exists. */
export const loadAdminImageSettings = cache(async (): Promise<AdminImageSettings> => {
  await requireInstanceAdminAccess()
  const values = await getConfigurationValues(getDb(), getEnv(), ['UNSPLASH_ACCESS_KEY'] as const)
  return { accessKeySet: Boolean(values.UNSPLASH_ACCESS_KEY) }
})

/** Upstream's page size for the instance workspace list. */
const ADMIN_WORKSPACES_PER_PAGE = 10

/** Workspaces page: one page of every workspace on the instance, and the workspace creation policy. */
export async function loadAdminWorkspaces(raw: { page?: unknown; search?: unknown }): Promise<AdminWorkspacesPage> {
  await requireInstanceAdminAccess()
  const { page, search } = adminWorkspaceQuerySchema.parse(raw)
  const db = getDb()
  const query = new URLSearchParams({
    per_page: String(ADMIN_WORKSPACES_PER_PAGE),
    cursor: `${ADMIN_WORKSPACES_PER_PAGE}:${page - 1}:0`
  })
  if (search) query.set('search', search)
  const [body, creationDisabled] = await Promise.all([
    queryInstanceWorkspaces(db, query),
    workspaceCreationDisabled(db)
  ])
  const results = body.results as ReturnType<typeof toInstanceWorkspaceResponse>[]
  return {
    rows: results.map(row => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      ownerName: row.owner.display_name ?? '',
      ownerEmail: row.owner.email ?? '',
      totalProjects: Number(row.total_projects),
      totalMembers: Number(row.total_members),
      createdAt: new Date(row.created_at).toISOString()
    })),
    total: body.total_results,
    page,
    pageCount: Math.max(1, Math.ceil(body.total_results / ADMIN_WORKSPACES_PER_PAGE)),
    search,
    creationDisabled
  }
}

/** The instance name for the logo and greetings; public, so it works on the sign-in pages. */
export const loadInstanceName = cache(async () => instanceDisplayName(await loadCurrentInstance()))

/** Whether the current session belongs to an instance admin; the admin sign-in page sends them to the console. */
export async function hasInstanceAdminSession() {
  return Boolean(await loadInstanceAdminAccess())
}

/** Where `/` sends a signed-in user: the last workspace, another workspace, pending invitations or onboarding. */
export async function resolveHomePath() {
  const settings = await retrieveUserSettings(await requireWebActor())
  const slug = settings.workspace.last_workspace_slug ?? settings.workspace.fallback_workspace_slug
  if (slug) return linkto.workspace(slug)
  return settings.workspace.invites ? linkto.invitations : linkto.createWorkspace
}

export const loadWorkspaces = cache(async () => listWorkspaces(getDb(), await requireWebActor()))

export const loadWorkspace = cache(async (slug: string) => {
  const actor = await requireWebActor()
  const { workspace, membership } = await getWorkspace(getDb(), actor, slug).catch(notFoundOnServiceError)
  return { actor, workspace, role: membership.role }
})

/** Projects of the workspace the user can see, joined or not, archived excluded. */
export const loadProjects = cache(async (slug: string) => {
  const { actor } = await loadWorkspace(slug)
  return listProjects(getDb(), actor, slug)
})

export type WebProject = Awaited<ReturnType<typeof loadProjects>>[number]

/**
 * A project the user is a member of. `rawProjectId` comes from the URL, so it is parsed here. A public project the
 * user has not joined returns `joined: false` so the page can offer to join, like upstream.
 */
export const loadProject = cache(async (slug: string, rawProjectId: string) => {
  const projectId = idParamSchema.safeParse(rawProjectId)
  if (!projectId.success) notFound()
  const { actor, workspace, role } = await loadWorkspace(slug)
  try {
    const project = await getProject(getDb(), actor, slug, projectId.data)
    return { actor, workspace, workspaceRole: role, project, joined: true as const }
  } catch (error) {
    if (error instanceof ServiceError && error.code === 'NOT_PROJECT_MEMBER') {
      const project = (await loadProjects(slug)).find(item => item.id === projectId.data)
      if (project) return { actor, workspace, workspaceRole: role, project, joined: false as const }
    }
    notFoundOnServiceError(error)
  }
})

/** A project the user has joined; others get the not-found page. */
export async function loadJoinedProject(slug: string, rawProjectId: string) {
  const context = await loadProject(slug, rawProjectId)
  if (!context.joined) notFound()
  return context
}

export const loadProjectStates = cache(async (slug: string, projectId: number) =>
  listStates(getDb(), await requireWebActor(), slug, projectId)
)

export const loadProjectLabels = cache(async (slug: string, projectId: number) =>
  listLabels(getDb(), await requireWebActor(), slug, projectId)
)

export const loadProjectMembers = cache(async (slug: string, projectId: number) =>
  listProjectMembers(getDb(), await requireWebActor(), slug, projectId)
)

/** Project cards of the projects page, with member counts. `archived` lists archived projects instead. */
export async function loadProjectCards(slug: string, archived = false): Promise<ProjectCardData[]> {
  const { actor, workspace } = await loadWorkspace(slug)
  const rows = archived
    ? (await listProjects(getDb(), actor, slug, { includeArchived: true })).filter(row => row.archivedAt)
    : await loadProjects(slug)
  const members = await projectMemberIds(
    getDb(),
    workspace.id,
    rows.map(row => row.id)
  )
  const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString())
  return rows.map(row => ({
    id: row.id,
    name: row.name,
    identifier: row.identifier,
    description: row.description ?? '',
    network: row.network,
    logoProps: row.logoProps,
    coverImageUrl: row.coverImage,
    isFavorite: Boolean(row.isFavorite),
    memberRole: row.memberRole,
    totalMembers: members.get(row.id)?.length ?? 0,
    createdAt: iso(row.createdAt)!,
    archivedAt: iso(row.archivedAt)
  }))
}

/** States, labels and members of a project in the shape of the issue pickers. */
export const loadProjectOptions = cache(async (slug: string, projectId: number) => {
  const [states, labels, members] = await Promise.all([
    loadProjectStates(slug, projectId),
    loadProjectLabels(slug, projectId),
    loadProjectMembers(slug, projectId)
  ])
  return {
    states: states
      .map((state): StateOption => ({
        id: state.id,
        name: state.name,
        color: state.color,
        group: state.group as StateOption['group'],
        default: Boolean(state.default),
        description: state.description,
        sequence: state.sequence
      }))
      .sort((a, b) => a.sequence - b.sequence),
    labels: labels
      .map((label): LabelOption => ({
        id: label.id,
        name: label.name,
        color: label.color || '#5C5C5C',
        parentId: label.parentId,
        sortOrder: label.sortOrder
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder),
    members: members.flatMap((member): (MemberOption & { role: number; rowId: number })[] =>
      member.memberId === null
        ? []
        : [
            {
              id: member.memberId,
              rowId: member.id,
              role: member.role,
              name: member.name,
              email: member.email ?? '',
              image: member.image
            }
          ]
    )
  }
})

/** Active members of the workspace. The service also returns removed members (`isActive: false`). */
export const loadWorkspaceMembers = cache(async (slug: string) =>
  (await listWorkspaceMembers(getDb(), await requireWebActor(), slug)).filter(
    row => !('isActive' in row) || row.isActive !== false
  )
)

const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0))
const ids = (value: unknown) => (Array.isArray(value) ? value.map(Number).filter(Number.isInteger) : [])
const text = (value: unknown) => (typeof value === 'string' ? value : null)
const iso = (value: unknown) => (value == null ? null : new Date(value as string | number | Date).toISOString())

/** An issue of the list or detail API (camelCase keys) in the shape of the layouts. */
function toIssueRow(row: Record<string, unknown>): IssueRow {
  return {
    id: num(row.id),
    sequenceId: num(row.sequenceId),
    name: String(row.name ?? ''),
    stateId: row.stateId == null ? null : num(row.stateId),
    priority: (text(row.priority) ?? 'none') as IssueRow['priority'],
    assigneeIds: ids(row.assigneeIds),
    labelIds: ids(row.labelIds),
    startDate: text(row.startDate),
    targetDate: text(row.targetDate),
    parentId: row.parentId == null ? null : num(row.parentId),
    cycleId: row.cycleId == null ? null : num(row.cycleId),
    moduleIds: ids(row.moduleIds),
    // The list API names it `estimatePoint`, the detail API `estimatePointId`.
    estimatePointId:
      (row.estimatePointId ?? row.estimatePoint) == null ? null : num(row.estimatePointId ?? row.estimatePoint),
    sortOrder: num(row.sortOrder),
    createdBy: row.createdBy == null ? (row.createdById == null ? null : num(row.createdById)) : num(row.createdBy),
    createdAt: iso(row.createdAt)!,
    updatedAt: iso(row.updatedAt)!,
    completedAt: iso(row.completedAt),
    subIssuesCount: num(row.subIssuesCount),
    linkCount: num(row.linkCount),
    attachmentCount: num(row.attachmentCount)
  }
}

const PAGE = 1000

/** Every live issue of the project in the shape of the layouts. Reads pages of 1000 until the last one. */
export const loadProjectIssues = cache(async (slug: string, projectId: number): Promise<IssueRow[]> => {
  const actor = await requireWebActor()
  const rows: Record<string, unknown>[] = []
  for (let page = 0; ; page++) {
    const body = await listIssuesPaginated(getDb(), actor, slug, projectId, {
      per_page: String(PAGE),
      cursor: `${PAGE}:${page}:0`
    })
    rows.push(...(body.results as Record<string, unknown>[]))
    if (!body.next_page_results) break
  }
  return rows.map(toIssueRow)
})

/** The user's layout, grouping, ordering, filters and visible properties for the project, with upstream's defaults. */
export const loadIssueView = cache(async (slug: string, projectId: number) => {
  const row = await getProjectUserDisplayProperty(getDb(), await requireWebActor(), slug, projectId)
  return issueViewSettingsSchema.parse({
    displayFilters: row.displayFilters,
    displayProperties: row.displayProperties,
    filters: row.filters
  })
})

function toActor(value: unknown): IssueActor | null {
  const actor = value as { id?: number | null; name?: string | null; image?: string | null } | null
  return actor?.id ? { id: actor.id, name: actor.name ?? '', image: actor.image ?? null } : null
}

/** The issue with its sub-issues, comments and history, for the detail page and the peek view. */
export const loadIssueDetail = cache(
  async (slug: string, projectId: number, issueId: number): Promise<IssueDetailData> => {
    const actor = await requireWebActor()
    const db = getDb()
    const row = await retrieveIssueDetail(db, actor, slug, projectId, sql`issues.id = ${issueId}`).catch(
      notFoundOnServiceError
    )
    // Attachments are hidden from guests (upstream `hideFromGuest`); their section stays empty.
    const hiddenFromGuest = (error: unknown) => {
      if (error instanceof ServiceError && [403, 404].includes(error.status)) return []
      throw error
    }
    const [sub, comments, history, relations, links, attachments, reactions, votes, versions, projects] =
      await Promise.all([
        getSubIssues(db, actor, slug, projectId, issueId),
        listIssueComments(db, actor, slug, projectId, issueId),
        // Property changes only; comments come from their own list.
        listIssueHistory(db, actor, slug, projectId, issueId, { activity_type: 'issue-property' }),
        listIssueRelations(db, actor, slug, projectId, issueId),
        listIssueLinks(db, actor, slug, projectId, issueId),
        listIssueAttachments(db, actor, slug, projectId, issueId).catch(hiddenFromGuest),
        listIssueReactions(db, actor, slug, projectId, issueId),
        getIssueVotes(db, actor, slug, projectId, issueId),
        listDescriptionVersionsPage(db, actor, slug, projectId, issueId, { per_page: '50' }),
        loadProjects(slug)
      ])
    const identifierOf = new Map(projects.map(project => [project.id, project.identifier]))
    return {
      issue: {
        ...toIssueRow(row),
        projectId,
        descriptionHtml: text(row.descriptionHtml) ?? '<p></p>',
        archivedAt: iso(row.archivedAt)
      },
      subIssues: (sub.subIssues as Record<string, unknown>[]).map(toIssueRow),
      comments: comments.map((comment): IssueCommentView => ({
        id: comment.id,
        html: comment.commentHtml ?? '<p></p>',
        actor: toActor(comment.actorDetail),
        createdAt: iso(comment.createdAt)!,
        editedAt: iso(comment.editedAt),
        reactions: comment.commentReactions.map(item => ({ code: item.reaction, actorId: num(item.actorId) }))
      })),
      activity: (history as Record<string, unknown>[]).map((entry): IssueActivityView => ({
        id: num(entry.id),
        verb: String(entry.verb ?? ''),
        field: text(entry.field),
        oldValue: text(entry.oldValue),
        newValue: text(entry.newValue),
        oldIdentifier: entry.oldIdentifier == null ? null : num(entry.oldIdentifier),
        newIdentifier: entry.newIdentifier == null ? null : num(entry.newIdentifier),
        actor: toActor(entry.actorDetail),
        createdAt: iso(entry.createdAt)!
      })),
      relations: Object.entries(relations).flatMap(([kind, items]) =>
        items.map(item => ({
          kind,
          issue: {
            id: item.id,
            sequenceId: item.sequence_id,
            name: item.name,
            projectId: item.project_id,
            projectIdentifier: identifierOf.get(item.project_id) ?? '',
            stateId: item.state_id
          }
        }))
      ),
      links: links.map(link => ({ id: link.id, title: link.title, url: link.url, createdAt: iso(link.createdAt)! })),
      attachments: (attachments as Awaited<ReturnType<typeof listIssueAttachments>>).map(asset => {
        const attributes = (asset.attributes ?? {}) as { name?: string; type?: string; size?: number }
        return {
          id: asset.id,
          name: attributes.name ?? '',
          type: attributes.type ?? '',
          size: num(attributes.size ?? asset.size),
          createdBy: asset.createdById,
          createdAt: iso(asset.createdAt)!
        }
      }),
      reactions: reactions.map(item => ({ code: item.reaction, actorId: num(item.actorId) })),
      votes: {
        up: num(votes.up),
        down: num(votes.down),
        vote: votes.vote === 1 || votes.vote === -1 ? votes.vote : null
      },
      descriptionVersions: versions.results.map(version => ({
        id: version.id,
        ownedById: version.ownedById,
        savedAt: iso(version.lastSavedAt ?? version.createdAt)!
      })),
      subscribed: Boolean(row.isSubscribed)
    }
  }
)

/** `/:slug/browse/PROJ-12`: resolve the readable id to the project and issue, or show the not-found page. */
export async function loadWorkItem(slug: string, rawIdentifier: string) {
  const parsed = workItemIdentifierSchema.safeParse(decodeURIComponent(rawIdentifier))
  if (!parsed.success) notFound()
  const project = (await loadProjects(slug)).find(
    item => item.identifier.toLowerCase() === parsed.data.projectIdentifier.toLowerCase()
  )
  if (!project) notFound()
  const context = await loadJoinedProject(slug, String(project.id))
  const [row] = await getDb().all<{ id: number }>(
    sql`select id from issues where project_id = ${project.id} and sequence_id = ${parsed.data.sequenceId} and deleted_at is null limit 1`
  )
  if (!row) notFound()
  return { ...context, detail: await loadIssueDetail(slug, project.id, row.id) }
}

function toPageItem(row: Record<string, unknown>): PageListItem {
  return {
    id: num(row.id),
    name: String(row.name ?? ''),
    access: row.access === 1 ? 1 : 0,
    ownedById: num(row.ownedById),
    parentId: row.parentId == null ? null : num(row.parentId),
    isLocked: Boolean(row.isLocked),
    isFavorite: Boolean(row.isFavorite),
    archivedAt: iso(row.archivedAt),
    createdAt: iso(row.createdAt)!,
    updatedAt: iso(row.updatedAt)!
  }
}

/** Top-level pages of the project the user may see, archived ones included (the tabs split them). */
export const loadProjectPages = cache(async (slug: string, projectId: number) =>
  (await listPages(getDb(), await requireWebActor(), slug, projectId)).map(row =>
    toPageItem(row as unknown as Record<string, unknown>)
  )
)

/** Pages a page may link to: visible to the user, in the same project, not archived. */
export const loadLinkablePages = cache(async (slug: string, projectId: number) =>
  (await listLinkablePages(getDb(), await requireWebActor(), slug, projectId)).map(row =>
    toPageItem(row as unknown as Record<string, unknown>)
  )
)

/** Pages of the project that link to this one, among those the user may see. */
export const loadPageBacklinks = cache(async (slug: string, projectId: number, pageId: number) =>
  (await listPageBacklinks(getDb(), await requireWebActor(), slug, projectId, pageId)).map(row =>
    toPageItem(row as unknown as Record<string, unknown>)
  )
)

/** A page of a joined project by the id in the URL; unknown, private-to-someone-else or bad ids are a 404. */
export async function loadPage(slug: string, rawProjectId: string, rawPageId: string) {
  const context = await loadJoinedProject(slug, rawProjectId)
  const pageId = idParamSchema.safeParse(rawPageId)
  if (!pageId.success) notFound()
  const row = await getPage(getDb(), context.actor, slug, context.project.id, pageId.data, { trackVisit: true }).catch(
    notFoundOnServiceError
  )
  return { ...context, page: toPageItem(row as unknown as Record<string, unknown>) }
}

/** Estimate systems of the project; `active` is the one the project uses (upstream allows one at a time). */
export const loadProjectEstimates = cache(async (slug: string, projectId: number, activeId: number | null) => {
  const rows = await listEstimates(getDb(), await requireWebActor(), slug, projectId)
  const estimates = rows.map((row): EstimateView => ({
    id: row.id,
    name: row.name,
    type: row.type === 'points' || row.type === 'time' ? row.type : 'categories',
    points: row.points
      .map(point => ({ id: point.id, key: point.key, value: point.value }))
      .sort((a, b) => a.key - b.key)
  }))
  return { estimates, active: estimates.find(item => item.id === activeId) ?? null }
})

function toCycleView(row: Record<string, unknown>): CycleView {
  const day = (value: unknown) => (value == null ? null : iso(value)!.slice(0, 10))
  const status = String(row.status ?? 'DRAFT').toUpperCase()
  return {
    id: num(row.id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    startDate: day(row.startDate),
    endDate: day(row.endDate),
    status: (['CURRENT', 'UPCOMING', 'COMPLETED', 'DRAFT'].includes(status) ? status : 'DRAFT') as CycleView['status'],
    isFavorite: Boolean(row.isFavorite),
    archivedAt: iso(row.archivedAt),
    ownedById: row.ownedById == null ? null : num(row.ownedById),
    assigneeIds: ids(row.assigneeIds),
    totalIssues: num(row.totalIssues),
    completedIssues: num(row.completedIssues),
    startedIssues: num(row.startedIssues),
    unstartedIssues: num(row.unstartedIssues),
    backlogIssues: num(row.backlogIssues),
    cancelledIssues: num(row.cancelledIssues)
  }
}

/** Cycles of the project, newest first, archived ones included when asked. */
export const loadProjectCycles = cache(async (slug: string, projectId: number, archived = false) => {
  const actor = await requireWebActor()
  const rows = archived
    ? await listArchivedCycles(getDb(), actor, slug, projectId)
    : await listCycles(getDb(), actor, slug, projectId)
  return (rows as unknown as Record<string, unknown>[]).map(toCycleView)
})

/** A cycle of a joined project by the id in the URL; unknown or archived ids are a 404. */
export async function loadCycle(slug: string, rawProjectId: string, rawCycleId: string) {
  const context = await loadJoinedProject(slug, rawProjectId)
  if (!context.project.cycleView) notFound()
  const cycleId = idParamSchema.safeParse(rawCycleId)
  if (!cycleId.success) notFound()
  const row = await retrieveCycle(getDb(), context.actor, slug, context.project.id, cycleId.data).catch(
    notFoundOnServiceError
  )
  return { ...context, cycle: toCycleView(row as unknown as Record<string, unknown>) }
}

const camelKeys = (row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key.replace(/_+([a-z])/g, (_, c: string) => c.toUpperCase()), value])
  )

/** Assignee or label rows of a cycle analytics (snake_case) or a module detail (camelCase) distribution. */
function toBreakdown(rows: unknown, kind: 'assignee' | 'label', metric: 'issues' | 'points'): ProgressBreakdownRow[] {
  if (!Array.isArray(rows)) return []
  return rows.map(raw => {
    const row = camelKeys(raw as Record<string, unknown>)
    const id = kind === 'assignee' ? row.assigneeId : row.labelId
    return {
      id: id == null ? null : num(id),
      name: text(kind === 'assignee' ? row.displayName : row.labelName),
      image: kind === 'assignee' ? text(row.avatarUrl) : null,
      color: kind === 'label' ? text(row.color) : null,
      completed: num(metric === 'points' ? row.completedEstimates : row.completedIssues),
      total: num(metric === 'points' ? row.totalEstimates : row.totalIssues)
    }
  })
}

function toCompletionChart(value: unknown): Record<string, number | null> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([day, amount]) => [day, amount == null ? null : num(amount)])
  )
}

const groupAmounts = (read: (group: StateGroup) => unknown) =>
  Object.fromEntries(STATE_GROUPS.map(group => [group, num(read(group))])) as Record<StateGroup, number>

const NO_ANALYTICS = { assignees: [], labels: [], completion_chart: {} }

/**
 * Progress of a cycle as upstream's active cycle cards and cycle sidebar show it: counts per state group
 * (`/progress`), assignee and label breakdowns and the burndown (`/analytics`), by work items and, when the
 * project estimates with points, by points. A cycle without dates has no analytics.
 */
export const loadCycleAnalytics = cache(
  async (slug: string, projectId: number, cycleId: number): Promise<ProgressAnalytics> => {
    const db = getDb()
    const actor = await requireWebActor()
    const analytics = (type: 'issues' | 'points') =>
      getCycleAnalytics(db, actor, slug, projectId, cycleId, type).catch(error => {
        if (error instanceof ServiceError && error.code === 'CYCLE_HAS_NO_DATES') return NO_ANALYTICS
        throw error
      })
    const [progress, usesPoints] = await Promise.all([
      getCycleProgress(db, actor, slug, projectId, cycleId) as Promise<Record<string, unknown>>,
      cycleProjectUsesPoints(db, projectId)
    ])
    const [issues, points] = await Promise.all([analytics('issues'), usesPoints ? analytics('points') : null])
    const stats = (raw: Record<string, unknown>, metric: 'issues' | 'points'): ProgressStats => ({
      total: num(progress[metric === 'points' ? 'total_estimate_points' : 'total_issues']),
      groups: groupAmounts(group => progress[metric === 'points' ? `${group}_estimate_points` : `${group}_issues`]),
      assignees: toBreakdown(raw.assignees, 'assignee', metric),
      labels: toBreakdown(raw.labels, 'label', metric),
      chart: toCompletionChart(raw.completion_chart)
    })
    return {
      issues: stats(issues as Record<string, unknown>, 'issues'),
      points: points ? stats(points as Record<string, unknown>, 'points') : null
    }
  }
)

/**
 * Upstream's "Priority work items" of the active cycle: its urgent and high priority work items, newest first
 * (`priority=urgent,high` on the cycle issues, default order `-created_at`).
 */
export async function loadCyclePriorityIssues(slug: string, projectId: number, cycleId: number) {
  const issues = await loadProjectIssues(slug, projectId)
  return issues
    .filter(issue => issue.cycleId === cycleId && (issue.priority === 'urgent' || issue.priority === 'high'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** The user's display settings for one cycle (upstream keeps them apart from the project's). */
export const loadCycleView = cache(async (slug: string, projectId: number, cycleId: number) => {
  const row = await getCycleUserProperties(getDb(), await requireWebActor(), slug, projectId, cycleId)
  return issueViewSettingsSchema.parse({
    displayFilters: row.displayFilters,
    displayProperties: row.displayProperties,
    filters: row.filters
  })
})

function toModuleView(row: Record<string, unknown>): ModuleView {
  const status = String(row.status ?? 'backlog')
  return {
    id: num(row.id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    status: (['backlog', 'planned', 'in-progress', 'paused', 'completed', 'cancelled'].includes(status)
      ? status
      : 'backlog') as ModuleView['status'],
    startDate: text(row.startDate)?.slice(0, 10) ?? null,
    targetDate: text(row.targetDate)?.slice(0, 10) ?? null,
    leadId: row.leadId == null ? null : num(row.leadId),
    memberIds: ids(row.memberIds),
    isFavorite: Boolean(row.isFavorite),
    archivedAt: iso(row.archivedAt),
    totalIssues: num(row.totalIssues),
    completedIssues: num(row.completedIssues),
    cancelledIssues: num(row.cancelledIssues)
  }
}

export const loadProjectModules = cache(async (slug: string, projectId: number, archived = false) => {
  const actor = await requireWebActor()
  const rows = archived
    ? await listArchivedModules(getDb(), actor, slug, projectId)
    : await listModules(getDb(), actor, slug, projectId)
  return (rows as unknown as Record<string, unknown>[]).map(toModuleView)
})

/** A module of a joined project by the id in the URL; unknown ids or modules turned off are a 404. */
export async function loadModule(slug: string, rawProjectId: string, rawModuleId: string) {
  const context = await loadJoinedProject(slug, rawProjectId)
  if (!context.project.moduleView) notFound()
  const moduleId = idParamSchema.safeParse(rawModuleId)
  if (!moduleId.success) notFound()
  // The list carries the progress counts; an archived or unknown module is not in it.
  const found = (await loadProjectModules(slug, context.project.id)).find(item => item.id === moduleId.data)
  if (!found) notFound()
  return { ...context, module: found }
}

/**
 * Upstream's module sidebar data (`ModuleViewSet.retrieve`): progress per state group, assignee and label
 * breakdowns by work items and, when the project estimates with points, by points; and the module's links.
 */
export const loadModuleDetail = cache(async (slug: string, projectId: number, moduleId: number) => {
  const detail = (await getModuleDetail(getDb(), await requireWebActor(), slug, projectId, moduleId).catch(
    notFoundOnServiceError
  )) as unknown as Record<string, unknown>
  const points = (detail.estimateDistribution ?? {}) as Record<string, unknown>
  const issues = (detail.distribution ?? {}) as Record<string, unknown>
  const stats = (raw: Record<string, unknown>, metric: 'issues' | 'points'): ProgressStats => ({
    total: num(metric === 'points' ? detail.totalEstimatePoints : detail.totalIssues),
    groups: groupAmounts(group => detail[metric === 'points' ? `${group}EstimatePoints` : `${group}Issues`]),
    assignees: toBreakdown(raw.assignees, 'assignee', metric),
    labels: toBreakdown(raw.labels, 'label', metric),
    chart: toCompletionChart(raw.completionChart)
  })
  const analytics: ProgressAnalytics = {
    issues: stats(issues, 'issues'),
    points: Object.keys(points).length ? stats(points, 'points') : null
  }
  const links = (Array.isArray(detail.linkModule) ? detail.linkModule : []).map(
    (link: Record<string, unknown>): ModuleLinkItem => ({
      id: num(link.id),
      url: String(link.url ?? ''),
      title: text(link.title)
    })
  )
  return { analytics, links }
})

export const loadModuleView = cache(async (slug: string, projectId: number, moduleId: number) => {
  const row = await getModuleUserProperties(getDb(), await requireWebActor(), slug, projectId, moduleId)
  return issueViewSettingsSchema.parse({
    displayFilters: row?.displayFilters,
    displayProperties: row?.displayProperties,
    filters: row?.filters
  })
})

function toSavedView(row: Record<string, unknown>): SavedViewItem {
  return {
    id: num(row.id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    access: row.access === 0 ? 0 : 1,
    ownedById: num(row.ownedById),
    isLocked: Boolean(row.isLocked),
    isFavorite: Boolean(row.isFavorite),
    createdAt: iso(row.createdAt)!,
    updatedAt: iso(row.updatedAt ?? row.createdAt)!
  }
}

export const loadProjectViews = cache(async (slug: string, projectId: number) =>
  (
    (await listProjectViews(getDb(), await requireWebActor(), slug, projectId)) as unknown as Record<string, unknown>[]
  ).map(toSavedView)
)

/** A project view by the id in the URL with its stored filters and display settings. */
export async function loadProjectView(slug: string, rawProjectId: string, rawViewId: string) {
  const context = await loadJoinedProject(slug, rawProjectId)
  if (!context.project.issueViewsView) notFound()
  const viewId = idParamSchema.safeParse(rawViewId)
  if (!viewId.success) notFound()
  const rows = (await listProjectViews(getDb(), context.actor, slug, context.project.id)) as unknown as Record<
    string,
    unknown
  >[]
  const row = rows.find(item => num(item.id) === viewId.data)
  if (!row) notFound()
  return {
    ...context,
    view: toSavedView(row),
    settings: issueViewSettingsSchema.parse({
      displayFilters: row.displayFilters,
      displayProperties: row.displayProperties,
      filters: row.filters
    })
  }
}

export const loadWorkspaceViews = cache(async (slug: string) =>
  ((await listViews(getDb(), await requireWebActor(), slug)) as unknown as Record<string, unknown>[]).map(toSavedView)
)

/** A saved workspace view with its filters, or a 404. */
export async function loadWorkspaceView(slug: string, viewId: number) {
  const row = (await getView(getDb(), await requireWebActor(), slug, viewId).catch(
    notFoundOnServiceError
  )) as unknown as Record<string, unknown>
  return {
    view: toSavedView(row),
    filters: issueViewSettingsSchema.parse({ filters: row.filters }).filters
  }
}

/** Work items across the projects the user belongs to, filtered with upstream's query parameters. */
export async function loadWorkspaceIssues(slug: string, params: Record<string, string>): Promise<WorkspaceIssueRow[]> {
  const body = await listWorkspaceViewIssues(
    getDb(),
    await requireWebActor(),
    slug,
    new URLSearchParams({ per_page: '1000', ...params })
  )
  return (body.results as Record<string, unknown>[]).map(row => ({
    ...toIssueRow(row),
    projectId: num(row.projectId),
    stateGroup: (text(row.stateGroup) as WorkspaceIssueRow['stateGroup']) ?? null
  }))
}

/**
 * The latest activity of the signed-in user on work items they can see, newest first, for "Your work". Upstream
 * keeps it to workspace members and admins; the service refuses guests.
 */
export async function loadMyWorkActivity(slug: string, limit = 100): Promise<MyWorkActivity[]> {
  const actor = await requireWebActor()
  const body = await getWorkspaceUserActivity(getDb(), actor, slug, actor.userId, {
    per_page: limit,
    order_by: '-created_at'
  })
  return (body.results as Record<string, unknown>[]).map(row => ({
    id: num(row.id),
    verb: String(row.verb ?? ''),
    field: text(row.field),
    oldValue: text(row.old_value),
    newValue: text(row.new_value),
    oldIdentifier: row.old_identifier == null ? null : num(row.old_identifier),
    newIdentifier: row.new_identifier == null ? null : num(row.new_identifier),
    createdAt: iso(row.created_at)!,
    issueId: num(row.issue_id),
    issueName: String(row.issue_name ?? ''),
    identifier: `${String(row.project_identifier ?? '')}-${num(row.issue_sequence_id)}`
  }))
}

/** The signed-in user's note vault (wrapped keys only), or null before they create one. */
export async function loadNoteVault() {
  return getNoteVault(getDb(), await requireWebActor())
}

/** How the user's stickies page packs its cards. */
export async function loadStickyCompactType(slug: string) {
  return getStickyCompactType(getDb(), await requireWebActor(), slug)
}

/** States of every project the user belongs to, for tables that span projects. */
export const loadWorkspaceStates = cache(async (slug: string) =>
  (await getWorkspaceStates(getDb(), await requireWebActor(), slug)).map((state): StateOption => ({
    id: state.id,
    name: state.name,
    color: state.color,
    group: state.group as StateOption['group'],
    default: Boolean(state.default),
    description: state.description,
    sequence: state.sequence
  }))
)

function toIntakeItem(row: Record<string, unknown>): IntakeItem {
  const issue = row.issue as Record<string, unknown>
  return {
    issueId: num(issue.id),
    status: num(row.status) as IntakeItem['status'],
    snoozedTill: iso(row.snoozedTill),
    source: text(row.source),
    name: String(issue.name ?? ''),
    priority: (text(issue.priority) ?? 'none') as IntakeItem['priority'],
    sequenceId: num(issue.sequenceId),
    createdAt: iso(issue.createdAt)!,
    createdById: num(issue.createdById ?? issue.createdBy)
  }
}

/** The project's intake when the feature is on: the items of a tab, newest first. */
export async function loadProjectIntake(slug: string, rawProjectId: string, tab: IntakeTab) {
  const context = await loadJoinedProject(slug, rawProjectId)
  if (!context.project.intakeView) notFound()
  const body = (await listIntakeIssues(getDb(), context.actor, slug, context.project.id, {
    status: INTAKE_TAB_STATUSES[tab].join(','),
    per_page: '1000'
  }).catch(notFoundOnServiceError)) as { results: Record<string, unknown>[] }
  return { ...context, items: body.results.map(toIntakeItem) }
}

/** One intake item with its work item, or null when the id is not in this intake. */
export async function loadIntakeDetail(slug: string, projectId: number, rawIssueId: string | undefined) {
  const issueId = idParamSchema.safeParse(rawIssueId)
  if (!issueId.success) return null
  const row = (await getIntakeIssue(getDb(), await requireWebActor(), slug, projectId, issueId.data).catch(
    () => null
  )) as Record<string, unknown> | null
  if (!row) return null
  const issue = row.issue as Record<string, unknown>
  const duplicate = row.duplicateIssueDetail as Record<string, unknown> | null
  return {
    ...toIntakeItem(row),
    descriptionHtml: String(issue.descriptionHtml ?? ''),
    labelIds: ((issue.labelIds as number[] | undefined) ?? []).map(Number),
    assigneeIds: ((issue.assigneeIds as number[] | undefined) ?? []).map(Number),
    duplicateTo: duplicate
      ? { id: num(duplicate.id), sequenceId: num(duplicate.sequenceId), name: String(duplicate.name ?? '') }
      : null
  } satisfies IntakeDetail
}

/** A value of the activity JSON: Upstream writes the string "None" for empty values. */
const activityText = (value: unknown) =>
  value === null || value === undefined || value === 'None' || value === '' ? null : String(value)

/** Plain text of a comment for a one-line preview. */
function htmlPreview(html: string) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

function toNotificationItem(row: Record<string, unknown>): NotificationItem | null {
  const data = (row.data ?? {}) as { issue?: Record<string, unknown>; issue_activity?: Record<string, unknown> }
  if (!data.issue) return null
  const activity = data.issue_activity ?? {}
  const actor = row.triggered_by_details as { display_name?: string; avatar_url?: string | null } | null
  return {
    id: num(row.id),
    issueId: num(data.issue.id ?? row.entity_identifier),
    projectId: num(data.issue.project_id ?? row.project),
    identifier: String(data.issue.identifier ?? ''),
    sequenceId: num(data.issue.sequence_id),
    issueName: String(data.issue.name ?? ''),
    stateGroup: (text(data.issue.state_group) as NotificationItem['stateGroup']) ?? null,
    verb: String(activity.verb ?? ''),
    field: activityText(activity.field),
    newValue: activityText(activity.new_value),
    oldValue: activityText(activity.old_value),
    message:
      text(row.message_stripped) ??
      (activityText(activity.field) === 'comment' && activityText(activity.new_value)
        ? htmlPreview(String(activity.new_value)) || null
        : null),
    mentioned: Boolean(row.is_mentioned_notification),
    actor: actor ? { name: String(actor.display_name ?? ''), image: actor.avatar_url ?? null } : null,
    readAt: iso(row.read_at),
    snoozedTill: iso(row.snoozed_till),
    archivedAt: iso(row.archived_at),
    createdAt: iso(row.created_at)!
  }
}

/** The inbox of the signed-in user in a workspace (upstream's `/notifications`), at most 100 items. */
export async function loadNotifications(slug: string, filters: NotificationFilters) {
  const actor = await requireWebActor()
  const list = async (snoozed: boolean) => {
    const query = notificationListQuerySchema.parse({
      mentioned: String(filters.tab === 'mentions'),
      archived: String(filters.archived),
      snoozed: String(snoozed),
      ...(filters.unread && { read: 'false' }),
      type: filters.type.length ? filters.type.join(',') : 'all'
    })
    const rows = (await listNotificationItems(getDb(), actor, slug, query)) as Record<string, unknown>[]
    return rows.flatMap(row => toNotificationItem(row) ?? [])
  }
  // The service's `snoozed=false` also returns items snoozed into the future, and `snoozed=true` those whose
  // snooze has passed. Split by the snooze time so a snoozed item leaves the inbox until then, then comes back.
  const now = Date.now()
  const pending = (item: NotificationItem) => item.snoozedTill !== null && Date.parse(item.snoozedTill) > now
  if (filters.snoozed) return (await list(true)).filter(pending)
  const [active, snoozed] = await Promise.all([list(false), filters.archived ? [] : list(true)])
  return [...active, ...snoozed]
    .filter(item => !pending(item))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
}

/** Unread counts for the sidebar badge and the inbox tabs. */
export const loadUnreadNotificationCounts = cache(async (slug: string) => {
  const counts = await unreadNotificationCounts(getDb(), await requireWebActor(), slug)
  return {
    all: Number(counts.total_unread_notifications_count),
    mentions: Number(counts.mention_unread_notifications_count)
  }
})

/** The user's home widgets in display order, created with upstream's defaults on the first visit. */
export const loadHomePreferences = cache(async (slug: string): Promise<HomeWidgetPreference[]> => {
  const rows = await getWorkspaceHomePreference(getDb(), await requireWebActor(), slug)
  return rows
    .filter(row => (HOME_WIDGETS as readonly string[]).includes(row.key))
    .map(row => ({ key: row.key as HomeWidget, enabled: Boolean(row.is_enabled), sortOrder: Number(row.sort_order) }))
    .sort((a, b) => b.sortOrder - a.sortOrder)
})

export async function loadQuickLinks(slug: string): Promise<QuickLinkItem[]> {
  const rows = await listQuickLinks(getDb(), await requireWebActor(), slug)
  return rows
    .map(row => ({ id: row.id, title: row.title, url: row.url, createdAt: iso(row.createdAt)! }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Recently viewed work items, pages and projects; entries whose entity is gone are dropped. */
export async function loadRecentVisits(slug: string): Promise<RecentVisitItem[]> {
  const rows = await listUserRecentVisits(getDb(), await requireWebActor(), slug)
  return rows.flatMap((row): RecentVisitItem[] => {
    const data = row.entity_data as Record<string, unknown> | null
    if (!data) return []
    const base = { id: row.id, visitedAt: iso(row.visited_at)! }
    if (row.entity_name === 'issue')
      return [
        {
          ...base,
          kind: 'issue',
          issueId: num(data.id),
          projectId: num(data.project_id),
          identifier: String(data.project_identifier ?? ''),
          sequenceId: num(data.sequence_id),
          name: String(data.name ?? ''),
          priority: (text(data.priority) ?? 'none') as IssueRow['priority'],
          stateId: data.state == null ? null : num(data.state)
        }
      ]
    if (row.entity_name === 'page')
      return [
        {
          ...base,
          kind: 'page',
          pageId: num(data.id),
          projectId: num(data.project_id ?? data.project),
          name: String(data.name ?? '')
        }
      ]
    return [
      {
        ...base,
        kind: 'project',
        projectId: num(data.id),
        identifier: String(data.identifier ?? ''),
        name: String(data.name ?? ''),
        logoProps: (data.logo_props as Record<string, unknown> | null) ?? null
      }
    ]
  })
}

export async function loadStickies(slug: string): Promise<StickyItem[]> {
  const rows = await listStickies(getDb(), await requireWebActor(), slug)
  return rows.map(row => ({
    id: row.id,
    html: row.descriptionHtml ?? '',
    color: ((STICKY_COLORS as readonly string[]).includes(row.backgroundColor ?? '')
      ? row.backgroundColor
      : 'gray') as StickyColor,
    updatedAt: iso(row.updatedAt)!,
    sortOrder: row.sortOrder,
    locked: row.isLocked,
    pinned: row.isPinned,
    encrypted: row.isEncrypted,
    ciphertext: row.isEncrypted ? row.ciphertext : null,
    cipherVersion: row.cipherVersion,
    box:
      row.x == null && row.y == null && row.w == null && row.h == null
        ? null
        : { x: row.x ?? undefined, y: row.y ?? undefined, w: row.w ?? undefined, h: row.h ?? undefined }
  }))
}

/** Record a visit for the home "Recents" list, as upstream's background task does; failures are ignored. */
export async function recordVisit(slug: string, kind: 'issue' | 'project', id: number, projectId?: number) {
  await createRecentVisit(getDb(), await requireWebActor(), slug, {
    entity_name: kind,
    entity_identifier: id,
    project_id: projectId ?? null
  }).catch(() => undefined)
}

const countOf = (value: unknown) => Number((value as { count?: number } | undefined)?.count ?? 0)

function toWorkItemCounts(body: Record<string, unknown>): WorkItemCounts {
  return {
    total: countOf(body.total_work_items),
    started: countOf(body.started_work_items),
    backlog: countOf(body.backlog_work_items),
    unstarted: countOf(body.un_started_work_items),
    completed: countOf(body.completed_work_items)
  }
}

function toStatsRow(row: Record<string, unknown>, kind: 'project' | 'assignee'): AnalyticsStatsRow {
  const id = kind === 'project' ? row.project_id : row.assignee_id
  return {
    id: id === null || id === undefined ? null : num(id),
    name: String((kind === 'project' ? row.project__name : row.display_name) ?? ''),
    image: kind === 'assignee' ? (text(row.avatar_url) ?? null) : null,
    backlog: num(row.backlog_work_items),
    unstarted: num(row.un_started_work_items),
    started: num(row.started_work_items),
    completed: num(row.completed_work_items),
    cancelled: num(row.cancelled_work_items)
  }
}

/** Created vs resolved, read for all months and cut to the duration (see `monthsInDuration`). */
function monthlyChart(raw: unknown, filters: AnalyticsFilters) {
  const chart = toChartPoints(raw as never)
  return { ...chart, points: monthsInDuration(chart.points, filters.duration) }
}

/** Query of the analytics services for the filters in the URL. */
function analyticsQuery(filters: AnalyticsFilters, extra: Record<string, string> = {}) {
  return {
    ...(filters.projectIds.length && { project_ids: filters.projectIds.join(',') }),
    ...(filters.duration && { date_filter: filters.duration }),
    ...extra
  }
}

/** Upstream's workspace analytics. Guests have no access (404), as the service allows admins and members only. */
export async function loadWorkspaceAnalytics(slug: string, tab: 'overview' | 'work-items', filters: AnalyticsFilters) {
  const db = getDb()
  const actor = await requireWebActor()
  const run = <T>(work: Promise<T>) => work.catch(notFoundOnServiceError)
  if (tab === 'overview') {
    const [overview, projects] = await Promise.all([
      run(getAdvanceAnalytics(db, actor, slug, analyticsQuery(filters, { tab: 'overview' }))),
      run(getAdvanceAnalyticsChart(db, actor, slug, analyticsQuery(filters, { type: 'projects' })))
    ])
    const body = overview as Record<string, unknown>
    return {
      tab,
      overview: {
        users: countOf(body.total_users),
        admins: countOf(body.total_admins),
        members: countOf(body.total_members),
        guests: countOf(body.total_guests),
        projects: countOf(body.total_projects),
        workItems: countOf(body.total_work_items),
        cycles: countOf(body.total_cycles),
        intake: countOf(body.total_intake)
      },
      entities: toChartPoints(projects as never).points
    } as const
  }
  const [counts, stats, created, custom] = await Promise.all([
    run(getAdvanceAnalytics(db, actor, slug, analyticsQuery(filters, { tab: 'work-items' }))),
    run(getAdvanceAnalyticsStats(db, actor, slug, analyticsQuery(filters))),
    run(
      getAdvanceAnalyticsChart(db, actor, slug, analyticsQuery({ ...filters, duration: null }, { type: 'work-items' }))
    ),
    run(
      getAdvanceAnalyticsChart(
        db,
        actor,
        slug,
        analyticsQuery(filters, {
          type: 'custom-work-items',
          x_axis: filters.xAxis,
          ...(filters.groupBy && { group_by: filters.groupBy })
        })
      )
    )
  ])
  return {
    tab,
    counts: toWorkItemCounts(counts as Record<string, unknown>),
    stats: (stats as Record<string, unknown>[]).map(row => toStatsRow(row, 'project')),
    createdVsResolved: monthlyChart(created, filters),
    custom: toChartPoints(custom as never)
  } as const
}

/** Upstream's project analytics (work items tab): counts, created vs resolved, the customized chart, per assignee. */
export async function loadProjectAnalytics(slug: string, projectId: number, filters: AnalyticsFilters) {
  const db = getDb()
  const actor = await requireWebActor()
  const run = <T>(work: Promise<T>) => work.catch(notFoundOnServiceError)
  const query = analyticsQuery({ ...filters, projectIds: [] })
  const [counts, stats, created, custom] = await Promise.all([
    run(getProjectAdvanceAnalytics(db, actor, slug, projectId, { ...query, tab: 'work-items' })),
    run(getProjectAdvanceAnalyticsStats(db, actor, slug, projectId, query)),
    run(getProjectAdvanceAnalyticsChart(db, actor, slug, projectId, { type: 'work-items' })),
    run(
      getProjectAdvanceAnalyticsChart(db, actor, slug, projectId, {
        ...query,
        type: 'custom-work-items',
        x_axis: filters.xAxis,
        ...(filters.groupBy && { group_by: filters.groupBy })
      })
    )
  ])
  return {
    counts: toWorkItemCounts(counts as Record<string, unknown>),
    stats: (stats as Record<string, unknown>[]).map(row => toStatsRow(row, 'assignee')),
    createdVsResolved: monthlyChart(created, filters),
    custom: toChartPoints(custom as never)
  }
}

/** Workspace settings need a member or admin; guests get a 404 like upstream hides the pages. */
export async function loadWorkspaceSettings(
  slug: string,
  minimumRole: EUserRole.MEMBER | EUserRole.ADMIN = EUserRole.MEMBER
) {
  const context = await loadWorkspace(slug)
  if (context.role < minimumRole) notFound()
  const { workspace } = context
  const general: WorkspaceGeneral = {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    timezone: workspace.timezone ?? 'UTC',
    organizationSize: workspace.organizationSize ?? null,
    isOwner: workspace.ownerId === context.actor.userId
  }
  return { ...context, general }
}

export async function loadWorkspaceMemberRows(slug: string): Promise<WorkspaceMemberRow[]> {
  const rows = (await loadWorkspaceMembers(slug)) as Record<string, unknown>[]
  return rows.map(row => {
    const member = row.member as { display_name?: string; email?: string | null; avatar_url?: string | null }
    return {
      id: num(row.id),
      memberId: num(row.memberId),
      role: num(row.role) as WorkspaceMemberRow['role'],
      name: String(member.display_name ?? ''),
      email: String(member.email ?? ''),
      image: member.avatar_url ?? null,
      joinedAt: iso(row.createdAt)
    }
  })
}

/** Pending invitations; answered ones are history and are left out. */
export async function loadWorkspaceInvitations(slug: string): Promise<WorkspaceInvitationRow[]> {
  const rows = await listWorkspaceInvitations(getDb(), await requireWebActor(), slug)
  return rows
    .filter(row => !row.respondedAt)
    .map(row => ({
      id: row.id,
      email: row.email,
      role: row.role as WorkspaceInvitationRow['role'],
      createdAt: iso(row.createdAt)!
    }))
}

/** The user's API tokens for this workspace (tokens are personal and bound to one workspace). */
export async function loadApiTokens(workspaceId: number): Promise<ApiTokenItem[]> {
  const rows = await listApiTokens(getDb(), await requireWebActor())
  return rows
    .filter(row => row.workspaceId === workspaceId)
    .map(row => ({
      id: row.id,
      label: row.label,
      description: row.description ?? '',
      expiredAt: iso(row.expiredAt),
      lastUsed: iso(row.lastUsed),
      createdAt: iso(row.createdAt)!,
      active: row.isActive
    }))
}

/** Webhooks of the workspace; admins only, like upstream. */
export async function loadWebhooks(slug: string): Promise<WebhookItem[]> {
  const rows = await listWebhooks(getDb(), await requireWebActor(), slug).catch(notFoundOnServiceError)
  return (rows as Record<string, unknown>[]).map(row => ({
    id: num(row.id),
    url: String(row.url ?? ''),
    active: Boolean(row.isActive),
    createdAt: iso(row.createdAt)!,
    project: Boolean(row.project),
    issue: Boolean(row.issue),
    module: Boolean(row.module),
    cycle: Boolean(row.cycle),
    issueComment: Boolean(row.issueComment)
  }))
}

/** The user's own exports, newest first (first 100). */
export async function loadExports(slug: string): Promise<ExportItem[]> {
  const body = (await listExports(
    getDb(),
    await requireWebActor(),
    slug,
    new URLSearchParams({ per_page: '100', cursor: '100:0:0' })
  ).catch(notFoundOnServiceError)) as { results: Record<string, unknown>[] }
  return body.results.map(row => ({
    id: num(row.id),
    provider: String(row.provider) as ExportItem['provider'],
    status: String(row.status) as ExportItem['status'],
    projectIds: ids(row.project),
    createdAt: iso(row.created_at)!,
    downloadable: row.status === 'completed' && Boolean(row.url)
  }))
}
