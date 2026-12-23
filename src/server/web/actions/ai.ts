'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import {
  addModels,
  catalogPricesForModel,
  catalogSources,
  deleteAgent,
  deleteModel,
  deleteProvider,
  deleteSkill,
  fetchRemoteModels,
  listAgents,
  listWorkspaceAgents,
  saveAgent,
  saveModel,
  saveProvider,
  saveSkill,
  setWorkspaceAgents
} from '@/server/ai/admin'
import {
  branchChat,
  bulkChats,
  compactChat,
  createChat,
  deleteChat,
  listChats,
  selectChatVersion,
  updateChat
} from '@/server/ai/chat'
import {
  deleteMcpServer,
  deleteOwnedMcpServer,
  listOwnedMcpServers,
  loadMcpTools,
  loadOwnedMcpTools,
  memberMcpEditors,
  saveMcpServer,
  saveMcpValues,
  saveOwnedMcpServer,
  serverInWorkspace,
  workspaceMcpEditors
} from '@/server/ai/mcp'
import { ownedValuesTarget, resolveMcpOwner } from '@/server/ai/mcp-access'
import { updateInstanceConfiguration } from '@/server/instance/configuration'
import { saveDocumentAsPage } from '@/server/ai/documents'
import { createWorkItems, draftWorkItem, pageWorkItems, reviewCycle, triageIntake } from '@/server/ai/planner'
import { countChatShares, revokeShare, shareDocument, unshareDocument, workspaceShares } from '@/server/ai/shares'
import { getUserInstructions, saveUserInstructions } from '@/server/ai/instructions'
import { getMemberAiOptions, saveAiPreference } from '@/server/ai/member'
import { ServiceError } from '@/server/common/errors'
import { getWorkspace } from '@/server/workspace/service'
import { requireInstanceAdmin } from '@/server/instance/permissions'
import { invalidInput, runAction } from '@/server/web/action'
import {
  aiAgentFormSchema,
  aiChatCompactSchema,
  aiChatBulkSchema,
  aiChatCreateSchema,
  aiChatListQuerySchema,
  aiChatMessageRefSchema,
  aiChatUpdateSchema,
  aiCreateWorkItemsSchema,
  aiCycleReviewSchema,
  aiDocumentPageSchema,
  aiDocumentShareSchema,
  aiDraftWorkItemSchema,
  aiIntakeTriageSchema,
  aiPageWorkItemsSchema,
  aiDocumentUnshareSchema,
  aiIdSchema,
  aiMcpConnectionRevisionSchema,
  aiMcpOwnerSchema,
  aiMcpServerFormSchema,
  aiMcpValuesSchema,
  aiModelFormSchema,
  aiPreferenceSchema,
  aiProviderFormSchema,
  aiSkillFormSchema,
  aiUserInstructionsSchema,
  workspaceAiAgentsSchema,
  type AiAgentView,
  type AiChatBranch,
  type AiChatCompaction,
  type AiChatListPage,
  type AiCatalogPrices,
  type AiDocumentShare,
  type AiIntakeTriage,
  type AiWorkItemDraft,
  type AiWorkspaceShare,
  type AiMcpOwnedServers,
  type AiMcpTool,
  type AiMcpValueEditor,
  type AiMemberOptions,
  type AiRemoteModel,
  type AiUserInstructions,
  type WorkspaceAiAgentView
} from '@/types/ai/schema'
import type { ActionResult } from '@/types/common/schema'
import { EUserRole } from '@/types/permission/schema'

const refresh = () => revalidatePath(linkto.admin, 'layout')
const optionalId = aiIdSchema.nullable()

/** Create (`providerId` null) or update a provider. Returns its id. */
export async function saveAiProviderAction(providerId: unknown, input: unknown): Promise<ActionResult<number>> {
  const id = optionalId.safeParse(providerId)
  const parsed = aiProviderFormSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  const result = await runAction((db, actor) => saveProvider(db, actor, id.data, parsed.data))
  if (result.ok) refresh()
  return result
}

export async function deleteAiProviderAction(providerId: unknown): Promise<ActionResult> {
  const id = aiIdSchema.safeParse(providerId)
  if (!id.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await deleteProvider(db, actor, id.data)
    return undefined
  })
  if (result.ok) refresh()
  return result
}

