import { and, asc, eq, inArray } from 'drizzle-orm'
import {
  aiAgentModels,
  aiAgentSkills,
  aiAgents,
  aiModels,
  aiProviders,
  aiSkills,
  aiUserPreferences,
  workspaceAiAgents
} from '@/db/schema/ai'
import { skillCommands } from '@/lib/ai/commands'
import { usdToPico } from '@/server/ai/money'
import { meterLanguageModel } from '@/server/ai/metering'
import { createLanguageModel, type ProviderLanguageModel } from '@/server/ai/provider'
import { ServiceError } from '@/server/common/errors'
import { decryptValue } from '@/server/instance/encryption'
import { getWorkspace } from '@/server/workspace/service'
import type { Actor } from '@/types/auth/schema'
import {
  AI_DEFAULT_CONTEXT_WINDOW,
  type AiProviderType,
  AI_SLOTS,
  type AiMemberOptions,
  type AiPreferenceInput,
  type AiSlot
} from '@/types/ai/schema'
import type { LancityDb } from '@/types/database/schema'

/** The agents a workspace may use now, each with the models it can run on (active model of an active provider). */
async function usableAgents(db: LancityDb, workspaceId: number) {
  const rows = await db
    .select({
      agentId: aiAgents.id,
      agentName: aiAgents.name,
      description: aiAgents.description,
      defaultModelId: workspaceAiAgents.defaultModelId,
      budget: workspaceAiAgents.monthlyBudgetUsd,
      id: aiModels.id,
      modelId: aiModels.modelId,
      label: aiModels.label,
      contextWindow: aiModels.contextWindow,
      supportsWebSearch: aiModels.supportsWebSearch,
      providerName: aiProviders.name,
      providerType: aiProviders.type
    })
    .from(workspaceAiAgents)
    .innerJoin(aiAgents, and(eq(aiAgents.id, workspaceAiAgents.agentId), eq(aiAgents.isActive, true)))
    .innerJoin(aiAgentModels, eq(aiAgentModels.agentId, aiAgents.id))
    .innerJoin(aiModels, and(eq(aiModels.id, aiAgentModels.modelId), eq(aiModels.isActive, true)))
    .innerJoin(aiProviders, and(eq(aiProviders.id, aiModels.providerId), eq(aiProviders.isActive, true)))
    .where(eq(workspaceAiAgents.workspaceId, workspaceId))
    .orderBy(asc(aiAgents.sortOrder), asc(aiAgents.id), asc(aiAgentModels.sortOrder), asc(aiAgentModels.id))
  const agents: (AiMemberOptions['agents'][number] & { budget: string | null })[] = []
  for (const row of rows) {
    let agent = agents.find(item => item.id === row.agentId)
    if (!agent) {
      agent = {
        id: row.agentId,
        name: row.agentName,
        description: row.description,
        defaultModelId: null,
        budget: row.budget,
        models: [],
        skills: []
      }
      agents.push(agent)
    }
    agent.models.push({
      id: row.id,
      modelId: row.modelId,
      label: row.label,
      providerName: row.providerName,
      providerType: row.providerType,
      contextWindow: row.contextWindow ?? AI_DEFAULT_CONTEXT_WINDOW,
      supportsWebSearch: row.supportsWebSearch
    })
    if (row.defaultModelId === row.id) agent.defaultModelId = row.id
  }
  // Without a usable default, an agent runs on its first model.
  for (const agent of agents) agent.defaultModelId ??= agent.models[0]?.id ?? null
  return agents
}

type Agents = Awaited<ReturnType<typeof usableAgents>>

/** Whether the workspace has an agent its members can use (otherwise AI is off there). */
export async function workspaceHasAi(db: LancityDb, workspaceId: number) {
  return (await usableAgents(db, workspaceId)).length > 0
}

/**
 * The agent and model a place uses: an explicit pick if it is usable, else the member's saved choice, else the first
 * usable agent with its workspace default model. Null when the workspace has no usable agent.
 */
function choose(
  agents: Agents,
  saved?: { agentId: number; modelId: number | null },
  pick?: { agentId: number; modelId?: number }
) {
  for (const wanted of [pick, saved]) {
    const agent = wanted && agents.find(item => item.id === wanted.agentId)
    if (!agent) continue
    const model =
      agent.models.find(item => item.id === wanted.modelId) ??
      agent.models.find(item => item.id === agent.defaultModelId)
    if (model) return { agent, modelId: model.id }
  }
  const agent = agents[0]
  return agent && agent.defaultModelId ? { agent, modelId: agent.defaultModelId } : null
}

async function savedChoices(db: LancityDb, userId: number, workspaceId: number) {
  return db
    .select({ slot: aiUserPreferences.slot, agentId: aiUserPreferences.agentId, modelId: aiUserPreferences.modelId })
    .from(aiUserPreferences)
    .where(and(eq(aiUserPreferences.userId, userId), eq(aiUserPreferences.workspaceId, workspaceId)))
}

