import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import {
  aiAgentMcpServers,
  aiAgentModels,
  aiAgentSkills,
  aiAgents,
  aiMcpServers,
  aiModels,
  aiProviders,
  aiSkills,
  aiUsage,
  workspaceAiAgents
} from '@/db/schema/ai'
import { AI_FUNCTIONS } from '@/server/ai/functions'
import { workspaces } from '@/db/schema/workspace'
import { picoToUsd } from '@/server/ai/money'
import { fetchCatalogPrices, listCatalogSources } from '@/server/ai/pricing'
import { listRemoteModels, type ProviderCredentials } from '@/server/ai/provider'
import { usagePeriod } from '@/server/ai/metering'
import { isIntegrityError, ServiceError } from '@/server/common/errors'
import { decryptValue, encryptData } from '@/server/instance/encryption'
import { requireInstanceAdmin } from '@/server/instance/permissions'
import type { Actor } from '@/types/auth/schema'
import type {
  AiAgentFormValues,
  AiAgentModelOption,
  AiAgentView,
  AiModelFormValues,
  AiModelView,
  AiProviderFormValues,
  AiProviderView,
  AiRemoteModel,
  AiSkillFormValues,
  AiSkillView,
  AiUsageRow,
  WorkspaceAiAgentsInput,
  WorkspaceAiAgentView
} from '@/types/ai/schema'
import type { LancityDb } from '@/types/database/schema'

const notFound = (what: string) => new ServiceError(404, 'NOT_FOUND', `${what} not found`)
const blankToNull = (value: string | undefined) => (value ? value : null)

/** `sk-…cdef`: enough to recognise a key without revealing it. */
export function maskKey(key: string) {
  if (!key) return ''
  return key.length <= 8 ? '••••' : `${key.slice(0, 3)}…${key.slice(-4)}`
}

// ---------------------------------------------------------------- providers

export async function listProviders(db: LancityDb): Promise<AiProviderView[]> {
  const rows = await db
    .select({
      provider: aiProviders,
      // Qualified by hand: drizzle drops the table name of a column in a single-table select.
      modelCount: sql<number>`(select count(*) from ai_models m where m.provider_id = ai_providers.id)`
    })
    .from(aiProviders)
    .orderBy(asc(aiProviders.sortOrder), asc(aiProviders.id))
  return Promise.all(
    rows.map(async ({ provider, modelCount }) => {
      const key = provider.apiKey ? await decryptValue(provider.apiKey).catch(() => '') : ''
      return {
        id: provider.id,
        name: provider.name,
        type: provider.type,
        apiKeyPreview: maskKey(key),
        hasApiKey: Boolean(provider.apiKey),
        baseUrl: provider.baseUrl ?? '',
        isActive: provider.isActive,
        modelCount: Number(modelCount)
      }
    })
  )
}

export async function getProvider(db: LancityDb, providerId: number): Promise<AiProviderView> {
  const provider = (await listProviders(db)).find(item => item.id === providerId)
  if (!provider) throw notFound('Provider')
  return provider
}

/** The provider with its API key decrypted, for calls from the server only. */
export async function providerCredentials(
  db: LancityDb,
  providerId: number
): Promise<ProviderCredentials & { id: number }> {
  const [row] = await db.select().from(aiProviders).where(eq(aiProviders.id, providerId)).limit(1)
  if (!row) throw notFound('Provider')
  return { id: row.id, type: row.type, baseUrl: row.baseUrl, apiKey: row.apiKey ? await decryptValue(row.apiKey) : '' }
}

/** Create (`providerId` null) or update a provider. A blank API key on update keeps the stored one. */
export async function saveProvider(
  db: LancityDb,
  actor: Actor,
  providerId: number | null,
  input: AiProviderFormValues
) {
  await requireInstanceAdmin(db, actor)
  const values = {
    name: input.name,
    type: input.type,
    baseUrl: input.type === 'openai_compatible' ? blankToNull(input.baseUrl) : null,
    isActive: input.isActive,
    updatedById: actor.userId,
    ...(input.apiKey ? { apiKey: await encryptData(input.apiKey) } : {})
  }
  if (providerId === null) {
    if (!input.apiKey && input.type !== 'openai_compatible')
      throw new ServiceError(400, 'AI_PROVIDER_KEY_REQUIRED', 'An API key is required')
    const [created] = await db
      .insert(aiProviders)
      .values({ ...values, createdById: actor.userId })
      .returning({ id: aiProviders.id })
    return created.id
  }
  const [updated] = await db
    .update(aiProviders)
    .set(values)
    .where(eq(aiProviders.id, providerId))
    .returning({ id: aiProviders.id })
  if (!updated) throw notFound('Provider')
  return updated.id
}