/** Models the provider API lists that are not added yet. Also checks the API key. */
export async function fetchAiRemoteModelsAction(providerId: unknown): Promise<ActionResult<AiRemoteModel[]>> {
  const id = aiIdSchema.safeParse(providerId)
  if (!id.success) return invalidInput
  return runAction((db, actor) => fetchRemoteModels(db, actor, id.data))
}

const remoteModelsSchema = z
  .array(z.object({ modelId: z.string().trim().min(1).max(255), label: z.string().max(255) }))
  .min(1)
  .max(500)

export async function addAiModelsAction(providerId: unknown, models: unknown): Promise<ActionResult<number>> {
  const id = aiIdSchema.safeParse(providerId)
  const parsed = remoteModelsSchema.safeParse(models)
  if (!id.success || !parsed.success) return invalidInput
  const result = await runAction((db, actor) => addModels(db, actor, id.data, parsed.data))
  if (result.ok) refresh()
  return result
}

const catalogLookupSchema = z
  .object({
    modelId: z.string().trim().min(1).max(255),
    source: z.string().trim().max(100).optional(),
    catalogModelId: z.string().trim().max(255).optional()
  })
  .strict()

/** Catalog prices of one model for the model dialog. Saves nothing. */
export async function fetchAiCatalogPricesAction(
  providerId: unknown,
  lookup: unknown
): Promise<ActionResult<{ prices: AiCatalogPrices[string]; sourceName: string; catalogModelId: string }>> {
  const id = aiIdSchema.safeParse(providerId)
  const parsed = catalogLookupSchema.safeParse(lookup)
  if (!id.success || !parsed.success) return invalidInput
  return runAction((db, actor) => catalogPricesForModel(db, actor, id.data, parsed.data))
}

/** Price sources (catalog providers) for the model dialog. */
export async function listAiCatalogSourcesAction(): Promise<ActionResult<{ id: string; name: string }[]>> {
  return runAction((db, actor) => catalogSources(db, actor))
}

export async function saveAiModelAction(modelId: unknown, input: unknown): Promise<ActionResult<number>> {
  const id = optionalId.safeParse(modelId)
  const parsed = aiModelFormSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  const result = await runAction((db, actor) => saveModel(db, actor, id.data, parsed.data))
  if (result.ok) refresh()
  return result
}

export async function deleteAiModelAction(modelId: unknown): Promise<ActionResult> {
  const id = aiIdSchema.safeParse(modelId)
  if (!id.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await deleteModel(db, actor, id.data)
    return undefined
  })
  if (result.ok) refresh()
  return result
}

/** Create (`agentId` null) or update an agent and its models. Returns its id. */
export async function saveAiAgentAction(agentId: unknown, input: unknown): Promise<ActionResult<number>> {
  const id = optionalId.safeParse(agentId)
  const parsed = aiAgentFormSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  const result = await runAction((db, actor) => saveAgent(db, actor, id.data, parsed.data))
  if (result.ok) {
    revalidatePath(linkto.adminAi('agents'))
    if (id.data !== null) revalidatePath(linkto.adminAiAgent(result.data))
  }
  return result
}

export async function deleteAiAgentAction(agentId: unknown): Promise<ActionResult> {
  const id = aiIdSchema.safeParse(agentId)
  if (!id.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await deleteAgent(db, actor, id.data)
    return undefined
  })
  if (result.ok) refresh()
  return result
}

/** What the workspace agents dialog needs: every agent, and this workspace's assignments with this month's spend. */
export async function getWorkspaceAiAgentsAction(
  workspaceId: unknown
): Promise<ActionResult<{ agents: AiAgentView[]; assigned: WorkspaceAiAgentView[] }>> {
  const id = aiIdSchema.safeParse(workspaceId)
  if (!id.success) return invalidInput
  return runAction(async (db, actor) => {
    await requireInstanceAdmin(db, actor)
    const [agents, assigned] = await Promise.all([listAgents(db), listWorkspaceAgents(db, id.data)])
    return { agents, assigned }
  })
}