/** What the member can pick in this workspace, and what each place uses now. */
export async function getMemberAiOptions(db: LancityDb, actor: Actor, slug: string): Promise<AiMemberOptions> {
  const { workspace } = await getWorkspace(db, actor, slug)
  const [agents, saved] = await Promise.all([
    usableAgents(db, workspace.id),
    savedChoices(db, actor.userId, workspace.id)
  ])
  const skills = agents.length
    ? await db
        .select({ agentId: aiAgentSkills.agentId, name: aiSkills.name, description: aiSkills.description })
        .from(aiAgentSkills)
        .innerJoin(aiSkills, and(eq(aiSkills.id, aiAgentSkills.skillId), eq(aiSkills.isActive, true)))
        .where(
          inArray(
            aiAgentSkills.agentId,
            agents.map(agent => agent.id)
          )
        )
        .orderBy(asc(aiSkills.name))
    : []
  const slots = Object.fromEntries(
    AI_SLOTS.map(slot => {
      const choice = choose(
        agents,
        saved.find(item => item.slot === slot)
      )
      return [slot, choice ? { agentId: choice.agent.id, modelId: choice.modelId } : null]
    })
  ) as AiMemberOptions['slots']
  return {
    agents: agents.map(agent => ({
      id: agent.id,
      name: agent.name,
      description: agent.description,
      defaultModelId: agent.defaultModelId,
      models: agent.models,
      // The same commands, in the same order, as the chat accepts (`buildAgentTools`).
      skills: skillCommands(skills.filter(skill => skill.agentId === agent.id)).map(skill => ({
        name: skill.name,
        command: skill.command,
        description: skill.description
      }))
    })),
    slots
  }
}

/** Remember the member's agent and model for a place in this workspace. */
export async function saveAiPreference(db: LancityDb, actor: Actor, input: AiPreferenceInput) {
  const { workspace } = await getWorkspace(db, actor, input.workspaceSlug)
  const agent = (await usableAgents(db, workspace.id)).find(item => item.id === input.agentId)
  if (!agent || !agent.models.some(model => model.id === input.modelId))
    throw new ServiceError(404, 'AI_AGENT_UNAVAILABLE', 'This agent or model is not available in the workspace')
  await db
    .insert(aiUserPreferences)
    .values({
      userId: actor.userId,
      workspaceId: workspace.id,
      slot: input.slot,
      agentId: input.agentId,
      modelId: input.modelId
    })
    .onConflictDoUpdate({
      target: [aiUserPreferences.userId, aiUserPreferences.workspaceId, aiUserPreferences.slot],
      set: { agentId: input.agentId, modelId: input.modelId, updatedAt: new Date() }
    })
}

export type PreparedAgent = {
  workspaceId: number
  agent: { id: number; name: string }
  model: ProviderLanguageModel
  /** `ai_models.id` of the model. */
  modelId: number
  modelLabel: string
  /** Input tokens the model accepts. */
  contextWindow: number
  providerType: AiProviderType
  /** The provider's web search is on for this call (asked for, and the model supports it). */
  webSearch: boolean
  /** The model supports the provider's web search, so a chat can turn it on. */
  webSearchAvailable: boolean
  system: string
  temperature: number | undefined
  maxOutputTokens: number | undefined
}

/**
 * Everything a feature needs to call the AI for a member: the chosen agent's prompt and settings, and its model,
 * metered against the workspace budget of the agent. `pick` is an explicit choice from the feature's own picker.
 */
export async function prepareAgent(
  db: LancityDb,
  actor: Actor,
  slug: string,
  slot: AiSlot,
  pick?: { agentId: number; modelId?: number },
  options: { webSearch?: boolean } = {}
): Promise<PreparedAgent> {
  const { workspace } = await getWorkspace(db, actor, slug)
  const [agents, saved] = await Promise.all([
    usableAgents(db, workspace.id),
    savedChoices(db, actor.userId, workspace.id)
  ])
  const choice = choose(
    agents,
    saved.find(item => item.slot === slot),
    pick
  )
  if (!choice) throw new ServiceError(403, 'AI_NOT_AVAILABLE', 'No AI agent is available in this workspace')
  const [row] = await db
    .select({ agent: aiAgents, model: aiModels, provider: aiProviders })
    .from(aiModels)
    .innerJoin(aiProviders, eq(aiProviders.id, aiModels.providerId))
    .innerJoin(aiAgents, eq(aiAgents.id, choice.agent.id))
    .where(eq(aiModels.id, choice.modelId))
    .limit(1)
  if (!row) throw new ServiceError(403, 'AI_NOT_AVAILABLE', 'No AI agent is available in this workspace')
  const apiKey = row.provider.apiKey ? await decryptValue(row.provider.apiKey) : ''
  const webSearch = Boolean(options.webSearch && row.model.supportsWebSearch)
  const base = createLanguageModel(
    { type: row.provider.type, apiKey, baseUrl: row.provider.baseUrl },
    row.model.modelId,
    { webSearch }
  )
  const model = meterLanguageModel(base, {
    db,
    workspaceId: workspace.id,
    agentId: row.agent.id,
    modelDbId: row.model.id,
    userId: actor.userId,
    slot,
    modelId: row.model.modelId,
    providerType: row.provider.type,
    pricing: {
      inputPrice: row.model.inputPrice,
      outputPrice: row.model.outputPrice,
      cacheReadPrice: row.model.cacheReadPrice,
      cacheWritePrice: row.model.cacheWritePrice,
      pricingTiers: row.model.pricingTiers
    },
    budgetPico: choice.agent.budget ? usdToPico(choice.agent.budget) : null
  })
  return {
    workspaceId: workspace.id,
    agent: { id: row.agent.id, name: row.agent.name },
    model,
    modelId: row.model.id,
    modelLabel: row.model.label || row.model.modelId,
    contextWindow: row.model.contextWindow ?? AI_DEFAULT_CONTEXT_WINDOW,
    providerType: row.provider.type,
    webSearch,
    webSearchAvailable: row.model.supportsWebSearch,
    system: row.agent.systemPrompt,
    temperature: row.agent.temperature ?? undefined,
    maxOutputTokens: row.agent.maxOutputTokens ?? undefined
  }
}