/** Deleting a provider deletes its models, and with them the agents' use of those models. */
export async function deleteProvider(db: LancityDb, actor: Actor, providerId: number) {
  await requireInstanceAdmin(db, actor)
  await db.delete(aiProviders).where(eq(aiProviders.id, providerId))
}

/** Models the provider's API lists, minus those already added. */
export async function fetchRemoteModels(db: LancityDb, actor: Actor, providerId: number): Promise<AiRemoteModel[]> {
  await requireInstanceAdmin(db, actor)
  const [remote, existing] = await Promise.all([
    providerCredentials(db, providerId).then(provider => listRemoteModels(provider)),
    db.select({ modelId: aiModels.modelId }).from(aiModels).where(eq(aiModels.providerId, providerId))
  ])
  const known = new Set(existing.map(row => row.modelId))
  return remote.filter(item => !known.has(item.modelId))
}

// ---------------------------------------------------------------- models

const modelView = (row: typeof aiModels.$inferSelect): AiModelView => ({
  id: row.id,
  providerId: row.providerId,
  modelId: row.modelId,
  label: row.label,
  inputPrice: row.inputPrice,
  outputPrice: row.outputPrice,
  cacheReadPrice: row.cacheReadPrice,
  cacheWritePrice: row.cacheWritePrice,
  pricingTiers: row.pricingTiers,
  pricingSource: row.pricingSource,
  pricingFetchedAt: row.pricingFetchedAt?.toISOString() ?? null,
  supportsTools: row.supportsTools,
  supportsWebSearch: row.supportsWebSearch,
  contextWindow: row.contextWindow,
  imagePrice: row.imagePrice,
  isActive: row.isActive
})

export async function listModels(db: LancityDb, providerId: number): Promise<AiModelView[]> {
  const rows = await db
    .select()
    .from(aiModels)
    .where(eq(aiModels.providerId, providerId))
    .orderBy(asc(aiModels.sortOrder), asc(aiModels.modelId))
  return rows.map(modelView)
}

/** Create (`modelDbId` null) or update a model with the prices given (blank prices are free). */
export async function saveModel(db: LancityDb, actor: Actor, modelDbId: number | null, input: AiModelFormValues) {
  await requireInstanceAdmin(db, actor)
  const values = {
    providerId: input.providerId,
    modelId: input.modelId,
    label: input.label,
    inputPrice: blankToNull(input.inputPrice),
    outputPrice: blankToNull(input.outputPrice),
    cacheReadPrice: blankToNull(input.cacheReadPrice),
    cacheWritePrice: blankToNull(input.cacheWritePrice),
    pricingTiers: input.pricingTiers
      .map(tier => ({
        inputTokens: tier.inputTokens,
        inputPrice: blankToNull(tier.inputPrice),
        outputPrice: blankToNull(tier.outputPrice),
        cacheReadPrice: blankToNull(tier.cacheReadPrice),
        cacheWritePrice: blankToNull(tier.cacheWritePrice)
      }))
      .sort((a, b) => a.inputTokens - b.inputTokens),
    supportsTools: input.supportsTools,
    supportsWebSearch: input.supportsWebSearch,
    contextWindow: input.contextWindow,
    imagePrice: blankToNull(input.imagePrice),
    isActive: input.isActive,
    updatedById: actor.userId
  }
  try {
    if (modelDbId === null) {
      const [created] = await db
        .insert(aiModels)
        .values({ ...values, createdById: actor.userId })
        .returning({ id: aiModels.id })
      return created.id
    }
    const [updated] = await db
      .update(aiModels)
      .set(values)
      .where(and(eq(aiModels.id, modelDbId), eq(aiModels.providerId, input.providerId)))
      .returning({ id: aiModels.id })
    if (!updated) throw notFound('Model')
    return updated.id
  } catch (error) {
    if (isIntegrityError(error)) throw new ServiceError(409, 'AI_MODEL_EXISTS', 'The provider already has this model')
    throw error
  }
}

