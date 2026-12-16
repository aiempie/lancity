import { createMCPClient, type MCPClient } from '@ai-sdk/mcp'
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm'
import { aiAgentMcpServers, aiMcpServers, aiMcpValues, workspaceAiAgents } from '@/db/schema/ai'
import { ServiceError } from '@/server/common/errors'
import { decryptValue, encryptData } from '@/server/instance/encryption'
import { getConfigurationValue } from '@/server/instance/instance-value'
import type { Actor } from '@/types/auth/schema'
import type {
  AiMcpField,
  AiMcpFieldValue,
  AiMcpOwnedServers,
  AiMcpScope,
  AiMcpServerFormValues,
  AiMcpServerView,
  AiMcpTool,
  AiMcpValueEditor
} from '@/types/ai/schema'
import type { LancityDb } from '@/types/database/schema'

type ServerRow = typeof aiMcpServers.$inferSelect

/** Where a call happens; each level's values override the ones before it. */
export type McpTarget = { agentId?: number; workspaceId?: number; projectId?: number; userId?: number }

const SCOPE_ORDER: AiMcpScope[] = ['default', 'agent', 'workspace', 'project', 'user']

const scopeId = (scope: AiMcpScope, target: McpTarget) =>
  scope === 'default'
    ? 0
    : scope === 'agent'
      ? target.agentId
      : scope === 'workspace'
        ? target.workspaceId
        : scope === 'project'
          ? target.projectId
          : target.userId

// ---------------------------------------------------------------- templates and values

/** Replace `{{key}}` with values; `encode` URL-encodes them (for the URL). Unknown keys stay empty. */
export function fillTemplate(template: string, values: Record<string, string>, encode = false) {
  return template.replace(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g, (_, key: string) => {
    const value = values[key] ?? ''
    return encode ? encodeURIComponent(value) : value
  })
}

/** Stored rows of one server for the levels of `target`, most specific last. */
async function valueRows(db: LancityDb, serverIds: number[], target: McpTarget) {
  const levels = SCOPE_ORDER.flatMap(scope => {
    const id = scopeId(scope, target)
    return id === undefined ? [] : [and(eq(aiMcpValues.scope, scope), eq(aiMcpValues.scopeId, id))]
  })
  if (!serverIds.length) return []
  return db
    .select()
    .from(aiMcpValues)
    .where(and(inArray(aiMcpValues.serverId, serverIds), or(...levels)))
}

/**
 * The value of every field for a call: user, then project, then workspace, then agent, then default. Secrets are
 * decrypted.
 */
export async function resolveMcpValues(db: LancityDb, server: Pick<ServerRow, 'id' | 'fields'>, target: McpTarget) {
  const rows = await valueRows(db, [server.id], target)
  const values: Record<string, string> = {}
  for (const scope of SCOPE_ORDER)
    for (const row of rows.filter(item => item.scope === scope && item.value))
      values[row.key] = row.isEncrypted ? await decryptValue(row.value) : row.value
  return values
}

/** Required fields without a value at any level of `target`. */
export const missingFields = (fields: AiMcpField[], values: Record<string, string>) =>
  fields.filter(field => field.required && !values[field.key]).map(field => field.key)

/** What one level stores for a server, with secrets hidden, and which fields a less specific level already sets. */
async function valueEditor(
  db: LancityDb,
  server: ServerRow,
  scope: AiMcpScope,
  target: McpTarget
): Promise<AiMcpValueEditor> {
  const rows = await valueRows(db, [server.id], target)
  const own = scopeId(scope, target)
  const values: Record<string, AiMcpFieldValue> = {}
  const inherited: Record<string, boolean> = {}
  for (const field of server.fields) {
    const row = rows.find(item => item.key === field.key && item.scope === scope && item.scopeId === own)
    values[field.key] = { value: row && !row.isEncrypted ? row.value : '', isSet: Boolean(row?.value) }
    inherited[field.key] = rows.some(
      item => item.key === field.key && item.value && SCOPE_ORDER.indexOf(item.scope) < SCOPE_ORDER.indexOf(scope)
    )
  }
  return { serverId: server.id, serverName: server.name, fields: server.fields, values, inherited }
}

/**
 * Store one level's values. '' clears that level's value; a secret key left out keeps its stored value. Values for
 * keys the server does not declare are ignored.
 */