export async function setWorkspaceAiAgentsAction(input: unknown): Promise<ActionResult> {
  const parsed = workspaceAiAgentsSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await setWorkspaceAgents(db, actor, parsed.data)
    return undefined
  })
  if (result.ok) refresh()
  return result
}

/** The account settings AI tab: what the member can pick in this workspace and what each place uses now. */
export async function getMemberAiOptionsAction(workspaceSlug: unknown): Promise<ActionResult<AiMemberOptions>> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  if (!slug.success) return invalidInput
  return runAction((db, actor) => getMemberAiOptions(db, actor, slug.data))
}

/** The member's custom instructions for the AI (every workspace). */
export async function getAiInstructionsAction(): Promise<ActionResult<AiUserInstructions>> {
  return runAction((db, actor) => getUserInstructions(db, actor))
}

export async function saveAiInstructionsAction(input: unknown): Promise<ActionResult> {
  const parsed = aiUserInstructionsSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await saveUserInstructions(db, actor, parsed.data)
    return undefined
  })
}

export async function saveAiPreferenceAction(input: unknown): Promise<ActionResult> {
  const parsed = aiPreferenceSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await saveAiPreference(db, actor, parsed.data)
    return undefined
  })
}

// ---------------------------------------------------------------- skills

export async function saveAiSkillAction(skillId: unknown, input: unknown): Promise<ActionResult<number>> {
  const id = optionalId.safeParse(skillId)
  const parsed = aiSkillFormSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  const result = await runAction((db, actor) => saveSkill(db, actor, id.data, parsed.data))
  if (result.ok) refresh()
  return result
}

export async function deleteAiSkillAction(skillId: unknown): Promise<ActionResult> {
  const id = aiIdSchema.safeParse(skillId)
  if (!id.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await deleteSkill(db, actor, id.data)
    return undefined
  })
  if (result.ok) refresh()
  return result
}

// ---------------------------------------------------------------- MCP servers

/** Create (`serverId` null) or update an MCP server. Returns its id. */
export async function saveAiMcpServerAction(serverId: unknown, input: unknown): Promise<ActionResult<number>> {
  const id = optionalId.safeParse(serverId)
  const parsed = aiMcpServerFormSchema.safeParse(input)
  if (!id.success || !parsed.success)
    return { ok: false, error: parsed.success ? 'invalidForm' : mcpFormError(parsed.error) }
  if (id.data !== null && parsed.data.connectionRevision === undefined) return invalidInput
  const result = await runAction(async (db, actor) => {
    await requireInstanceAdmin(db, actor)
    return saveMcpServer(db, actor, id.data, parsed.data)
  })
  if (result.ok) refresh()
  return result
}

/** The first MCP form problem as an `errors` key, so the admin learns which part is wrong. */
function mcpFormError(error: z.ZodError) {
  const message = error.issues.find(issue =>
    ['unknownPlaceholder', 'duplicateFieldKey', 'invalidFieldKey', 'invalidHeader', 'invalidUrl'].includes(
      issue.message
    )
  )?.message
  return message ? `aiMcp${message[0].toUpperCase()}${message.slice(1)}` : 'invalidForm'
}

export async function deleteAiMcpServerAction(serverId: unknown): Promise<ActionResult> {
  const id = aiIdSchema.safeParse(serverId)
  if (!id.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await requireInstanceAdmin(db, actor)
    await deleteMcpServer(db, id.data)
    return undefined
  })
  if (result.ok) refresh()
  return result
}

/** Connect with the default values plus `testValues` (not stored) and cache the server's tools. */
export async function loadAiMcpToolsAction(
  serverId: unknown,
  testValues: unknown,
  revision: unknown
): Promise<ActionResult<AiMcpTool[]>> {
  const id = aiIdSchema.safeParse(serverId)
  const values = z.record(z.string().max(50), z.string().max(10_000)).safeParse(testValues ?? {})
  const connection = aiMcpConnectionRevisionSchema.safeParse(revision)
  if (!id.success || !values.success || !connection.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await requireInstanceAdmin(db, actor)
    return loadMcpTools(db, id.data, values.data, connection.data)
  })
  if (result.ok) refresh()
  return result
}