export async function deleteModel(db: LancityDb, actor: Actor, modelDbId: number) {
  await requireInstanceAdmin(db, actor)
  await db.delete(aiModels).where(eq(aiModels.id, modelDbId))
}

/** Add models picked from the provider's list; ones already there are skipped. Returns how many were added. */
export async function addModels(db: LancityDb, actor: Actor, providerId: number, models: AiRemoteModel[]) {
  await requireInstanceAdmin(db, actor)
  if (!models.length) return 0
  const added = await db
    .insert(aiModels)
    .values(
      models.map(item => ({
        providerId,
        modelId: item.modelId,
        label: item.label === item.modelId ? '' : item.label,
        createdById: actor.userId,
        updatedById: actor.userId
      }))
    )
    .onConflictDoNothing()
    .returning({ id: aiModels.id })
  return added.length
}

/**
 * Prices of one model from the public catalog, for the model dialog to fill in. Nothing is saved: the admin checks
 * the prices and saves the dialog. See `fetchCatalogPrices` for `source` and `catalogModelId`.
 */
export async function catalogPricesForModel(
  db: LancityDb,
  actor: Actor,
  providerId: number,
  lookup: { modelId: string; source?: string; catalogModelId?: string }
) {
  await requireInstanceAdmin(db, actor)
  const [provider] = await db
    .select({ type: aiProviders.type, baseUrl: aiProviders.baseUrl })
    .from(aiProviders)
    .where(eq(aiProviders.id, providerId))
  if (!provider) throw notFound('Provider')
  const result = await fetchCatalogPrices(provider, lookup)
  if (result.ok) return { prices: result.prices, sourceName: result.sourceName, catalogModelId: result.catalogModelId }
  if (result.reason === 'catalog-unavailable')
    throw new ServiceError(503, 'AI_PRICE_CATALOG_UNAVAILABLE', 'The price catalog could not be loaded')
  if (result.reason === 'source-not-found')
    throw new ServiceError(404, 'AI_PRICE_SOURCE_NOT_FOUND', 'Pick a price source for this provider')
  throw new ServiceError(404, 'AI_PRICES_NOT_FOUND', 'The price catalog has no prices for this model')
}

/** Catalog providers the admin can pick as the price source of a model. */
export async function catalogSources(db: LancityDb, actor: Actor) {
  await requireInstanceAdmin(db, actor)
  return listCatalogSources().catch(() => [])
}

// ---------------------------------------------------------------- agents

/** Every model with its provider, for the agent form and the members' pickers. */
export async function listModelOptions(db: LancityDb, onlyUsable = false): Promise<AiAgentModelOption[]> {
  const rows = await db
    .select({
      id: aiModels.id,
      modelId: aiModels.modelId,
      label: aiModels.label,
      providerName: aiProviders.name,
      providerType: aiProviders.type
    })
    .from(aiModels)
    .innerJoin(aiProviders, eq(aiProviders.id, aiModels.providerId))
    .where(onlyUsable ? and(eq(aiModels.isActive, true), eq(aiProviders.isActive, true)) : undefined)
    .orderBy(asc(aiProviders.sortOrder), asc(aiProviders.id), asc(aiModels.sortOrder), asc(aiModels.modelId))
  return rows
}