export async function saveMcpValues(
  db: LancityDb,
  actor: Actor,
  serverId: number,
  scope: AiMcpScope,
  target: McpTarget,
  values: Record<string, string>
) {
  const [server] = await db.select().from(aiMcpServers).where(eq(aiMcpServers.id, serverId))
  if (!server) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  const id = scopeId(scope, target)
  if (id === undefined) throw new ServiceError(400, 'VALIDATION_ERROR', 'Missing scope')
  for (const field of server.fields) {
    if (!(field.key in values)) continue
    const value = values[field.key].trim()
    const where = and(
      eq(aiMcpValues.serverId, serverId),
      eq(aiMcpValues.scope, scope),
      eq(aiMcpValues.scopeId, id),
      eq(aiMcpValues.key, field.key)
    )
    if (!value) {
      await db.delete(aiMcpValues).where(where)
      continue
    }
    const secret = field.type === 'secret'
    const stored = secret ? await encryptData(value) : value
    await db
      .insert(aiMcpValues)
      .values({
        serverId,
        scope,
        scopeId: id,
        key: field.key,
        value: stored,
        isEncrypted: secret,
        createdById: actor.userId,
        updatedById: actor.userId
      })
      .onConflictDoUpdate({
        target: [aiMcpValues.serverId, aiMcpValues.scope, aiMcpValues.scopeId, aiMcpValues.key],
        set: { value: stored, isEncrypted: secret, updatedById: actor.userId, updatedAt: new Date() }
      })
  }
}

// ---------------------------------------------------------------- servers

const serverView = (row: ServerRow, agentCount: number): AiMcpServerView => ({
  id: row.id,
  name: row.name,
  description: row.description,
  transport: row.transport,
  url: row.url,
  headers: row.headers,
  fields: row.fields,
  tools: row.tools,
  toolsFetchedAt: row.toolsFetchedAt?.toISOString() ?? null,
  isActive: row.isActive,
  agentCount
})

export async function listMcpServers(db: LancityDb): Promise<AiMcpServerView[]> {
  const rows = await db
    .select({
      server: aiMcpServers,
      // Qualified by hand: drizzle drops the table name of a column in a single-table select.
      agentCount: sql<number>`(select count(*) from ai_agent_mcp_servers a where a.server_id = ai_mcp_servers.id)`
    })
    .from(aiMcpServers)
    .where(eq(aiMcpServers.ownerScope, 'instance'))
    .orderBy(asc(aiMcpServers.name), asc(aiMcpServers.id))
  return rows.map(row => serverView(row.server, Number(row.agentCount)))
}

/** One server with its default values, for its admin page. */
export async function getMcpServer(db: LancityDb, serverId: number) {
  const server = (await listMcpServers(db)).find(item => item.id === serverId)
  if (!server) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  const [row] = await db.select().from(aiMcpServers).where(instanceServer(serverId))
  return { server, defaults: await valueEditor(db, row, 'default', {}) }
}

export async function saveMcpServer(
  db: LancityDb,
  actor: Actor,
  serverId: number | null,
  input: AiMcpServerFormValues
) {
  const values = { ...input, updatedById: actor.userId }
  if (serverId === null) {
    const [created] = await db
      .insert(aiMcpServers)
      .values({ ...values, createdById: actor.userId })
      .returning({ id: aiMcpServers.id })
    return created.id
  }
  const [updated] = await db
    .update(aiMcpServers)
    .set(values)
    .where(instanceServer(serverId))
    .returning({ id: aiMcpServers.id })
  if (!updated) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  await dropStaleValues(db, serverId, input)
  return updated.id
}

/** Values of fields that no longer exist are dropped. */
async function dropStaleValues(db: LancityDb, serverId: number, input: AiMcpServerFormValues) {
  const keys = input.fields.map(field => field.key)
  await db.delete(aiMcpValues).where(
    and(
      eq(aiMcpValues.serverId, serverId),
      keys.length
        ? sql`${aiMcpValues.key} not in (${sql.join(
            keys.map(key => sql`${key}`),
            sql`, `
          )})`
        : undefined
    )
  )
}

export async function deleteMcpServer(db: LancityDb, serverId: number) {
  await db.delete(aiMcpServers).where(instanceServer(serverId))
}

const instanceServer = (serverId: number) => and(eq(aiMcpServers.id, serverId), eq(aiMcpServers.ownerScope, 'instance'))

