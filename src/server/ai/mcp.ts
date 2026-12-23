import { createMCPClient, type MCPClient } from '@ai-sdk/mcp'
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm'
import { aiAgentMcpServers, aiMcpServers, aiMcpValues, workspaceAiAgents } from '@/db/schema/ai'
import { checkCustomMcpHost, customMcpUrl, mcpFetch } from '@/server/ai/mcp-network'
import { ServiceError } from '@/server/common/errors'
import { decryptValue, encryptData } from '@/server/instance/encryption'
import { getConfigurationValue } from '@/server/instance/instance-value'
import type { Actor } from '@/types/auth/schema'
import type {
  AiMcpField,
  AiMcpFieldValue,
  AiMcpHeader,
  AiMcpOwnedServers,
  AiMcpScope,
  AiMcpServerFormValues,
  AiMcpServerView,
  AiMcpStoredHeader,
  AiMcpTool,
  AiMcpValueEditor
} from '@/types/ai/schema'
import type { LancityDb } from '@/types/database/schema'

type ServerRow = typeof aiMcpServers.$inferSelect
const connectionChanged = () => new ServiceError(409, 'AI_MCP_CONNECTION_CHANGED', 'The MCP connection changed')
const sameRevision = (server: Pick<ServerRow, 'id' | 'connectionRevision'>) =>
  sql`exists (select 1 from ai_mcp_servers where id = ${server.id} and connection_revision = ${server.connectionRevision})`

function protectAuthenticationFields(fields: AiMcpField[], headers: AiMcpHeader[]): AiMcpField[] {
  const keys = new Set(
    headers.flatMap(({ name, value }) => {
      const auth =
        /(?:^|-)(?:authorization|auth|cookie|api-key|token)$/i.test(name) || /^(?:Bearer|Basic)\s/i.test(value)
      return auth ? [...value.matchAll(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g)].map(match => match[1]) : []
    })
  )
  return fields.map(field => (keys.has(field.key) ? { ...field, type: 'secret' } : field))
}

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
    const value = Object.hasOwn(values, key) ? values[key] : ''
    return encode ? encodeURIComponent(value) : value
  })
}

/** Stored rows of one server for the levels of `target`, most specific last. */
async function valueRows(db: LancityDb, server: Pick<ServerRow, 'id' | 'connectionRevision'>, target: McpTarget) {
  const levels = SCOPE_ORDER.flatMap(scope => {
    const id = scopeId(scope, target)
    return id === undefined ? [] : [and(eq(aiMcpValues.scope, scope), eq(aiMcpValues.scopeId, id))]
  })
  return db
    .select()
    .from(aiMcpValues)
    .where(and(eq(aiMcpValues.serverId, server.id), sameRevision(server), or(...levels)))
}

/**
 * The value of every field for a call: user, then project, then workspace, then agent, then default. Secrets are
 * decrypted.
 */
export async function resolveMcpValues(
  db: LancityDb,
  server: Pick<ServerRow, 'id' | 'connectionRevision'>,
  target: McpTarget
) {
  const rows = await valueRows(db, server, target)
  const values: Record<string, string> = {}
  for (const scope of SCOPE_ORDER)
    for (const row of rows.filter(item => item.scope === scope && item.value))
      values[row.key] = row.isEncrypted ? await decryptValue(row.value) : row.value
  return values
}

/** Required fields without a value at any level of `target`. */
export const missingFields = (fields: AiMcpField[], values: Record<string, string>) =>
  fields
    .filter(field => field.required && (!Object.hasOwn(values, field.key) || !values[field.key]))
    .map(field => field.key)

/** What one level stores for a server, with secrets hidden, and which fields a less specific level already sets. */
async function valueEditor(
  db: LancityDb,
  server: ServerRow,
  scope: AiMcpScope,
  target: McpTarget
): Promise<AiMcpValueEditor> {
  const rows = await valueRows(db, server, target)
  return editorFromRows(server, scope, target, rows)
}

function editorFromRows(
  server: ServerRow,
  scope: AiMcpScope,
  target: McpTarget,
  rows: (typeof aiMcpValues.$inferSelect)[]
): AiMcpValueEditor {
  const own = scopeId(scope, target)
  const values: Record<string, AiMcpFieldValue> = {}
  const inherited: Record<string, boolean> = {}
  const fields = protectAuthenticationFields(server.fields, server.headers)
  for (const field of fields) {
    const row = rows.find(item => item.key === field.key && item.scope === scope && item.scopeId === own)
    values[field.key] = {
      value: row && field.type !== 'secret' && !row.isEncrypted ? row.value : '',
      isSet: Boolean(row?.value)
    }
    inherited[field.key] = rows.some(
      item => item.key === field.key && item.value && SCOPE_ORDER.indexOf(item.scope) < SCOPE_ORDER.indexOf(scope)
    )
  }
  return {
    serverId: server.id,
    serverName: server.name,
    connectionRevision: server.connectionRevision,
    fields,
    values,
    inherited
  }
}