/** Pass an ID to load only that agent and its associations. */
export async function listAgents(db: LancityDb, agentId?: number): Promise<AiAgentView[]> {
  const [agents, links, counts, skills, servers] = await db.batch([
    db
      .select()
      .from(aiAgents)
      .where(agentId === undefined ? undefined : eq(aiAgents.id, agentId))
      .orderBy(asc(aiAgents.sortOrder), asc(aiAgents.id)),
    db
      .select({
        agentId: aiAgentModels.agentId,
        id: aiModels.id,
        modelId: aiModels.modelId,
        label: aiModels.label,
        providerName: aiProviders.name,
        providerType: aiProviders.type
      })
      .from(aiAgentModels)
      .innerJoin(aiModels, eq(aiModels.id, aiAgentModels.modelId))
      .innerJoin(aiProviders, eq(aiProviders.id, aiModels.providerId))
      .where(agentId === undefined ? undefined : eq(aiAgentModels.agentId, agentId))
      .orderBy(asc(aiAgentModels.sortOrder), asc(aiAgentModels.id)),
    db
      .select({ agentId: workspaceAiAgents.agentId, total: count() })
      .from(workspaceAiAgents)
      .where(agentId === undefined ? undefined : eq(workspaceAiAgents.agentId, agentId))
      .groupBy(workspaceAiAgents.agentId),
    db
      .select()
      .from(aiAgentSkills)
      .where(agentId === undefined ? undefined : eq(aiAgentSkills.agentId, agentId)),
    db
      .select()
      .from(aiAgentMcpServers)
      .where(agentId === undefined ? undefined : eq(aiAgentMcpServers.agentId, agentId))
      .orderBy(asc(aiAgentMcpServers.id))
  ])
  return agents.map(agent => ({
    id: agent.id,
    name: agent.name,
    description: agent.description,
    systemPrompt: agent.systemPrompt,
    temperature: agent.temperature,
    maxOutputTokens: agent.maxOutputTokens,
    imageModelId: agent.imageModelId,
    allowCustomMcp: agent.allowCustomMcp,
    isActive: agent.isActive,
    models: links
      .filter(link => link.agentId === agent.id)
      .map(link => ({
        id: link.id,
        modelId: link.modelId,
        label: link.label,
        providerName: link.providerName,
        providerType: link.providerType
      })),
    skillIds: skills.filter(link => link.agentId === agent.id).map(link => link.skillId),
    mcpServers: servers
      .filter(link => link.agentId === agent.id)
      .map(link => ({ serverId: link.serverId, tools: link.tools })),
    functions: agent.functions,
    workspaceCount: counts.find(row => row.agentId === agent.id)?.total ?? 0
  }))
}

/** Create (`agentId` null) or update an agent and replace its model list, in the order given. */
export async function saveAgent(db: LancityDb, actor: Actor, agentId: number | null, input: AiAgentFormValues) {
  await requireInstanceAdmin(db, actor)
  const modelIds = [...new Set(input.modelIds)]
  const skillIds = [...new Set(input.skillIds)]
  const serverIds = [...new Set(input.mcpServers.map(item => item.serverId))]
  // One D1 round trip, with independent checks in the same order as the old validation.
  if (modelIds.length || skillIds.length || serverIds.length) {
    const checks = await db.batch([
      db
        .select({ id: aiModels.id })
        .from(aiModels)
        .where(sql`${aiModels.id} in (select value from json_each(${JSON.stringify(modelIds)}))`),
      db
        .select({ id: aiSkills.id })
        .from(aiSkills)
        .where(sql`${aiSkills.id} in (select value from json_each(${JSON.stringify(skillIds)}))`),
      db
        .select({ id: aiMcpServers.id })
        .from(aiMcpServers)
        .where(
          and(
            sql`${aiMcpServers.id} in (select value from json_each(${JSON.stringify(serverIds)}))`,
            eq(aiMcpServers.ownerScope, 'instance')
          )
        )
    ])
    if (checks[0].length !== modelIds.length) throw notFound('Model')
    if (checks[1].length !== skillIds.length) throw notFound('Skill')
    if (checks[2].length !== serverIds.length) throw notFound('MCP server')
  }
  const known = new Set(AI_FUNCTIONS.map(item => item.name))
  const functions = [...new Set(input.functions)].filter(name => known.has(name))
  const values = {
    name: input.name,
    description: input.description,
    systemPrompt: input.systemPrompt,
    temperature: input.temperature,
    maxOutputTokens: input.maxOutputTokens,
    functions,
    imageModelId: input.imageModelId,
    allowCustomMcp: input.allowCustomMcp,
    isActive: input.isActive,
    updatedById: actor.userId
  }
  let id = agentId
  if (id === null) {
    const [created] = await db
      .insert(aiAgents)
      .values({ ...values, createdById: actor.userId })
      .returning({ id: aiAgents.id })
    id = created.id
  } else {
    const [updated] = await db.update(aiAgents).set(values).where(eq(aiAgents.id, id)).returning({ id: aiAgents.id })
    if (!updated) throw notFound('Agent')
  }
  const agent = id
  await db.batch([
    db.delete(aiAgentModels).where(eq(aiAgentModels.agentId, agent)),
    db.delete(aiAgentSkills).where(eq(aiAgentSkills.agentId, agent)),
    db.delete(aiAgentMcpServers).where(eq(aiAgentMcpServers.agentId, agent)),
    ...(skillIds.length
      ? [db.insert(aiAgentSkills).values(skillIds.map(skillId => ({ agentId: agent, skillId })))]
      : []),
    ...(serverIds.length
      ? [
          db.insert(aiAgentMcpServers).values(
            serverIds.map(serverId => ({
              agentId: agent,
              serverId,
              tools: input.mcpServers.find(item => item.serverId === serverId)!.tools
            }))
          )
        ]
      : []),
    ...(modelIds.length
      ? [
          db
            .insert(aiAgentModels)
            .values(modelIds.map((modelId, sortOrder) => ({ agentId: agent, modelId, sortOrder })))
        ]
      : []),
    // A workspace default model the agent no longer has goes back to the agent's first model.
    db
      .update(workspaceAiAgents)
      .set({ defaultModelId: null })
      .where(
        and(
          eq(workspaceAiAgents.agentId, agent),
          modelIds.length
            ? sql`${workspaceAiAgents.defaultModelId} not in (${sql.join(
                modelIds.map(item => sql`${item}`),
                sql`, `
              )})`
            : sql`1 = 1`
        )
      )
  ] as never)
  return agent
}