// ---------------------------------------------------------------- connecting

/**
 * Fetch for the MCP transport in Workers, which accept only `follow` and `manual` redirects: the transport's
 * `redirect: 'error'` becomes `manual`, and any redirect answer is refused, so credentials never follow a redirect.
 */
const workerFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, { ...init, redirect: 'manual' })
  if (response.status >= 300 && response.status < 400)
    throw new ServiceError(502, 'AI_MCP_REDIRECT', 'The MCP server answered with a redirect')
  return response
}

/** Open a client for one server with the values of `target`. Throws when a required field has no value. */
export async function connectMcp(
  server: Pick<ServerRow, 'transport' | 'url' | 'headers' | 'fields'>,
  values: Record<string, string>
): Promise<MCPClient> {
  const missing = missingFields(server.fields, values)
  if (missing.length)
    throw new ServiceError(400, 'AI_MCP_FIELDS_MISSING', `Missing values: ${missing.join(', ')}`, { missing })
  const url = fillTemplate(server.url, values, true)
  if (!/^https?:\/\//.test(url)) throw new ServiceError(400, 'AI_MCP_URL_INVALID', 'The MCP server URL is not http(s)')
  const headers = Object.fromEntries(
    server.headers.map(header => [header.name, fillTemplate(header.value, values)]).filter(([, value]) => value)
  )
  try {
    return await createMCPClient({
      transport: { type: server.transport, url, headers, redirect: 'error', fetch: workerFetch }
    })
  } catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(
      502,
      'AI_MCP_CONNECT_FAILED',
      error instanceof Error ? error.message.slice(0, 300) : 'Could not connect'
    )
  }
}

/**
 * Connect with the default values (plus `testValues`, not stored) and cache the server's tool list for choosing
 * tools per agent. `readOnly` is the server's `readOnlyHint`; tools without it will need approval.
 */
export async function loadMcpTools(
  db: LancityDb,
  serverId: number,
  testValues: Record<string, string> = {}
): Promise<AiMcpTool[]> {
  const [server] = await db.select().from(aiMcpServers).where(instanceServer(serverId))
  if (!server) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  return listAndCacheTools(db, server, {}, testValues)
}

/** Connect with the values of `target` plus `testValues` (not stored) and cache the server's tool list. */
async function listAndCacheTools(
  db: LancityDb,
  server: ServerRow,
  target: McpTarget,
  testValues: Record<string, string>
): Promise<AiMcpTool[]> {
  const serverId = server.id
  const values = {
    ...(await resolveMcpValues(db, server, target)),
    ...Object.fromEntries(Object.entries(testValues).filter(([, value]) => value))
  }
  const client = await connectMcp(server, values)
  try {
    const listed = await client.listTools()
    const tools: AiMcpTool[] = listed.tools.map(tool => ({
      name: tool.name,
      description: (tool.description ?? '').slice(0, 1000),
      readOnly: (tool as { annotations?: { readOnlyHint?: boolean } }).annotations?.readOnlyHint === true
    }))
    await db.update(aiMcpServers).set({ tools, toolsFetchedAt: new Date() }).where(eq(aiMcpServers.id, serverId))
    return tools
  } catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(
      502,
      'AI_MCP_CONNECT_FAILED',
      error instanceof Error ? error.message.slice(0, 300) : 'Could not list tools'
    )
  } finally {
    await client.close().catch(() => undefined)
  }
}

// ---------------------------------------------------------------- value editors for agents, workspaces and members

/** Value editor of each server an agent uses, at the agent level. */
export async function agentMcpEditors(db: LancityDb, agentId: number) {
  const servers = await db
    .select({ server: aiMcpServers })
    .from(aiAgentMcpServers)
    .innerJoin(aiMcpServers, eq(aiMcpServers.id, aiAgentMcpServers.serverId))
    .where(eq(aiAgentMcpServers.agentId, agentId))
    .orderBy(asc(aiMcpServers.name))
  return Promise.all(servers.map(({ server }) => valueEditor(db, server, 'agent', { agentId })))
}

