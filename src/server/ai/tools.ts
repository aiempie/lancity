import type { MCPClient } from '@ai-sdk/mcp'
import { generateImage, tool, type ToolSet } from 'ai'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import {
  aiAgentMcpServers,
  aiAgentSkills,
  aiAgents,
  aiMcpServers,
  aiModels,
  aiProviders,
  aiSkills,
  workspaceAiAgents
} from '@/db/schema/ai'
import { workspaceMembers } from '@/db/schema/workspace'
import { storeChatFile } from '@/server/ai/files'
import { admitCall, type MeterContext } from '@/server/ai/metering'
import { usdToPico } from '@/server/ai/money'
import { createImageModel } from '@/server/ai/provider'
import { getEnv } from '@/server/common/env'
import { decryptValue } from '@/server/instance/encryption'
import { skillCommands } from '@/lib/ai/commands'
import { AI_FUNCTIONS, type AiFunctionContext } from '@/server/ai/functions'
import { connectMcp, customMcpServersFor, missingFields, resolveMcpValues, rowOwner } from '@/server/ai/mcp'
import { requireProjectRole } from '@/server/common/permissions'
import { getWorkspace } from '@/server/workspace/service'
import { aiChartSchema, type AiApprovalMode } from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'

/** What `streamText` / `generateText` need for an agent's tools. Close the MCP clients when the call ends. */
export type AgentTools = {
  tools: ToolSet
  /** Tools that wait for the member's approval: Lancity write functions and MCP tools not marked read-only. */
  approval: Record<string, 'user-approval'>
  /** Tools requiring approval in every mode. */
  requiredApproval: Record<string, 'user-approval'>
  /** Added to the system prompt: the skills the agent can load and MCP servers it could not reach. */
  instructions: string
  /** The agent's skills, for messages that run one as `/command`. */
  skills: { name: string; command: string; content: string }[]
  close: () => Promise<void>
}

/** The chat's chart tool; it only shows data, so it never waits for approval. */
export const CHART_TOOL = 'show_chart'
/** The chat's image tool, when the agent has an image model. */
export const IMAGE_TOOL = 'generate_image'

/** Image sizes the tool offers: square, landscape and portrait. */
const IMAGE_SIZES = ['1024x1024', '1536x1024', '1024x1536'] as const

/**
 * `generate_image` with the agent's image model (an active model of an active provider), metered per image against
 * the agent's budget in the workspace. The image is stored with the chat and shown in the reply; null when the model
 * cannot make images.
 */
async function imageTool(
  db: LancityDb,
  actor: Actor,
  call: { agentId: number; workspaceId: number; workspaceSlug: string; chatId: number; imageModelId: number }
) {
  const [row] = await db
    .select({ model: aiModels, provider: aiProviders, budget: workspaceAiAgents.monthlyBudgetUsd })
    .from(aiModels)
    .innerJoin(aiProviders, and(eq(aiProviders.id, aiModels.providerId), eq(aiProviders.isActive, true)))
    .leftJoin(
      workspaceAiAgents,
      and(eq(workspaceAiAgents.agentId, call.agentId), eq(workspaceAiAgents.workspaceId, call.workspaceId))
    )
    .where(and(eq(aiModels.id, call.imageModelId), eq(aiModels.isActive, true)))
  if (!row) return null
  const apiKey = row.provider.apiKey ? await decryptValue(row.provider.apiKey) : ''
  const model = createImageModel({ type: row.provider.type, apiKey, baseUrl: row.provider.baseUrl }, row.model.modelId)
  if (!model) return null
  const meter: MeterContext = {
    db,
    workspaceId: call.workspaceId,
    agentId: call.agentId,
    modelDbId: row.model.id,
    userId: actor.userId,
    slot: 'chat',
    modelId: row.model.modelId,
    providerType: row.provider.type,
    pricing: { pricingTiers: [], imagePrice: row.model.imagePrice },
    budgetPico: row.budget ? usdToPico(row.budget) : null
  }
  return tool({
    description:
      'Make an image from a description and show it in the chat. Use it when the user asks for a picture, illustration, logo or photo. Write the prompt in English with the subject, style and details; the user sees the image, so do not describe it again at length.',
    inputSchema: z.object({
      prompt: z.string().trim().min(1).max(4000).describe('What the image shows, in English'),
      size: z
        .enum(IMAGE_SIZES)
        .default('1024x1024')
        .describe('1024x1024 square, 1536x1024 landscape, 1024x1536 portrait')
    }),
    execute: async ({ prompt, size }) => {
      const settle = await admitCall(meter)
      try {
        const { image } = await generateImage({ model, prompt, size, n: 1 })
        await settle('completed', undefined, { images: 1 })
        const mediaType = (['image/png', 'image/jpeg', 'image/webp'] as const).find(type => type === image.mediaType)
        const file = await storeChatFile(
          db,
          getEnv().ASSET_BUCKET,
          { userId: actor.userId, workspaceId: call.workspaceId, chatId: call.chatId, slug: call.workspaceSlug },
          {
            name: `image.${(mediaType ?? 'image/png').split('/')[1]}`,
            mediaType: mediaType ?? 'image/png',
            bytes: image.uint8Array
          }
        )
        return { url: file.url, mediaType: file.mediaType }
      } catch (error) {
        await settle('error').catch(() => undefined)
        // The model sees the failure and can tell the user; nothing is thrown at them.
        return { error: error instanceof Error ? error.message : 'The image could not be made' }
      }
    }
  })
}