/**
 * Store MCP field values at one level. Default and agent values are for instance admins; workspace values for the
 * workspace's admins; member values for the member. Workspace and member values only for servers the workspace's
 * agents use.
 */
export async function saveAiMcpValuesAction(input: unknown): Promise<ActionResult> {
  const parsed = aiMcpValuesSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { serverId, scope, agentId, workspaceSlug, projectId, values, connectionRevision } = parsed.data
  return runAction(async (db, actor) => {
    // Servers added in workspace, project or user settings have their own rules.
    const owned = await ownedValuesTarget(db, actor, serverId, scope, { workspaceSlug, projectId })
    if (owned) {
      await saveMcpValues(db, actor, serverId, scope, owned, values, connectionRevision)
      return undefined
    }
    if (scope === 'project') throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
    if (scope === 'default' || scope === 'agent') {
      await requireInstanceAdmin(db, actor)
      if (scope === 'agent' && !agentId) throw new ServiceError(400, 'VALIDATION_ERROR', 'Missing agent')
      await saveMcpValues(db, actor, serverId, scope, { agentId }, values, connectionRevision)
      revalidatePath(linkto.admin, 'layout')
      return undefined
    }
    if (!workspaceSlug) throw new ServiceError(400, 'VALIDATION_ERROR', 'Missing workspace')
    const { workspace } = await getWorkspace(
      db,
      actor,
      workspaceSlug,
      scope === 'workspace' ? EUserRole.ADMIN : undefined
    )
    if (!(await serverInWorkspace(db, serverId, workspace.id)))
      throw new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
    await saveMcpValues(
      db,
      actor,
      serverId,
      scope,
      { workspaceId: workspace.id, userId: actor.userId },
      values,
      connectionRevision
    )
    return undefined
  })
}

/** MCP settings a workspace admin fills in for the workspace. */
export async function getWorkspaceMcpEditorsAction(workspaceSlug: unknown): Promise<ActionResult<AiMcpValueEditor[]>> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  if (!slug.success) return invalidInput
  return runAction(async (db, actor) => {
    const { workspace } = await getWorkspace(db, actor, slug.data, EUserRole.ADMIN)
    return workspaceMcpEditors(db, workspace.id)
  })
}

/** MCP settings a member fills in for themself (they apply in every workspace). */
export async function getMemberMcpEditorsAction(workspaceSlug: unknown): Promise<ActionResult<AiMcpValueEditor[]>> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  if (!slug.success) return invalidInput
  return runAction(async (db, actor) => {
    const { workspace } = await getWorkspace(db, actor, slug.data)
    return memberMcpEditors(db, workspace.id, actor.userId)
  })
}

/** `ENABLE_CUSTOM_MCP`: whether MCP servers may be added in workspace, project and user settings. */
export async function setCustomMcpEnabledAction(enabled: unknown): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(enabled)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await updateInstanceConfiguration(db, actor, { ENABLE_CUSTOM_MCP: parsed.data ? '1' : '0' })
    return undefined
  })
  if (result.ok) refresh()
  return result
}

/** MCP servers added at one place (workspace, project or user settings), with their values there. */
export async function getOwnedMcpServersAction(owner: unknown): Promise<ActionResult<AiMcpOwnedServers>> {
  const parsed = aiMcpOwnerSchema.safeParse(owner)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    const { ref, canEdit } = await resolveMcpOwner(db, actor, parsed.data, 'view')
    return listOwnedMcpServers(db, ref, canEdit)
  })
}

/** Create (`serverId` null) or update an MCP server at one place. Returns its id. */
export async function saveOwnedMcpServerAction(
  owner: unknown,
  serverId: unknown,
  input: unknown
): Promise<ActionResult<number>> {
  const where = aiMcpOwnerSchema.safeParse(owner)
  const id = optionalId.safeParse(serverId)
  const parsed = aiMcpServerFormSchema.safeParse(input)
  if (!where.success || !id.success) return invalidInput
  if (!parsed.success) return { ok: false, error: mcpFormError(parsed.error) }
  if (id.data !== null && parsed.data.connectionRevision === undefined) return invalidInput
  return runAction(async (db, actor) => {
    const { ref } = await resolveMcpOwner(db, actor, where.data, 'edit')
    return saveOwnedMcpServer(db, actor, ref, id.data, parsed.data)
  })
}