/** Active instance servers of the agents assigned to a workspace, once each. */
async function workspaceServers(db: LancityDb, workspaceId: number) {
  const rows = await db
    .selectDistinct({ server: aiMcpServers })
    .from(workspaceAiAgents)
    .innerJoin(aiAgentMcpServers, eq(aiAgentMcpServers.agentId, workspaceAiAgents.agentId))
    .innerJoin(
      aiMcpServers,
      and(
        eq(aiMcpServers.id, aiAgentMcpServers.serverId),
        eq(aiMcpServers.isActive, true),
        eq(aiMcpServers.ownerScope, 'instance')
      )
    )
    .where(eq(workspaceAiAgents.workspaceId, workspaceId))
    .orderBy(asc(aiMcpServers.name))
  return rows.map(row => row.server)
}

/** Value editors at the workspace level, for the workspace's AI settings. */
export async function workspaceMcpEditors(db: LancityDb, workspaceId: number) {
  const servers = await workspaceServers(db, workspaceId)
  return Promise.all(servers.map(server => valueEditor(db, server, 'workspace', { workspaceId })))
}

/**
 * Value editors at the member level, for the account AI tab: the instance servers of the workspace's agents (they
 * apply in every workspace) and the servers added in the workspace's settings, so each member can use their own key.
 */
export async function memberMcpEditors(db: LancityDb, workspaceId: number, userId: number) {
  const servers = [
    ...(await workspaceServers(db, workspaceId)),
    ...((await customMcpEnabled(db))
      ? await db
          .select()
          .from(aiMcpServers)
          .where(and(ownerCondition({ scope: 'workspace', workspaceId }), eq(aiMcpServers.isActive, true)))
          .orderBy(asc(aiMcpServers.name))
      : [])
  ]
  return Promise.all(servers.map(server => valueEditor(db, server, 'user', { workspaceId, userId })))
}

/** Whether the server is used by an agent of the workspace (members and workspace admins may only edit those). */
export async function serverInWorkspace(db: LancityDb, serverId: number, workspaceId: number) {
  return (await workspaceServers(db, workspaceId)).some(server => server.id === serverId)
}

// ---------------------------------------------------------------- servers added in workspace, project and user settings

/** A place outside the admin console where MCP servers are added, resolved to ids. */
export type McpOwnerRef =
  | { scope: 'workspace'; workspaceId: number }
  | { scope: 'project'; workspaceId: number; projectId: number }
  | { scope: 'user'; userId: number }

/** `ENABLE_CUSTOM_MCP`: whether servers may be added outside the admin console (on unless an admin turns it off). */
export async function customMcpEnabled(db: LancityDb) {
  const [value] = await getConfigurationValue(db, [{ key: 'ENABLE_CUSTOM_MCP', default: '1' }])
  return value !== '0'
}

function ownerCondition(owner: McpOwnerRef): SQL {
  if (owner.scope === 'workspace')
    return and(
      eq(aiMcpServers.ownerScope, 'workspace'),
      eq(aiMcpServers.workspaceId, owner.workspaceId),
      isNull(aiMcpServers.projectId)
    )!
  if (owner.scope === 'project')
    return and(
      eq(aiMcpServers.ownerScope, 'project'),
      eq(aiMcpServers.workspaceId, owner.workspaceId),
      eq(aiMcpServers.projectId, owner.projectId)
    )!
  return and(eq(aiMcpServers.ownerScope, 'user'), eq(aiMcpServers.userId, owner.userId))!
}

const ownerColumns = (owner: McpOwnerRef) => ({
  ownerScope: owner.scope,
  workspaceId: owner.scope === 'user' ? null : owner.workspaceId,
  projectId: owner.scope === 'project' ? owner.projectId : null,
  userId: owner.scope === 'user' ? owner.userId : null
})

/** The level an owner stores its server's values at. */
export const ownerTarget = (owner: McpOwnerRef): McpTarget =>
  owner.scope === 'workspace'
    ? { workspaceId: owner.workspaceId }
    : owner.scope === 'project'
      ? { workspaceId: owner.workspaceId, projectId: owner.projectId }
      : { userId: owner.userId }

/** The owner of a server added outside the admin console, from its row; null for instance servers. */
export function rowOwner(
  row: Pick<ServerRow, 'ownerScope' | 'workspaceId' | 'projectId' | 'userId'>
): McpOwnerRef | null {
  if (row.ownerScope === 'workspace' && row.workspaceId) return { scope: 'workspace', workspaceId: row.workspaceId }
  if (row.ownerScope === 'project' && row.workspaceId && row.projectId)
    return { scope: 'project', workspaceId: row.workspaceId, projectId: row.projectId }
  if (row.ownerScope === 'user' && row.userId) return { scope: 'user', userId: row.userId }
  return null
}