export async function deleteAgent(db: LancityDb, actor: Actor, agentId: number) {
  await requireInstanceAdmin(db, actor)
  await db.delete(aiAgents).where(eq(aiAgents.id, agentId))
}

// ---------------------------------------------------------------- skills

/** Only the fields used by the agent's skill picker. */
export function listSkillOptions(db: LancityDb) {
  return db
    .select({ id: aiSkills.id, name: aiSkills.name, description: aiSkills.description })
    .from(aiSkills)
    .orderBy(asc(aiSkills.name), asc(aiSkills.id))
}

export async function listSkills(db: LancityDb): Promise<AiSkillView[]> {
  const rows = await db
    .select({
      skill: aiSkills,
      // Qualified by hand: drizzle drops the table name of a column in a single-table select.
      agentCount: sql<number>`(select count(*) from ai_agent_skills a where a.skill_id = ai_skills.id)`
    })
    .from(aiSkills)
    .orderBy(asc(aiSkills.name), asc(aiSkills.id))
  return rows.map(({ skill, agentCount }) => ({
    id: skill.id,
    name: skill.name,
    description: skill.description,
    content: skill.content,
    isActive: skill.isActive,
    agentCount: Number(agentCount)
  }))
}

export async function saveSkill(db: LancityDb, actor: Actor, skillId: number | null, input: AiSkillFormValues) {
  await requireInstanceAdmin(db, actor)
  if (skillId === null) {
    const [created] = await db
      .insert(aiSkills)
      .values({ ...input, createdById: actor.userId, updatedById: actor.userId })
      .returning({ id: aiSkills.id })
    return created.id
  }
  const [updated] = await db
    .update(aiSkills)
    .set({ ...input, updatedById: actor.userId })
    .where(eq(aiSkills.id, skillId))
    .returning({ id: aiSkills.id })
  if (!updated) throw notFound('Skill')
  return updated.id
}

export async function deleteSkill(db: LancityDb, actor: Actor, skillId: number) {
  await requireInstanceAdmin(db, actor)
  await db.delete(aiSkills).where(eq(aiSkills.id, skillId))
}

// ---------------------------------------------------------------- workspaces