export async function deleteOwnedMcpServerAction(owner: unknown, serverId: unknown): Promise<ActionResult> {
  const where = aiMcpOwnerSchema.safeParse(owner)
  const id = aiIdSchema.safeParse(serverId)
  if (!where.success || !id.success) return invalidInput
  return runAction(async (db, actor) => {
    const { ref } = await resolveMcpOwner(db, actor, where.data, 'edit')
    await deleteOwnedMcpServer(db, ref, id.data)
    return undefined
  })
}

/** Connect an MCP server of one place with its values there plus `testValues` (not stored) and cache its tools. */
export async function loadOwnedMcpToolsAction(
  owner: unknown,
  serverId: unknown,
  testValues: unknown,
  revision: unknown
): Promise<ActionResult<AiMcpTool[]>> {
  const where = aiMcpOwnerSchema.safeParse(owner)
  const id = aiIdSchema.safeParse(serverId)
  const values = z.record(z.string().max(50), z.string().max(10_000)).safeParse(testValues ?? {})
  const connection = aiMcpConnectionRevisionSchema.safeParse(revision)
  if (!where.success || !id.success || !values.success || !connection.success) return invalidInput
  return runAction(async (db, actor) => {
    const { ref } = await resolveMcpOwner(db, actor, where.data, 'edit')
    return loadOwnedMcpTools(db, ref, id.data, values.data, connection.data)
  })
}

// ---------------------------------------------------------------- chat

/** Start a chat (before its first message is sent) and return its id. */
export async function createAiChatAction(input: unknown): Promise<ActionResult<number>> {
  const parsed = aiChatCreateSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => createChat(db, actor, parsed.data))
}

/** Rename a chat, or change its project or agent and model. */
export async function updateAiChatAction(input: unknown): Promise<ActionResult> {
  const parsed = aiChatUpdateSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await updateChat(db, actor, parsed.data)
    revalidatePath(linkto.workspaceChat(parsed.data.workspaceSlug), 'layout')
    return undefined
  })
}

/** Delete a chat; `deleteShares` also removes the links to its documents. */
export async function deleteAiChatAction(
  workspaceSlug: unknown,
  chatId: unknown,
  deleteShares?: unknown
): Promise<ActionResult> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  const id = aiIdSchema.safeParse(chatId)
  const shares = z.boolean().optional().safeParse(deleteShares)
  if (!slug.success || !id.success || !shares.success) return invalidInput
  return runAction(async (db, actor) => {
    await deleteChat(db, actor, slug.data, id.data, { deleteShares: shares.data })
    revalidatePath(linkto.workspaceChat(slug.data), 'layout')
    return undefined
  })
}

/** Show another version of a message; returns the branch to show. */
export async function selectAiChatVersionAction(input: unknown): Promise<ActionResult<AiChatBranch>> {
  const parsed = aiChatMessageRefSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => selectChatVersion(db, actor, parsed.data))
}

/** Delete or archive several chats; returns how many. */
export async function bulkAiChatsAction(input: unknown): Promise<ActionResult<number>> {
  const parsed = aiChatBulkSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    const count = await bulkChats(db, actor, parsed.data)
    revalidatePath(linkto.workspaceChat(parsed.data.workspaceSlug), 'layout')
    return count
  })
}

/** A page of the member's chats: older ones, the ones matching a search, or the archive. */
export async function listAiChatsAction(input: unknown): Promise<ActionResult<AiChatListPage>> {
  const parsed = aiChatListQuerySchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => listChats(db, actor, parsed.data.workspaceSlug, parsed.data))
}

/** Compact the shown branch of a chat now; returns the answer the summary is stored on, and the summary. */
export async function compactAiChatAction(
  input: unknown
): Promise<ActionResult<{ messageId: string; compaction: AiChatCompaction }>> {
  const parsed = aiChatCompactSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => compactChat(db, actor, parsed.data))
}

/** "Branch in new chat" from an answer; returns the new chat's id. */
export async function branchAiChatAction(input: unknown): Promise<ActionResult<number>> {
  const parsed = aiChatMessageRefSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    const id = await branchChat(db, actor, parsed.data)
    revalidatePath(linkto.workspaceChat(parsed.data.workspaceSlug), 'layout')
    return id
  })
}