async function ownedServer(db: LancityDb, owner: McpOwnerRef, serverId: number) {
  const [row] = await db
    .select()
    .from(aiMcpServers)
    .where(and(eq(aiMcpServers.id, serverId), ownerCondition(owner)))
  if (!row) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  return row
}

/** A server of any owner by id, for checking who may change its values. */
export async function getMcpServerRow(db: LancityDb, serverId: number) {
  const [row] = await db.select().from(aiMcpServers).where(eq(aiMcpServers.id, serverId))
  if (!row) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  return row
}

/** The servers of one owner with the values stored at its level. */
export async function listOwnedMcpServers(
  db: LancityDb,
  owner: McpOwnerRef,
  canEdit: boolean
): Promise<AiMcpOwnedServers> {
  const rows = await db
    .select()
    .from(aiMcpServers)
    .where(ownerCondition(owner))
    .orderBy(asc(aiMcpServers.name), asc(aiMcpServers.id))
  return {
    enabled: await customMcpEnabled(db),
    canEdit,
    servers: rows.map(row => serverView(row, 0)),
    editors: await Promise.all(rows.map(row => valueEditor(db, row, owner.scope, ownerTarget(owner))))
  }
}

/**
 * Servers added outside the admin console run with what a workspace admin, project admin or member typed, so only
 * https URLs are accepted and the switch must be on.
 */
async function assertCustomAllowed(db: LancityDb, input?: AiMcpServerFormValues) {
  if (!(await customMcpEnabled(db)))
    throw new ServiceError(403, 'AI_CUSTOM_MCP_DISABLED', 'Adding MCP servers is turned off')
  if (input && !/^https:\/\//.test(input.url))
    throw new ServiceError(400, 'AI_MCP_HTTPS_REQUIRED', 'The MCP server URL must start with https://')
}

/** Create (`serverId` null) or update a server of one owner. Returns its id. */
export async function saveOwnedMcpServer(
  db: LancityDb,
  actor: Actor,
  owner: McpOwnerRef,
  serverId: number | null,
  input: AiMcpServerFormValues
) {
  await assertCustomAllowed(db, input)
  const values = { ...input, updatedById: actor.userId }
  if (serverId === null) {
    const [created] = await db
      .insert(aiMcpServers)
      .values({ ...values, ...ownerColumns(owner), createdById: actor.userId })
      .returning({ id: aiMcpServers.id })
    return created.id
  }
  await ownedServer(db, owner, serverId)
  await db.update(aiMcpServers).set(values).where(eq(aiMcpServers.id, serverId))
  await dropStaleValues(db, serverId, input)
  return serverId
}

export async function deleteOwnedMcpServer(db: LancityDb, owner: McpOwnerRef, serverId: number) {
  await ownedServer(db, owner, serverId)
  await db.delete(aiMcpServers).where(eq(aiMcpServers.id, serverId))
}

/** List and cache the tools of a server of one owner, with the owner's values plus `testValues`. */
export async function loadOwnedMcpTools(
  db: LancityDb,
  owner: McpOwnerRef,
  serverId: number,
  testValues: Record<string, string> = {}
) {
  await assertCustomAllowed(db)
  return listAndCacheTools(db, await ownedServer(db, owner, serverId), ownerTarget(owner), testValues)
}

/**
 * Active servers added outside the admin console that a chat reaches: the workspace's, the chat project's and, when
 * `withUser`, the member's own. Empty when the switch is off.
 */
export async function customMcpServersFor(
  db: LancityDb,
  call: { workspaceId: number; projectId: number | null; userId: number; withUser: boolean }
) {
  if (!(await customMcpEnabled(db))) return []
  const owners: McpOwnerRef[] = [
    { scope: 'workspace', workspaceId: call.workspaceId },
    ...(call.projectId
      ? [{ scope: 'project' as const, workspaceId: call.workspaceId, projectId: call.projectId }]
      : []),
    ...(call.withUser ? [{ scope: 'user' as const, userId: call.userId }] : [])
  ]
  return db
    .select()
    .from(aiMcpServers)
    .where(and(eq(aiMcpServers.isActive, true), or(...owners.map(ownerCondition))))
    .orderBy(asc(aiMcpServers.id))
}