/** Read all editor values together while rejecting rows for a changed connection. */
async function valueEditors(db: LancityDb, servers: ServerRow[], scope: AiMcpScope, target: McpTarget) {
  if (!servers.length) return []
  const levels = SCOPE_ORDER.flatMap(level => {
    const id = scopeId(level, target)
    return id === undefined ? [] : [and(eq(aiMcpValues.scope, level), eq(aiMcpValues.scopeId, id))]
  })
  const revisions = JSON.stringify(servers.map(server => ({ id: server.id, revision: server.connectionRevision })))
  const rows = await db
    .select({ value: aiMcpValues })
    .from(aiMcpValues)
    .innerJoin(aiMcpServers, eq(aiMcpValues.serverId, aiMcpServers.id))
    .where(
      and(
        or(...levels),
        sql`exists (
      select 1 from json_each(${revisions}) r
      where r.value ->> 'id' = ${aiMcpServers.id}
        and r.value ->> 'revision' = ${aiMcpServers.connectionRevision}
    )`
      )
    )
  const byServer = new Map<number, (typeof aiMcpValues.$inferSelect)[]>()
  for (const { value } of rows) {
    const list = byServer.get(value.serverId) ?? []
    list.push(value)
    byServer.set(value.serverId, list)
  }
  return servers.map(server => editorFromRows(server, scope, target, byServer.get(server.id) ?? []))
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
  values: Record<string, string>,
  connectionRevision?: string
) {
  const [server] = await db.select().from(aiMcpServers).where(eq(aiMcpServers.id, serverId))
  if (!server) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  if (connectionRevision !== undefined && server.connectionRevision !== connectionRevision) throw connectionChanged()
  const id = scopeId(scope, target)
  if (id === undefined) throw new ServiceError(400, 'VALIDATION_ERROR', 'Missing scope')
  const submitted = protectAuthenticationFields(server.fields, server.headers).filter(field =>
    Object.hasOwn(values, field.key)
  )
  if (!submitted.length) return
  const rows = await Promise.all(
    submitted.map(async field => {
      const value = values[field.key].trim()
      const secret = field.type === 'secret'
      return { key: field.key, value: value && secret ? await encryptData(value) : value, secret }
    })
  )
  const empty = rows.filter(row => !row.value).map(row => row.key)
  const [, , current] = await db.batch([
    db
      .delete(aiMcpValues)
      .where(
        and(
          eq(aiMcpValues.serverId, serverId),
          eq(aiMcpValues.scope, scope),
          eq(aiMcpValues.scopeId, id),
          inArray(aiMcpValues.key, empty),
          sameRevision(server)
        )
      ),
    db.run(sql`insert into ai_mcp_values (server_id, scope, scope_id, key, value, is_encrypted, created_by_id, updated_by_id)
      select ${serverId}, ${scope}, ${id}, value ->> 'key', value ->> 'value', value ->> 'secret', ${actor.userId}, ${actor.userId}
      from json_each(${JSON.stringify(rows.filter(row => row.value))})
      where ${sameRevision(server)}
      on conflict (server_id, scope, scope_id, key) do update set value = excluded.value,
        is_encrypted = excluded.is_encrypted, updated_by_id = excluded.updated_by_id, updated_at = ${Date.now()}`),
    db
      .select({ id: aiMcpServers.id })
      .from(aiMcpServers)
      .where(and(eq(aiMcpServers.id, serverId), eq(aiMcpServers.connectionRevision, server.connectionRevision)))
  ])
  if (!current.length) throw connectionChanged()
}

// ---------------------------------------------------------------- servers

const isHeaderTemplate = (value: string) => /^(?:(?:Bearer|Basic) )?\{\{\s*[a-z][a-z0-9_]*\s*\}\}$/i.test(value)