/** Save a chat document (Markdown) as a private page of a project; returns the page id. */
export async function saveAiDocumentPageAction(input: unknown): Promise<ActionResult<number>> {
  const parsed = aiDocumentPageSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { workspaceSlug, projectId } = parsed.data
  const result = await runAction((db, actor) => saveDocumentAsPage(db, actor, parsed.data))
  if (result.ok) revalidatePath(linkto.projectPages(workspaceSlug, projectId))
  return result
}

// ---------------------------------------------------------------- shared documents

/** Share a version of a chat document, or change its link; returns the link. */
export async function shareAiDocumentAction(input: unknown): Promise<ActionResult<AiDocumentShare>> {
  const parsed = aiDocumentShareSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => shareDocument(db, actor, parsed.data))
}

/** Stop sharing a chat document. */
export async function unshareAiDocumentAction(input: unknown): Promise<ActionResult> {
  const parsed = aiDocumentUnshareSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await unshareDocument(db, actor, parsed.data)
    return undefined
  })
}

/** How many working links the member's chats have, asked before they are deleted. */
export async function countAiChatSharesAction(workspaceSlug: unknown, chatIds: unknown): Promise<ActionResult<number>> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  const ids = z.array(aiIdSchema).min(1).max(200).safeParse(chatIds)
  if (!slug.success || !ids.success) return invalidInput
  return runAction((db, actor) => countChatShares(db, actor, slug.data, ids.data))
}

/** Every document link of the workspace (workspace admins). */
export async function listAiDocumentSharesAction(workspaceSlug: unknown): Promise<ActionResult<AiWorkspaceShare[]>> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  if (!slug.success) return invalidInput
  return runAction((db, actor) => workspaceShares(db, actor, slug.data))
}

/** Remove a document link of the workspace (workspace admins). */
export async function revokeAiDocumentShareAction(workspaceSlug: unknown, shareId: unknown): Promise<ActionResult> {
  const slug = z.string().min(1).max(48).safeParse(workspaceSlug)
  const id = aiIdSchema.safeParse(shareId)
  if (!slug.success || !id.success) return invalidInput
  return runAction(async (db, actor) => {
    await revokeShare(db, actor, slug.data, id.data)
    revalidatePath(linkto.workspaceSettings(slug.data, 'shares'))
    return undefined
  })
}

// ---------------------------------------------------------------- planner

/** Fill the "Create work item" form from one sentence; nothing is created. */
export async function draftAiWorkItemAction(input: unknown): Promise<ActionResult<AiWorkItemDraft>> {
  const parsed = aiDraftWorkItemSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => draftWorkItem(db, actor, parsed.data))
}

/** Work items proposed from the action items of a page; nothing is created. */
export async function proposeAiPageWorkItemsAction(input: unknown): Promise<ActionResult<AiWorkItemDraft[]>> {
  const parsed = aiPageWorkItemsSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => pageWorkItems(db, actor, parsed.data))
}

/** Create the proposed work items the member kept; returns the ones created. */
export async function createAiWorkItemsAction(
  input: unknown
): Promise<ActionResult<{ id: number; sequenceId: number; name: string }[]>> {
  const parsed = aiCreateWorkItemsSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { workspaceSlug, projectId } = parsed.data
  const result = await runAction((db, actor) => createWorkItems(db, actor, parsed.data))
  if (result.ok) revalidatePath(linkto.projectIssues(workspaceSlug, projectId))
  return result
}

/** Triage an intake request with AI: what to set, likely duplicates and a reply; nothing changes. */
export async function triageAiIntakeAction(input: unknown): Promise<ActionResult<AiIntakeTriage>> {
  const parsed = aiIntakeTriageSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => triageIntake(db, actor, parsed.data))
}

/** A cycle review in Markdown, written by AI. */
export async function reviewAiCycleAction(input: unknown): Promise<ActionResult<{ title: string; markdown: string }>> {
  const parsed = aiCycleReviewSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return runAction((db, actor) => reviewCycle(db, actor, parsed.data))
}