/** "ask_question" → "Ask question", for MCP tools without a title. */
const humanize = (name: string) => {
  const words = name.replace(/[_-]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Provider tool names allow letters, digits, `_` and `-`, up to 64 characters. */
const toolName = (prefix: string, name: string) => `${prefix}__${name}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)

/**
 * The tools an agent may use for one member in one workspace: its Lancity functions, a `load_skill` tool for its
 * skills, and the allowed tools of its MCP servers with field values resolved for this agent, workspace and member.
 * An agent that allows it also gets every tool of the servers added in the workspace's settings, the chat project's
 * settings and (for members, not guests) the member's own settings. A server whose required values are missing, or
 * that cannot be reached, is left out and named in `instructions`.
 */
export async function buildAgentTools(
  db: LancityDb,
  actor: Actor,
  call: { agentId: number; workspaceId: number; workspaceSlug: string; projectId: number | null; chatId?: number }
): Promise<AgentTools> {
  const [[agent], skills, servers] = await Promise.all([
    db
      .select({
        functions: aiAgents.functions,
        imageModelId: aiAgents.imageModelId,
        allowCustomMcp: aiAgents.allowCustomMcp
      })
      .from(aiAgents)
      .where(eq(aiAgents.id, call.agentId)),
    db
      .select({ name: aiSkills.name, description: aiSkills.description, content: aiSkills.content })
      .from(aiAgentSkills)
      .innerJoin(aiSkills, and(eq(aiSkills.id, aiAgentSkills.skillId), eq(aiSkills.isActive, true)))
      .where(eq(aiAgentSkills.agentId, call.agentId))
      .orderBy(asc(aiSkills.name)),
    db
      .select({ server: aiMcpServers, allowed: aiAgentMcpServers.tools })
      .from(aiAgentMcpServers)
      .innerJoin(
        aiMcpServers,
        and(
          eq(aiMcpServers.id, aiAgentMcpServers.serverId),
          eq(aiMcpServers.isActive, true),
          eq(aiMcpServers.ownerScope, 'instance')
        )
      )
      .where(eq(aiAgentMcpServers.agentId, call.agentId))
      .orderBy(asc(aiMcpServers.id))
  ])
  const tools: ToolSet = {}
  const approval: Record<string, 'user-approval'> = {}
  const requiredApproval: Record<string, 'user-approval'> = {}
  const notes: string[] = []
  const clients: MCPClient[] = []

  const context: AiFunctionContext = { db, actor, workspaceSlug: call.workspaceSlug, projectId: call.projectId }
  for (const fn of AI_FUNCTIONS.filter(item => agent?.functions.includes(item.name))) {
    tools[fn.name] = tool({
      description: fn.description,
      inputSchema: fn.inputSchema,
      execute: async (input: unknown) => {
        try {
          return await fn.execute(context, input)
        } catch (error) {
          // The model sees the failure and can explain it or try again; nothing is thrown at the user.
          return { error: error instanceof Error ? error.message : 'The function failed' }
        }
      }
    })
    if (fn.kind === 'write') approval[fn.name] = 'user-approval'
  }

  // Charts are drawn by the chat from the data, so the model never draws them in text.
  tools[CHART_TOOL] = tool({
    description:
      'Show a chart in the chat (line, bar, area or pie) from data you have, such as numbers found with other tools. Use it whenever the user asks for a chart or a graph; never draw charts with text or code blocks. Write your explanation as text as usual.',
    inputSchema: aiChartSchema,
    execute: async () => ({ shown: true })
  })

  // Images, when the agent has an image model and the reply belongs to a chat (the image is kept with it).
  if (agent?.imageModelId && call.chatId) {
    const image = await imageTool(db, actor, { ...call, chatId: call.chatId, imageModelId: agent.imageModelId })
    if (image) tools[IMAGE_TOOL] = image
  }

  if (skills.length) {
    tools.load_skill = tool({
      description: 'Load the full instructions of one of your skills by name before doing a task it covers.',
      inputSchema: z.object({ name: z.string().describe('The skill name, exactly as listed') }),
      execute: async ({ name }) =>
        skills.find(skill => skill.name === name)?.content ?? { error: `No skill named ${name}` }
    })
    notes.push(
      'You have these skills. Before a task one of them covers, call load_skill with its name and follow it:',
      ...skills.map(skill => `- ${skill.name}: ${skill.description}`)
    )
  }

  const custom = agent?.allowCustomMcp
    ? await customMcpServersFor(db, {
        workspaceId: call.workspaceId,
        projectId: call.projectId,
        userId: actor.userId,
        withUser: (await memberRole(db, call.workspaceId, actor.userId)) >= EUserRole.MEMBER
      })
    : []
  const all = [...servers, ...custom.map(server => ({ server, allowed: { all: true, names: [] as string[] } }))]
  const prefixes = new Set<string>()
  for (const { server, allowed } of all) {
    try {
      const owner = rowOwner(server)
      const values = await resolveMcpValues(db, server, {
        agentId: call.agentId,
        workspaceId: call.workspaceId,
        projectId: owner?.scope === 'project' ? owner.projectId : undefined,
        userId: actor.userId
      })
      if (missingFields(server.fields, values).length) {
        notes.push(`The ${server.name} tools are unavailable: some of its settings are not filled in.`)
        continue
      }
      const checkAccess =
        owner &&
        (async () => {
          if (owner.scope === 'project') {
            await requireProjectRole(db, actor, call.workspaceSlug, owner.projectId, [
              EUserRole.ADMIN,
              EUserRole.MEMBER,
              EUserRole.GUEST
            ])
          } else {
            await getWorkspace(
              db,
              actor,
              call.workspaceSlug,
              owner.scope === 'user' ? EUserRole.MEMBER : EUserRole.GUEST
            )
          }
        })
      const client = await connectMcp(db, server, values, checkAccess ?? undefined)
      clients.push(client)
      const remote = await client.tools()
      const base =
        server.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `mcp${server.id}`
      // Two servers with the same name (an admin's GitHub and a member's) must not overwrite each other's tools.
      const prefix = owner
        ? `custom_mcp_${server.id}_${server.connectionRevision.slice(0, 13)}`
        : prefixes.has(base)
          ? `${base}_${server.id}`
          : base
      prefixes.add(prefix)
      for (const [name, item] of Object.entries(remote)) {
        if (!allowed.all && !allowed.names.includes(name)) continue
        const key = toolName(prefix, name)
        if (Object.hasOwn(tools, key)) continue
        // The chat shows the title: the server's own, else the tool name in words, with the server's name.
        tools[key] = { ...item, title: `${item.title || humanize(name)} · ${server.name}` }
        const readOnly =
          (item as { metadata?: { annotations?: { readOnlyHint?: boolean } } }).metadata?.annotations?.readOnlyHint ===
          true
        if (owner) requiredApproval[key] = 'user-approval'
        else if (!readOnly) approval[key] = 'user-approval'
      }
    } catch (error) {
      console.error('[ai-tools] MCP server unavailable', {
        serverId: server.id,
        error: error instanceof Error ? error.name : 'unknown'
      })
      notes.push(`The ${server.name} tools are unavailable right now.`)
    }
  }

  return {
    tools,
    approval,
    requiredApproval,
    instructions: notes.join('\n'),
    skills: skillCommands(skills).map(skill => ({ name: skill.name, command: skill.command, content: skill.content })),
    close: async () => {
      await Promise.all(clients.map(client => client.close().catch(() => undefined)))
    }
  }
}

/** The member's active role in the workspace, 0 when they are not a member. */
async function memberRole(db: LancityDb, workspaceId: number, userId: number) {
  const [row] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.memberId, userId),
        eq(workspaceMembers.isActive, true),
        isNull(workspaceMembers.deletedAt)
      )
    )
  return row?.role ?? 0
}

/**
 * The approvals of one reply for the chat's approval mode: `ask` before every function and MCP tool (loading a skill
 * only reads the agent's own instructions and a chart only shows data), `auto` for writes and `yolo` for tools
 * that always require approval. Custom MCP tools require approval in every mode.
 */
export function approvalsFor(tools: AgentTools, mode: AiApprovalMode): Record<string, 'user-approval'> {
  if (mode === 'yolo') return tools.requiredApproval
  if (mode === 'auto') return { ...tools.approval, ...tools.requiredApproval }
  return Object.fromEntries(
    Object.keys(tools.tools)
      .filter(name => name !== 'load_skill' && name !== CHART_TOOL)
      .map(name => [name, 'user-approval' as const])
  )
}