const serverView = (row: ServerRow, agentCount: number, canEdit = true): AiMcpServerView => ({
  id: row.id,
  name: row.name,
  description: row.description,
  transport: row.transport,
  url: canEdit ? row.url : (URL.parse(row.url)?.origin ?? ''),
  headers: canEdit
    ? row.headers.map(({ name, value, encrypted }) => {
        const masked = Boolean(value) && (encrypted || !isHeaderTemplate(value))
        return { name, value: masked ? '' : value, isSet: Boolean(masked) }
      })
    : [],
  connectionRevision: row.connectionRevision,
  fields: canEdit ? protectAuthenticationFields(row.fields, row.headers) : [],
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

/** Instance servers and their tools for the agent form. */
export function listMcpServerOptions(db: LancityDb) {
  return db
    .select({ id: aiMcpServers.id, name: aiMcpServers.name, tools: aiMcpServers.tools })
    .from(aiMcpServers)
    .where(eq(aiMcpServers.ownerScope, 'instance'))
    .orderBy(asc(aiMcpServers.name), asc(aiMcpServers.id))
}

/** One server with its default values, for its admin page. */
export async function getMcpServer(db: LancityDb, serverId: number) {
  const [row] = await db
    .select({
      server: aiMcpServers,
      agentCount: sql<number>`(select count(*) from ai_agent_mcp_servers a where a.server_id = ai_mcp_servers.id)`
    })
    .from(aiMcpServers)
    .where(instanceServer(serverId))
  if (!row) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  return {
    server: serverView(row.server, Number(row.agentCount)),
    defaults: await valueEditor(db, row.server, 'default', {})
  }
}

export async function saveMcpServer(
  db: LancityDb,
  actor: Actor,
  serverId: number | null,
  input: AiMcpServerFormValues
) {
  return saveMcpConnection(db, actor, serverId, input)
}

const isLiteralHeader = ({ value, encrypted }: AiMcpStoredHeader) =>
  Boolean(value) && !encrypted && !isHeaderTemplate(value)

async function encryptLiteralHeader(header: AiMcpStoredHeader): Promise<AiMcpStoredHeader> {
  if (!isLiteralHeader(header)) return header
  return { ...header, value: await encryptData(header.value), encrypted: true }
}

async function storeHeaders(headers: AiMcpHeader[], previous: AiMcpStoredHeader[]): Promise<AiMcpStoredHeader[]> {
  return Promise.all(
    headers.map(async ({ name, value }) => {
      const stored = previous.find(item => item.name.toLowerCase() === name.toLowerCase())
      if (!value && stored) {
        if (stored.encrypted) return stored
        if (!isHeaderTemplate(stored.value)) value = stored.value
      }
      return encryptLiteralHeader({ name, value })
    })
  )
}

async function saveMcpConnection(
  db: LancityDb,
  actor: Actor,
  serverId: number | null,
  input: AiMcpServerFormValues,
  owner?: McpOwnerRef
) {
  const { connectionRevision: expected, ...settings } = input
  settings.fields = protectAuthenticationFields(input.fields, input.headers)
  const connectionRevision = crypto.randomUUID()
  if (serverId === null) {
    const headers = await storeHeaders(input.headers, [])
    const [created] = await db
      .insert(aiMcpServers)
      .values({
        ...settings,
        ...(owner && ownerColumns(owner)),
        headers,
        connectionRevision,
        createdById: actor.userId,
        updatedById: actor.userId
      })
      .returning({ id: aiMcpServers.id })
    return created.id
  }
  const scope = owner ? and(eq(aiMcpServers.id, serverId), ownerCondition(owner)) : instanceServer(serverId)
  const [server] = await db.select().from(aiMcpServers).where(scope)
  if (!server) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  if (expected !== undefined && server.connectionRevision !== expected) throw connectionChanged()

  const changedDestination = server.url !== input.url || server.transport !== input.transport
  const headers = await storeHeaders(input.headers, changedDestination ? [] : server.headers)
  const keep = changedDestination
    ? []
    : server.fields
        .filter(field => settings.fields.some(next => next.key === field.key && next.type === field.type))
        .map(field => field.key)

  // Commit the new destination and invalidate its old field values together.
  const [updated] = await db.batch([
    db
      .update(aiMcpServers)
      .set({ ...settings, headers, connectionRevision, tools: [], toolsFetchedAt: null, updatedById: actor.userId })
      .where(and(scope, eq(aiMcpServers.connectionRevision, server.connectionRevision)))
      .returning({ id: aiMcpServers.id }),
    db
      .delete(aiMcpValues)
      .where(
        and(
          eq(aiMcpValues.serverId, serverId),
          sameRevision({ id: serverId, connectionRevision }),
          sql`${aiMcpValues.key} not in (select value from json_each(${JSON.stringify(keep)}))`
        )
      )
  ])
  if (!updated.length) throw connectionChanged()
  return serverId
}

export async function deleteMcpServer(db: LancityDb, serverId: number) {
  await db.delete(aiMcpServers).where(instanceServer(serverId))
}

const instanceServer = (serverId: number) => and(eq(aiMcpServers.id, serverId), eq(aiMcpServers.ownerScope, 'instance'))

// ---------------------------------------------------------------- connecting

async function requireCurrentConnection(db: LancityDb, server: Pick<ServerRow, 'id' | 'connectionRevision'>) {
  const [current] = await db
    .select({ id: aiMcpServers.id })
    .from(aiMcpServers)
    .where(and(eq(aiMcpServers.id, server.id), eq(aiMcpServers.connectionRevision, server.connectionRevision)))
  if (!current) throw connectionChanged()
}

/** Open a client for one server with the values of `target`. Throws when a required field has no value. */
export async function connectMcp(
  db: LancityDb,
  server: ServerRow,
  values: Record<string, string>,
  checkAccess?: () => Promise<void>
): Promise<MCPClient> {
  const missing = missingFields(server.fields, values)
  if (missing.length)
    throw new ServiceError(400, 'AI_MCP_FIELDS_MISSING', `Missing values: ${missing.join(', ')}`, { missing })
  const filledUrl = fillTemplate(server.url, values, true)
  const custom = server.ownerScope !== 'instance'
  const url = custom ? customMcpUrl(filledUrl) : URL.parse(filledUrl)
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password)
    throw new ServiceError(400, 'AI_MCP_URL_INVALID', 'The MCP server URL is not valid')
  if (custom) {
    customMcpUrl(server.url)
    await checkCustomMcpHost(url)
  }
  // Upgrade legacy literals on use, without changing the connection or overwriting concurrent edits.
  const headersToSend = server.headers.some(isLiteralHeader)
    ? await Promise.all(server.headers.map(encryptLiteralHeader))
    : server.headers
  if (headersToSend !== server.headers) {
    await db
      .update(aiMcpServers)
      .set({ headers: headersToSend })
      .where(and(eq(aiMcpServers.id, server.id), eq(aiMcpServers.connectionRevision, server.connectionRevision)))
  }
  const entries = await Promise.all(
    headersToSend.map(async header => {
      const value = header.encrypted ? await decryptValue(header.value) : header.value
      return [header.name, fillTemplate(value, values)] as const
    })
  )
  const headers = Object.fromEntries(entries.filter(([name, value]) => value && name.toLowerCase() !== 'host'))
  try {
    return await createMCPClient({
      transport: {
        type: server.transport,
        url: url.href,
        headers,
        redirect: 'error',
        fetch: mcpFetch(url, async () => {
          await checkAccess?.()
          await requireCurrentConnection(db, server)
        })
      }
    })
  } catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(502, 'AI_MCP_CONNECT_FAILED', 'Could not connect to the MCP server')
  }
}