/** Agents assigned to a workspace with their budget, default model and this month's spend. */
export async function listWorkspaceAgents(
  db: LancityDb,
  workspaceId: number,
  period = usagePeriod()
): Promise<WorkspaceAiAgentView[]> {
  const rows = await db
    .select({
      agentId: workspaceAiAgents.agentId,
      agentName: aiAgents.name,
      monthlyBudgetUsd: workspaceAiAgents.monthlyBudgetUsd,
      defaultModelId: workspaceAiAgents.defaultModelId,
      usedPico: sql<number>`(select coalesce(sum(u.cost_pico), 0) from ai_usage u where u.workspace_id = workspace_ai_agents.workspace_id
        and u.agent_id = workspace_ai_agents.agent_id and u.period = ${period})`
    })
    .from(workspaceAiAgents)
    .innerJoin(aiAgents, eq(aiAgents.id, workspaceAiAgents.agentId))
    .where(eq(workspaceAiAgents.workspaceId, workspaceId))
    .orderBy(asc(aiAgents.sortOrder), asc(aiAgents.id))
  return rows.map(({ usedPico, ...row }) => ({ ...row, usedUsd: picoToUsd(usedPico) }))
}

/** Replace the agents of a workspace. A default model must be one of the agent's models. */
export async function setWorkspaceAgents(db: LancityDb, actor: Actor, input: WorkspaceAiAgentsInput) {
  await requireInstanceAdmin(db, actor)
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId))
  if (!workspace) throw notFound('Workspace')
  const agentIds = input.agents.map(item => item.agentId)
  const links = agentIds.length
    ? await db
        .select({ agentId: aiAgentModels.agentId, modelId: aiAgentModels.modelId })
        .from(aiAgentModels)
        .where(inArray(aiAgentModels.agentId, agentIds))
    : []
  const agents = agentIds.length
    ? await db.select({ id: aiAgents.id }).from(aiAgents).where(inArray(aiAgents.id, agentIds))
    : []
  if (agents.length !== new Set(agentIds).size) throw notFound('Agent')
  for (const item of input.agents)
    if (
      item.defaultModelId !== null &&
      !links.some(link => link.agentId === item.agentId && link.modelId === item.defaultModelId)
    )
      throw new ServiceError(400, 'AI_MODEL_NOT_IN_AGENT', 'The default model is not one of the agent models')
  await db.batch([
    db.delete(workspaceAiAgents).where(eq(workspaceAiAgents.workspaceId, input.workspaceId)),
    ...(input.agents.length
      ? [
          db.insert(workspaceAiAgents).values(
            input.agents.map(item => ({
              workspaceId: input.workspaceId,
              agentId: item.agentId,
              monthlyBudgetUsd: item.monthlyBudgetUsd || null,
              defaultModelId: item.defaultModelId,
              createdById: actor.userId,
              updatedById: actor.userId
            }))
          )
        ]
      : [])
  ] as never)
}

// ---------------------------------------------------------------- usage

/** Spend per workspace and agent in a month, with the budget where the agent is still assigned. */
export async function usageSummary(db: LancityDb, period: string): Promise<AiUsageRow[]> {
  const rows = await db
    .select({
      workspaceId: aiUsage.workspaceId,
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
      agentId: aiUsage.agentId,
      agentName: sql<string>`coalesce(${aiAgents.name}, '')`,
      calls: count(),
      inputTokens: sql<number>`coalesce(sum(${aiUsage.inputTokens}), 0)`,
      outputTokens: sql<number>`coalesce(sum(${aiUsage.outputTokens}), 0)`,
      usedPico: sql<number>`coalesce(sum(${aiUsage.costPico}), 0)`,
      monthlyBudgetUsd: workspaceAiAgents.monthlyBudgetUsd
    })
    .from(aiUsage)
    .innerJoin(workspaces, eq(workspaces.id, aiUsage.workspaceId))
    .leftJoin(aiAgents, eq(aiAgents.id, aiUsage.agentId))
    .leftJoin(
      workspaceAiAgents,
      and(eq(workspaceAiAgents.workspaceId, aiUsage.workspaceId), eq(workspaceAiAgents.agentId, aiUsage.agentId))
    )
    .where(eq(aiUsage.period, period))
    .groupBy(aiUsage.workspaceId, aiUsage.agentId)
    .orderBy(sql`sum(${aiUsage.costPico}) desc`)
  return rows.map(({ usedPico, workspaceId, ...row }) => ({
    ...row,
    workspaceId: workspaceId!,
    calls: Number(row.calls),
    inputTokens: Number(row.inputTokens),
    outputTokens: Number(row.outputTokens),
    usedUsd: picoToUsd(usedPico)
  }))
}