/**
 * Connect with the default values (plus `testValues`, not stored) and cache the server's tool list for choosing
 * tools per agent. `readOnly` is the server's `readOnlyHint`; tools without it will need approval.
 */
export async function loadMcpTools(
  db: LancityDb,
  serverId: number,
  testValues: Record<string, string> = {},
  connectionRevision?: string
): Promise<AiMcpTool[]> {
  const [server] = await db.select().from(aiMcpServers).where(instanceServer(serverId))
  if (!server) throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  if (connectionRevision !== undefined && server.connectionRevision !== connectionRevision) throw connectionChanged()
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
  const client = await connectMcp(db, server, values)
  try {
    const listed = await client.listTools()
    const tools: AiMcpTool[] = listed.tools.map(tool => ({
      name: tool.name,
      description: (tool.description ?? '').slice(0, 1000),
      readOnly: (tool as { annotations?: { readOnlyHint?: boolean } }).annotations?.readOnlyHint === true
    }))
    await db
      .update(aiMcpServers)
      .set({ tools, toolsFetchedAt: new Date() })
      .where(and(eq(aiMcpServers.id, serverId), eq(aiMcpServers.connectionRevision, server.connectionRevision)))
    return tools
  } catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(502, 'AI_MCP_CONNECT_FAILED', 'Could not list MCP tools')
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
  return valueEditors(
    db,
    servers.map(({ server }) => server),
    'agent',
    { agentId }
  )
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
  return valueEditors(db, servers, 'workspace', { workspaceId })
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
  return valueEditors(db, servers, 'user', { workspaceId, userId })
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
    servers: rows.map(row => serverView(row, 0, canEdit)),
    editors: canEdit ? await Promise.all(rows.map(row => valueEditor(db, row, owner.scope, ownerTarget(owner)))) : []
  }
}

/**
 * Servers added outside the admin console run with what a workspace admin, project admin or member typed, so only
 * https URLs are accepted and the switch must be on.
 */
async function assertCustomAllowed(db: LancityDb, input?: AiMcpServerFormValues) {
  if (!(await customMcpEnabled(db)))
    throw new ServiceError(403, 'AI_CUSTOM_MCP_DISABLED', 'Adding MCP servers is turned off')
  if (input) customMcpUrl(input.url)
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
  return saveMcpConnection(db, actor, serverId, input, owner)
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
  testValues: Record<string, string> = {},
  connectionRevision?: string
) {
  await assertCustomAllowed(db)
  const server = await ownedServer(db, owner, serverId)
  if (connectionRevision !== undefined && server.connectionRevision !== connectionRevision) throw connectionChanged()
  return listAndCacheTools(db, server, ownerTarget(owner), testValues)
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
