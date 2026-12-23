import {
  APICallError,
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  isStepCount,
  readUIMessageStream,
  RetryError,
  streamText,
  toUIMessageStream,
  type LanguageModelUsage
} from 'ai'
import { and, asc, desc, eq, isNotNull, isNull, like, lt, or, sql } from 'drizzle-orm'
import { aiChatMessages, aiChats } from '@/db/schema/ai'
import { user } from '@/db/schema/auth'
import { projects } from '@/db/schema/workspace'
import { chatContextTokens, compactAt } from '@/lib/ai/context'
import { parseCommandText } from '@/lib/ai/commands'
import { compactedHistory, summarizeChat, summaryInstructions, trimToolResults } from '@/server/ai/compaction'
import { documentsPrompt, documentTools, withoutDocumentText } from '@/server/ai/documents'
import { deleteChatFiles, deleteChatsFiles, filesForModel, messageFileParts } from '@/server/ai/files'
import { getUserInstructions, instructionsPrompt } from '@/server/ai/instructions'
import { prepareAgent, type PreparedAgent } from '@/server/ai/member'
import { chatShares, deleteChatShares } from '@/server/ai/shares'
import { WEB_SEARCH_TOOL, webSearchProviderOptions, webSearchTools } from '@/server/ai/provider'
import { approvalsFor, buildAgentTools, IMAGE_TOOL } from '@/server/ai/tools'
import { getEnv, runInBackground } from '@/server/common/env'
import { ServiceError } from '@/server/common/errors'
import { logException } from '@/server/common/exception-logger'
import { requireProjectRole } from '@/server/common/permissions'
import { getWorkspace } from '@/server/workspace/service'
import type {
  AiChatBranch,
  AiChatBulkInput,
  AiChatCompactInput,
  AiChatCompaction,
  AiChatCreateInput,
  AiChatDataParts,
  AiChatDetail,
  AiChatListItem,
  AiChatListPage,
  AiChatListQuery,
  AiChatMessage,
  AiChatMessageMetadata,
  AiChatMessageRef,
  AiChatRequest,
  AiChatUpdateInput,
  AiChatUsage
} from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'

type AiChatDataPart = AiChatDataParts['compaction']

/** Chats per page of the history list, and pinned chats listed at most. */
const LIST_LIMIT = 100
const PINNED_LIMIT = 50
/** A temporary chat is deleted this long after its last message. */
const TEMPORARY_CHAT_MS = 24 * 60 * 60_000
/** Tool loop steps per reply. */
const MAX_STEPS = 12
/** A running reply is saved this often, and counts as running this long after its last save. */
const PARTIAL_SAVE_MS = 1000
const REPLY_LEASE_MS = 2 * 60_000
/** How long the stream waits after the reply for the model to name a new chat. */
const TITLE_WAIT_MS = 8000
const ALL_ROLES = [EUserRole.ADMIN, EUserRole.MEMBER, EUserRole.GUEST]

const listItem = (row: typeof aiChats.$inferSelect): AiChatListItem => ({
  id: row.id,
  title: row.title,
  projectId: row.projectId,
  lastMessageAt: row.lastMessageAt.toISOString(),
  branched: row.branchedFromMessageId !== null,
  pinned: row.pinnedAt !== null,
  archived: row.archivedAt !== null,
  temporary: row.temporary
})

/** The member's own chat in the workspace; another member's chat is reported as missing. */
async function ownChat(db: LancityDb, actor: Actor, slug: string, chatId: number) {
  const { workspace } = await getWorkspace(db, actor, slug)
  const [chat] = await db
    .select()
    .from(aiChats)
    .where(and(eq(aiChats.id, chatId), eq(aiChats.userId, actor.userId), eq(aiChats.workspaceId, workspace.id)))
  if (!chat) throw new ServiceError(404, 'NOT_FOUND', 'Chat not found')
  return { workspace, chat }
}

/** A project the member may work in (any project role), or 404. */
async function checkProject(db: LancityDb, actor: Actor, slug: string, projectId: number | null) {
  if (projectId !== null) await requireProjectRole(db, actor, slug, projectId, ALL_ROLES)
}

/**
 * A page of the member's chats, newest first: those before `before` (the last one of the previous page), and with a
 * query only those whose title or message text contains it, archived ones included. The history leaves out archived
 * and temporary chats, and its first page has the pinned chats apart; `archived` lists the archive instead. Temporary chats a day past their
 * last message are deleted on the way.
 */
export async function listChats(
  db: LancityDb,
  actor: Actor,
  slug: string,
  options: Partial<Pick<AiChatListQuery, 'query' | 'before' | 'archived'>> = {}
): Promise<AiChatListPage> {
  const { workspace } = await getWorkspace(db, actor, slug)
  await deleteOldTemporaryChats(db, actor.userId, workspace.id)
  const mine = [eq(aiChats.userId, actor.userId), eq(aiChats.workspaceId, workspace.id), eq(aiChats.temporary, false)]
  // A search looks through the archive too.
  const conditions = options.query
    ? [...mine]
    : [...mine, options.archived ? isNotNull(aiChats.archivedAt) : isNull(aiChats.archivedAt)]
  const firstPage = !options.before && !options.query && !options.archived
  // Pinned chats are listed apart (all of them) and left out of the pages; a search finds them too.
  if (!options.query && !options.archived) conditions.push(isNull(aiChats.pinnedAt))
  if (options.before) {
    const at = new Date(options.before.lastMessageAt)
    conditions.push(
      or(lt(aiChats.lastMessageAt, at), and(eq(aiChats.lastMessageAt, at), lt(aiChats.id, options.before.id)))!
    )
  }
  if (options.query) {
    const pattern = `%${options.query.replace(/[\\%_]/g, char => `\\${char}`)}%`
    // Only the text parts of messages, not tool data or JSON keys.
    conditions.push(sql`(${aiChats.title} like ${pattern} escape '\\' or exists (
      select 1 from ai_chat_messages m, json_each(m.message, '$.parts') p
      where m.chat_id = ${aiChats.id} and json_extract(p.value, '$.type') = 'text'
        and json_extract(p.value, '$.text') like ${pattern} escape '\\'
    ))`)
  }
  const [rows, pinned] = await Promise.all([
    db
      .select()
      .from(aiChats)
      .where(and(...conditions))
      .orderBy(desc(aiChats.lastMessageAt), desc(aiChats.id))
      .limit(LIST_LIMIT + 1),
    firstPage
      ? db
          .select()
          .from(aiChats)
          .where(and(...mine, isNull(aiChats.archivedAt), isNotNull(aiChats.pinnedAt)))
          .orderBy(desc(aiChats.pinnedAt))
          .limit(PINNED_LIMIT)
      : null
  ])
  return {
    chats: rows.slice(0, LIST_LIMIT).map(listItem),
    hasMore: rows.length > LIST_LIMIT,
    ...(pinned && { pinned: pinned.map(listItem) })
  }
}

/** Delete the member's temporary chats whose last message is a day old, with their files. */
async function deleteOldTemporaryChats(db: LancityDb, userId: number, workspaceId: number) {
  const old = await db
    .select({ id: aiChats.id })
    .from(aiChats)
    .where(
      and(
        eq(aiChats.userId, userId),
        eq(aiChats.workspaceId, workspaceId),
        eq(aiChats.temporary, true),
        lt(aiChats.lastMessageAt, new Date(Date.now() - TEMPORARY_CHAT_MS))
      )
    )
  if (!old.length) return
  const ids = old.map(chat => chat.id)
  await deleteChatsFiles(db, getEnv().ASSET_BUCKET, userId, ids)
  await db
    .delete(aiChats)
    .where(
      and(
        eq(aiChats.userId, userId),
        eq(aiChats.workspaceId, workspaceId),
        sql`${aiChats.id} in (select value from json_each(${JSON.stringify(ids)}))`
      )
    )
}

/** Delete or archive several of the member's chats; chats that are not theirs are left alone. */
export async function bulkChats(db: LancityDb, actor: Actor, input: AiChatBulkInput) {
  const { workspace } = await getWorkspace(db, actor, input.workspaceSlug)
  const rows = await db
    .select({ id: aiChats.id })
    .from(aiChats)
    .where(
      and(
        eq(aiChats.userId, actor.userId),
        eq(aiChats.workspaceId, workspace.id),
        sql`${aiChats.id} in (select value from json_each(${JSON.stringify(input.chatIds)}))`
      )
    )
  const ids = rows.map(row => row.id)
  if (!ids.length) return 0
  if (input.action === 'archive') {
    await db
      .update(aiChats)
      .set({ archivedAt: new Date(), pinnedAt: null })
      .where(sql`${aiChats.id} in (select value from json_each(${JSON.stringify(ids)}))`)
    return ids.length
  }
  await deleteChatsFiles(db, getEnv().ASSET_BUCKET, actor.userId, ids)
  // Links to the chats' documents keep working unless the member chose to remove them too.
  if (input.deleteShares) await deleteChatShares(db, ids)
  await db.delete(aiChats).where(sql`${aiChats.id} in (select value from json_each(${JSON.stringify(ids)}))`)
  return ids.length
}

// ---------------------------------------------------------------- the message tree

type TreeRow = { id: number; messageId: string; parentId: string | null; message: AiChatMessage }

/** Every message of a chat, oldest first. */
async function chatTree(db: LancityDb, chatId: number): Promise<TreeRow[]> {
  const rows = await db
    .select({
      id: aiChatMessages.id,
      messageId: aiChatMessages.messageId,
      parentId: aiChatMessages.parentMessageId,
      message: aiChatMessages.message
    })
    .from(aiChatMessages)
    .where(eq(aiChatMessages.chatId, chatId))
    .orderBy(asc(aiChatMessages.id))
  return rows.map(row => ({ ...row, message: row.message as AiChatMessage }))
}

/** The messages from the first one down to `leafId`, following parents. Empty when `leafId` is null. */
function pathTo(tree: TreeRow[], leafId: string | null) {
  const byId = new Map(tree.map(row => [row.messageId, row]))
  const path: TreeRow[] = []
  for (let row = leafId ? byId.get(leafId) : undefined; row; row = row.parentId ? byId.get(row.parentId) : undefined) {
    path.unshift(row)
    if (path.length > tree.length) break
  }
  return path
}

/** The newest end of the branch under `messageId`: at each step the newest child. */
function newestLeaf(tree: TreeRow[], messageId: string) {
  let leaf = messageId
  for (;;) {
    const child = tree.findLast(row => row.parentId === leaf)
    if (!child) return leaf
    leaf = child.messageId
  }
}

/** The branch to show, with the versions (siblings, oldest first) of each message on it that has more than one. */
function branchView(tree: TreeRow[], leafId: string | null): AiChatBranch {
  const path = pathTo(tree, leafId)
  const versions: Record<string, string[]> = {}
  for (const row of path) {
    const siblings = tree.filter(item => item.parentId === row.parentId).map(item => item.messageId)
    if (siblings.length > 1) versions[row.messageId] = siblings
  }
  return { messages: path.map(row => row.message), versions }
}

export async function getChat(db: LancityDb, actor: Actor, slug: string, chatId: number): Promise<AiChatDetail> {
  const { chat } = await ownChat(db, actor, slug, chatId)
  const [tree, shares, [source]] = await Promise.all([
    chatTree(db, chat.id),
    chatShares(db, chat.id),
    chat.branchedFromChatId
      ? db
          .select({ chatId: aiChats.id, title: aiChats.title })
          .from(aiChats)
          .where(and(eq(aiChats.id, chat.branchedFromChatId), eq(aiChats.userId, actor.userId)))
      : []
  ])
  return {
    ...listItem(chat),
    agentId: chat.agentId,
    modelId: chat.modelId,
    approvalMode: chat.approvalMode,
    autoCompactPercent: chat.autoCompactPercent,
    webSearch: chat.webSearch,
    replying: chat.replyUntil !== null && chat.replyUntil.getTime() > Date.now(),
    branchedFrom: source ?? null,
    shares,
    ...branchView(tree, chat.leafMessageId)
  }
}

/** Show another version of a message: its newest branch becomes the one shown (and kept for the next visit). */
export async function selectChatVersion(db: LancityDb, actor: Actor, input: AiChatMessageRef) {
  const { chat } = await ownChat(db, actor, input.workspaceSlug, input.chatId)
  const tree = await chatTree(db, chat.id)
  if (!tree.some(row => row.messageId === input.messageId))
    throw new ServiceError(404, 'NOT_FOUND', 'Message not found')
  const leaf = newestLeaf(tree, input.messageId)
  await db.update(aiChats).set({ leafMessageId: leaf }).where(eq(aiChats.id, chat.id))
  return branchView(tree, leaf)
}

/** "Title" → "Title (2)", or the next free number when that name is taken ("Title (2)" → "Title (3)"). */
async function branchTitle(db: LancityDb, userId: number, workspaceId: number, title: string) {
  // Up to 3 digits, so a year in the name ("Plan (2026)") stays part of it.
  const base = title.replace(/ \((\d{1,3})\)$/, '')
  const rows = await db
    .select({ title: aiChats.title })
    .from(aiChats)
    .where(
      and(
        eq(aiChats.userId, userId),
        eq(aiChats.workspaceId, workspaceId),
        // `%` or `_` in the name only widen the match; the exact check is below.
        like(aiChats.title, `${base}%`)
      )
    )
  let next = 2
  for (const row of rows) {
    const number = row.title.startsWith(base) && row.title.slice(base.length).match(/^ \((\d{1,3})\)$/)
    if (number) next = Math.max(next, Number(number[1]) + 1)
  }
  return `${base} (${next})`.slice(0, 255)
}

/**
 * "Branch in new chat": a new chat with the branch shown up to the answer `messageId`, the same project, agent and
 * model, named after the chat with a number. The original chat does not change.
 */
export async function branchChat(db: LancityDb, actor: Actor, input: AiChatMessageRef) {
  const { workspace, chat } = await ownChat(db, actor, input.workspaceSlug, input.chatId)
  const tree = await chatTree(db, chat.id)
  const path = pathTo(tree, input.messageId)
  const last = path.at(-1)?.message
  if (last?.role !== 'assistant' || pendingApprovals(last).length)
    throw new ServiceError(400, 'VALIDATION_ERROR', 'Branch from a finished answer')
  const [created] = await db
    .insert(aiChats)
    .values({
      userId: actor.userId,
      workspaceId: workspace.id,
      projectId: chat.projectId,
      agentId: chat.agentId,
      modelId: chat.modelId,
      approvalMode: chat.approvalMode,
      autoCompactPercent: chat.autoCompactPercent,
      webSearch: chat.webSearch,
      temporary: chat.temporary,
      title: await branchTitle(db, actor.userId, workspace.id, chat.title),
      leafMessageId: input.messageId,
      branchedFromChatId: chat.id,
      branchedFromMessageId: input.messageId
    })
    .returning({ id: aiChats.id })
  // Message ids stay the same: they only need to be unique within a chat.
  for (const row of path)
    await db.insert(aiChatMessages).values({
      chatId: created.id,
      messageId: row.messageId,
      parentMessageId: row.parentId,
      role: row.message.role,
      message: row.message
    })
  return created.id
}

/** An agent and model the member may use for chat, or an error; an unusable agent is refused, not replaced. */
async function chatPick(db: LancityDb, actor: Actor, slug: string, agentId: number, modelId?: number) {
  const agent = await prepareAgent(db, actor, slug, 'chat', { agentId, modelId })
  if (agent.agent.id !== agentId) throw new ServiceError(400, 'AI_AGENT_UNAVAILABLE', 'Agent not available')
  return { agentId: agent.agent.id, modelId: agent.modelId }
}

export async function createChat(db: LancityDb, actor: Actor, input: AiChatCreateInput) {
  const { workspace } = await getWorkspace(db, actor, input.workspaceSlug)
  await checkProject(db, actor, input.workspaceSlug, input.projectId)
  const pick = input.agentId ? await chatPick(db, actor, input.workspaceSlug, input.agentId, input.modelId) : {}
  const [created] = await db
    .insert(aiChats)
    .values({
      userId: actor.userId,
      workspaceId: workspace.id,
      projectId: input.projectId,
      ...pick,
      ...(input.approvalMode ? { approvalMode: input.approvalMode } : {}),
      ...(input.autoCompactPercent ? { autoCompactPercent: input.autoCompactPercent } : {}),
      ...(input.webSearch !== undefined ? { webSearch: input.webSearch } : {}),
      ...(input.temporary ? { temporary: true } : {})
    })
    .returning({ id: aiChats.id })
  return created.id
}

/**
 * Rename a chat, or change its agent and model, approval mode or compaction point (used from the next reply on). Its
 * project is set when it starts.
 */
export async function updateChat(db: LancityDb, actor: Actor, input: AiChatUpdateInput) {
  const { chat } = await ownChat(db, actor, input.workspaceSlug, input.chatId)
  const pick =
    input.agentId !== undefined
      ? await chatPick(db, actor, input.workspaceSlug, input.agentId, input.modelId)
      : undefined
  await db
    .update(aiChats)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.approvalMode !== undefined ? { approvalMode: input.approvalMode } : {}),
      ...(input.autoCompactPercent !== undefined ? { autoCompactPercent: input.autoCompactPercent } : {}),
      ...(input.webSearch !== undefined ? { webSearch: input.webSearch } : {}),
      ...(input.pinned !== undefined ? { pinnedAt: input.pinned ? new Date() : null } : {}),
      // An archived chat is not pinned.
      ...(input.archived !== undefined
        ? { archivedAt: input.archived ? new Date() : null, ...(input.archived && { pinnedAt: null }) }
        : {}),
      ...(pick ?? {})
    })
    .where(eq(aiChats.id, chat.id))
}

/** Delete a chat with its files; links to its documents keep working unless `deleteShares`. */
export async function deleteChat(
  db: LancityDb,
  actor: Actor,
  slug: string,
  chatId: number,
  options: { deleteShares?: boolean } = {}
) {
  const { chat } = await ownChat(db, actor, slug, chatId)
  await deleteChatFiles(db, getEnv().ASSET_BUCKET, actor.userId, chat.id)
  if (options.deleteShares) await deleteChatShares(db, [chat.id])
  await db.delete(aiChats).where(eq(aiChats.id, chat.id))
}

type ToolPart = { type: string; state?: string; approval?: { id: string; approved?: boolean; reason?: string } }

/** Tool parts of a message that still wait for the member's approval. */
const pendingApprovals = (message: AiChatMessage | undefined) =>
  message?.role === 'assistant'
    ? (message.parts as ToolPart[]).filter(part => part.state === 'approval-requested' && part.approval)
    : []

/**
 * Apply the member's answers to the pending approvals of the last reply. Only the server's stored history is used,
 * so a client cannot invent a tool call or approve one that was never asked for.
 */
function applyApprovals(messages: AiChatMessage[], answers: { id: string; approved: boolean; reason?: string }[]) {
  const pending = pendingApprovals(messages.at(-1))
  let applied = 0
  for (const part of pending) {
    const answer = answers.find(item => item.id === part.approval!.id)
    if (!answer) continue
    part.state = 'approval-responded'
    part.approval = {
      ...part.approval!,
      approved: answer.approved,
      ...(answer.reason ? { reason: answer.reason } : {})
    }
    applied++
  }
  if (!applied) throw new ServiceError(409, 'AI_NO_PENDING_APPROVAL', 'Nothing is waiting for approval')
}

/** A new message while approvals are pending declines them, so the history stays valid for the model. */
function declinePending(messages: AiChatMessage[]) {
  for (const part of pendingApprovals(messages.at(-1))) {
    part.state = 'approval-responded'
    part.approval = { ...part.approval!, approved: false, reason: 'The user sent a new message instead.' }
  }
}

/** Save the branch and its chat checkpoint together. Each upsert stays below D1's parameter limit. */
export async function saveChatCheckpoint(
  db: LancityDb,
  chatId: number,
  branch: AiChatMessage[],
  from: number,
  update: Partial<typeof aiChats.$inferInsert>
) {
  const statements = branch.slice(Math.max(0, from)).map((message, offset) => {
    const index = Math.max(0, from) + offset
    return db
      .insert(aiChatMessages)
      .values({
        chatId,
        messageId: message.id,
        parentMessageId: branch[index - 1]?.id ?? null,
        role: message.role,
        message
      })
      .onConflictDoUpdate({
        target: [aiChatMessages.chatId, aiChatMessages.messageId],
        set: { message, updatedAt: new Date() }
      })
  })
  await db.batch([db.update(aiChats).set(update).where(eq(aiChats.id, chatId)), ...statements])
}

/** Save one stored message again, such as a message that got a summary. */
async function storeMessage(db: LancityDb, chatId: number, message: AiChatMessage) {
  await db
    .update(aiChatMessages)
    .set({ message, updatedAt: new Date() })
    .where(and(eq(aiChatMessages.chatId, chatId), eq(aiChatMessages.messageId, message.id)))
}

/**
 * Compact the branch shown now: a summary of it is stored on its last message (a finished answer) and stands for
 * everything up to there in later replies, on this branch and on new versions of the messages after it. The messages
 * stay as they are for the member. Without new messages since the last summary, the summary is kept unless the
 * member gave instructions for a new one.
 */
export async function compactChat(
  db: LancityDb,
  actor: Actor,
  input: AiChatCompactInput
): Promise<{ messageId: string; compaction: AiChatCompaction }> {
  const { chat } = await ownChat(db, actor, input.workspaceSlug, input.chatId)
  const path = pathTo(await chatTree(db, chat.id), chat.leafMessageId).map(row => row.message)
  const last = path.at(-1)
  if (last?.role !== 'assistant' || pendingApprovals(last).length)
    throw new ServiceError(400, 'AI_NOTHING_TO_COMPACT', 'Compact after a finished answer')
  if (last.metadata?.compaction && !input.instructions)
    return { messageId: last.id, compaction: last.metadata.compaction }
  const agent = await prepareAgent(
    db,
    actor,
    input.workspaceSlug,
    'chat',
    chat.agentId ? { agentId: chat.agentId, modelId: chat.modelId ?? undefined } : undefined
  )
  const compaction = await summarizeChat(agent, path, { auto: false, instructions: input.instructions })
  last.metadata = { ...last.metadata, compaction }
  await storeMessage(db, chat.id, last)
  return { messageId: last.id, compaction }
}

/**
 * A message without the calls the provider ran itself (web search). Their results are in the reply's text, and
 * sending them back would tie the history to one provider and to results it may not keep.
 */
function withoutProviderTools(message: AiChatMessage): AiChatMessage {
  if (message.role !== 'assistant') return message
  const parts = message.parts.filter(part => !(part as { providerExecuted?: boolean }).providerExecuted)
  return parts.length === message.parts.length ? message : { ...message, parts }
}

/** The tokens of a model call as kept on the reply, or undefined when the provider reported none. */
function chatUsage(usage: LanguageModelUsage | undefined): AiChatUsage | undefined {
  if (usage?.inputTokens === undefined) return undefined
  return {
    contextTokens: usage.inputTokens + (usage.outputTokens ?? 0),
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens ?? null,
    cacheReadTokens: usage.inputTokenDetails.cacheReadTokens ?? null,
    reasoningTokens: usage.outputTokenDetails.reasoningTokens ?? null
  }
}

/** Whether a provider refused the request for being longer than the model's context. */
function isContextOverflow(error: unknown) {
  const cause = RetryError.isInstance(error) ? error.lastError : error
  const text = APICallError.isInstance(cause)
    ? `${cause.message} ${cause.responseBody ?? ''}`
    : cause instanceof Error
      ? cause.message
      : ''
  return /context[_ ]length|context[_ ]window|maximum context|prompt is too long|too many (input )?tokens|input (is )?too long|reduce the length|exceeds? the (max(imum)?|model'?s?) (context|input|number of tokens)/i.test(
    text
  )
}

/** A short name for a chat from its first message, written by the chat's model; null when it gives none. */
async function nameChat(agent: PreparedAgent, text: string) {
  const result = await generateText({
    model: agent.model,
    system:
      'Name a chat from its first message: at most 6 words, in the language of the message, without quotes or a final full stop. Reply with the name only.',
    prompt: text.slice(0, 2000)
  })
  const name = result.text
    .trim()
    .split('\n')[0]
    .replace(/^["'“”«»\s]+|["'“”«».。\s]+$/g, '')
    .trim()
  return name ? name.slice(0, 80) : null
}

const titleOf = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 79)}…` : line
}

/** The code a client maps to a message; provider details are logged, not sent. */
function streamErrorCode(error: unknown) {
  if (error instanceof ServiceError) return error.code
  if (isContextOverflow(error)) return 'AI_CONTEXT_TOO_LONG'
  logException(error, { context: { label: 'ai-chat' } })
  return 'AI_REQUEST_FAILED'
}

/**
 * Answer one chat request with a UI message stream: a new user message, or approvals for the pending tool calls of
 * the last reply. The reply runs on the chat's agent and model (or the member's choice for chat) with the agent's
 * functions, skills and MCP tools. The history is saved when the reply ends, even if the member left the page.
 */
export async function chatReply(db: LancityDb, actor: Actor, slug: string, chatId: number, input: AiChatRequest) {
  const { workspace, chat } = await ownChat(db, actor, slug, chatId)
  await checkProject(db, actor, slug, chat.projectId)
  const tree = await chatTree(db, chat.id)
  const now = new Date()
  let title = chat.title
  let messages: AiChatMessage[]
  // A stored user message sent again asks for a new answer to it (regenerate, or retry after an error).
  const again = 'text' in input ? tree.find(row => row.messageId === input.messageId) : undefined
  if ('text' in input && again) {
    if (again.message.role !== 'user' || again.parentId !== input.parentId)
      throw new ServiceError(409, 'CONFLICT', 'Message already sent')
    messages = pathTo(tree, again.messageId).map(row => row.message)
  } else if ('text' in input) {
    // A user message follows an answer, or starts the chat (also when the first message is edited).
    if (input.parentId !== null && tree.find(row => row.messageId === input.parentId)?.message.role !== 'assistant')
      throw new ServiceError(400, 'VALIDATION_ERROR', 'Unknown parent message')
    messages = pathTo(tree, input.parentId).map(row => row.message)
    declinePending(messages)
    const files = await messageFileParts(db, actor, workspace.id, slug, input.fileIds)
    messages.push({
      id: input.messageId,
      role: 'user',
      parts: [...files, ...(input.text ? [{ type: 'text' as const, text: input.text }] : [])],
      metadata: { createdAt: now.toISOString() }
    })
    title ||= titleOf(input.text || files.map(file => file.filename).join(', '))
  } else {
    messages = pathTo(tree, chat.leafMessageId).map(row => row.message)
    applyApprovals(messages, input.approvals)
  }
  // Stored messages on the branch; the last of them may change (declined or answered approvals, continued reply).
  const storedCount = 'text' in input && !again ? messages.length - 1 : messages.length

  const agent = await prepareAgent(
    db,
    actor,
    slug,
    'chat',
    chat.agentId ? { agentId: chat.agentId, modelId: chat.modelId ?? undefined } : undefined,
    { webSearch: chat.webSearch }
  )
  const [[project], [member], instructions] = await Promise.all([
    chat.projectId
      ? db
          .select({ id: projects.id, name: projects.name, identifier: projects.identifier })
          .from(projects)
          .where(eq(projects.id, chat.projectId))
      : [],
    db.select({ name: user.name }).from(user).where(eq(user.id, actor.userId)),
    getUserInstructions(db, actor)
  ])
  const tools = await buildAgentTools(db, actor, {
    agentId: agent.agent.id,
    workspaceId: workspace.id,
    workspaceSlug: slug,
    projectId: project?.id ?? null,
    chatId: chat.id
  })
  // Compact before the reply once the context has reached the chat's point: the summary goes on the answer before the
  // current turn (the last user message), once per answer, so the reply starts from the summary. The current turn
  // stays whole, also when the reply continues after approvals.
  const limit = compactAt(agent.contextWindow, chat.autoCompactPercent)
  const turn = messages.findLastIndex(message => message.role === 'user')
  const before = turn > 0 ? messages[turn - 1] : undefined
  const compactParent =
    before?.role === 'assistant' && !before.metadata?.compaction && chatContextTokens(messages).tokens >= limit
      ? before
      : undefined

  const baseSystem = [
    agent.system,
    `You are ${agent.agent.name}, an assistant inside Lancity, a project management app. Today is ${now.toISOString().slice(0, 10)} (UTC).`,
    `Workspace: ${workspace.name} (${slug}).`,
    // Functions take "me" for this person, so questions about "my" items are filtered in the query.
    `The user is ${member?.name ?? 'a member'} (member id ${actor.userId}); "me" in function inputs means them.`,
    'Put the conditions of a question in the function filters instead of fetching everything and filtering yourself.',
    project
      ? `The user is working in project "${project.name}" (id ${project.id}, identifier ${project.identifier}); use it when a function needs a project and the user does not name another.`
      : 'No project is selected; ask the user which project when a function needs one, or call list_projects.',
    'Reply in the language the user writes in. Use Markdown.',
    agent.webSearch
      ? [
          `You can search the web with ${WEB_SEARCH_TOOL}. Use it for current information or anything outside Lancity, and cite the pages you used as Markdown links.`,
          // Earlier search results are not sent again; only the text of earlier replies is.
          'Search only when this conversation does not already have what you need: reuse the figures, facts and sources given in earlier replies, and search again only when the user asks for newer data or to check them.',
          'After a search, write the key figures in your reply with their dates and sources, because the search results are not available in later turns.'
        ].join(' ')
      : agent.webSearchAvailable &&
        'Web search is turned off in this chat. When a question needs facts from the web that this conversation does not have (news, prices, rates, recent events, documentation), say so and suggest turning on web search with the globe button in the chat box (labelled "Tìm trên web" in Vietnamese, "Web search" in English, "ウェブ検索" in Japanese) instead of only asking the user for the data. Do not suggest it for anything else, such as making images.',
    !(IMAGE_TOOL in tools.tools) &&
      'You cannot make images in this chat because no image model is set up for this agent. When the user asks for an image, say so in one sentence and that an administrator can choose an image model for the agent; do not draw pictures with text characters and do not suggest web search for it. Charts are different: show them with show_chart.',
    tools.instructions,
    // Google's web search is the only tool of its replies (see `replyTools`).
    !(agent.webSearch && agent.providerType === 'google') &&
      'For substantial content the user will keep or change (documents, reports, long emails, code files, HTML pages, React components), use create_document instead of writing it in the reply, and change an existing document with update_document instead of writing it again.',
    // Last, so the agent's own prompt and Lancity's rules above come first.
    instructionsPrompt(instructions)
  ]

  // A user message starting with a skill's `/command` gets the skill's instructions with the rest of the message.
  const runSkill = (message: AiChatMessage): AiChatMessage => {
    if (message.role !== 'user') return message
    return {
      ...message,
      parts: message.parts.map(part => {
        const command = part.type === 'text' ? parseCommandText(part.text) : null
        const skill = command && tools.skills.find(item => item.command === command.name)
        if (!skill) return part
        return {
          type: 'text' as const,
          text: `The user runs the skill "${skill.name}". Follow its instructions:\n\n${skill.content}\n\n---\n\n${command.args || '(no further request)'}`
        }
      })
    }
  }

  // With web search on, the provider's search tool joins the agent's tools. Google's search does not mix with function
  // calling, so there it is the only tool of the reply.
  // Documents are read from the whole branch, also from before a summary.
  const ownTools = { ...tools.tools, ...documentTools(messages) }
  const replyTools = !agent.webSearch
    ? ownTools
    : agent.providerType === 'google'
      ? webSearchTools('google')
      : { ...ownTools, ...webSearchTools(agent.providerType) }

  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    void tools.close()
  }
  // Tokens of the reply's last model call, kept on the reply for the context meter.
  let lastUsage: LanguageModelUsage | undefined
  const reply = async (write: (part: AiChatDataPart) => void) => {
    if (compactParent) {
      write({ state: 'running' })
      try {
        const compaction = await summarizeChat(agent, messages.slice(0, turn), { auto: true })
        compactParent.metadata = { ...compactParent.metadata, compaction }
        await storeMessage(db, chat.id, compactParent)
        write({ state: 'done', messageId: compactParent.id, compaction })
      } catch (error) {
        // Over budget nothing more can run; otherwise the reply still tries with the whole history.
        if (error instanceof ServiceError && error.code === 'AI_BUDGET_EXCEEDED') throw error
        logException(error, { context: { label: 'ai-chat-compact', chatId: chat.id } })
        write({ state: 'failed' })
      }
    }
    const history = compactedHistory(messages)
    const input = await filesForModel(
      db,
      getEnv().ASSET_BUCKET,
      actor.userId,
      history.messages.map(message => runSkill(withoutDocumentText(withoutProviderTools(message))))
    )
    return streamText({
      model: agent.model,
      // The documents go last: they change more often than the rest, which can then stay in the provider's cache.
      system: [...baseSystem, history.summary && summaryInstructions(history.summary), documentsPrompt(messages)]
        .filter(Boolean)
        .join('\n\n'),
      messages: await convertToModelMessages(input, { tools: replyTools, ignoreIncompleteToolCalls: true }),
      tools: replyTools,
      providerOptions: agent.webSearch ? webSearchProviderOptions(agent.providerType) : undefined,
      toolApproval: approvalsFor(tools, chat.approvalMode),
      stopWhen: isStepCount(MAX_STEPS),
      // A long tool loop within one reply: cut old tool results instead of running out of context.
      prepareStep: ({ steps, messages: stepMessages }) => {
        const last = steps.at(-1)?.usage
        const trimmed = trimToolResults(stepMessages, (last?.inputTokens ?? 0) + (last?.outputTokens ?? 0), limit)
        return trimmed && { messages: trimmed }
      },
      onStepEnd: step => {
        lastUsage = step.usage
      },
      temperature: agent.temperature,
      maxOutputTokens: agent.maxOutputTokens
    })
  }

  const metadata: AiChatMessageMetadata = {
    createdAt: now.toISOString(),
    agentName: agent.agent.name,
    modelLabel: agent.modelLabel
  }

  // A new chat: the model names it while it answers; the start of the first message stands in until then (and stays
  // when naming fails). A name the member gave meanwhile is kept.
  const fallbackTitle = title
  const naming =
    !chat.title && 'text' in input && !again
      ? nameChat(agent, input.text || fallbackTitle)
          .then(async name => {
            if (!name) return null
            title = name
            await db
              .update(aiChats)
              .set({ title: name })
              .where(and(eq(aiChats.id, chat.id), or(eq(aiChats.title, ''), eq(aiChats.title, fallbackTitle))))
            return name
          })
          .catch(error => {
            logException(error, { context: { label: 'ai-chat-title', chatId: chat.id } })
            return null
          })
      : null

  // Saves of the reply run one after another: the partial ones while it streams, then the final one.
  let saving = Promise.resolve()
  let ended = false
  const queueSave = (save: () => Promise<unknown>) => {
    saving = saving.then(save).then(
      () => undefined,
      error => logException(error, { context: { label: 'ai-chat-save', chatId: chat.id } })
    )
    return saving
  }
  const renewLease = () => ({ replyUntil: new Date(Date.now() + REPLY_LEASE_MS) })
  await db.update(aiChats).set(renewLease()).where(eq(aiChats.id, chat.id))
  // The end of the reply: with its messages when it got that far (an error before the reply only ends the lease).
  let savedFinal = false
  const finish = (final?: AiChatMessage[]) => {
    ended = true
    close()
    if (final) {
      if (savedFinal) return saving
      savedFinal = true
    }
    return queueSave(async () => {
      await saveChatCheckpoint(db, chat.id, final ?? [], storedCount - 1, {
        // Only a new chat gets its name here; a chat renamed during the reply keeps the new name.
        ...(!chat.title && { title }),
        replyUntil: null,
        ...(final && {
          lastMessageAt: new Date(),
          // A reply brings an archived chat back to the history.
          archivedAt: null,
          leafMessageId: final.at(-1)?.id ?? null,
          agentId: agent.agent.id,
          modelId: agent.modelId
        })
      })
    })
  }

  const parts: AiChatDataPart[] = []
  let notify: ((part: AiChatDataPart) => void) | undefined
  const started = reply(part => (notify ? notify(part) : parts.push(part)))
  // Run to the end even when the member closes the page, so the reply (and a summary) is saved.
  runInBackground(started.then(result => result.consumeStream()).catch(close), 'ai chat reply')
  const stream = createUIMessageStream<AiChatMessage>({
    onError: error => {
      void finish()
      return streamErrorCode(error)
    },
    execute: async ({ writer }) => {
      const write = (data: AiChatDataPart) => writer.write({ type: 'data-compaction', data, transient: true })
      parts.forEach(write)
      notify = write
      // The name goes to the page as soon as it is there.
      const named = naming?.then(name => {
        if (name) writer.write({ type: 'data-title', data: { title: name }, transient: true })
      })
      const result = await started
      writer.merge(
        toUIMessageStream<typeof replyTools, AiChatMessage>({
          stream: result.stream,
          tools: replyTools,
          // The pages a web search used, shown under the reply.
          sendSources: true,
          originalMessages: messages,
          generateMessageId: createIdGenerator({ prefix: 'msg', size: 16 }),
          messageMetadata: ({ part }) =>
            part.type === 'start' ? metadata : part.type === 'finish' ? { usage: chatUsage(lastUsage) } : undefined,
          onError: streamErrorCode,
          onEnd: ({ messages: final }) => finish(final)
        })
      )
      // Keep the stream open a little for the name, so the page shows it without loading again.
      if (named) await Promise.race([named, new Promise(resolve => setTimeout(resolve, TITLE_WAIT_MS))])
    }
  })
  // The page gets one copy of the stream; the other is read here to the end, so the whole reply is saved even when
  // the page goes away while it streams (closing the page only cancels its copy). It also saves the reply as it grows,
  // for a page opened meanwhile to follow.
  const [toPage, toSave] = stream.tee()
  const continuing = messages.at(-1)?.role === 'assistant' ? messages.at(-1) : undefined
  runInBackground(
    (async () => {
      let savedAt = 0
      for await (const partial of readUIMessageStream<AiChatMessage>({ stream: toSave, message: continuing })) {
        if (ended || Date.now() - savedAt < PARTIAL_SAVE_MS) continue
        savedAt = Date.now()
        const branch = [...(continuing ? messages.slice(0, -1) : messages), structuredClone(partial)]
        void queueSave(async () => {
          if (ended) return
          await saveChatCheckpoint(db, chat.id, branch, storedCount - 1, { leafMessageId: partial.id, ...renewLease() })
        })
      }
    })().catch(error => logException(error, { context: { label: 'ai-chat-partial', chatId: chat.id } })),
    'ai chat save'
  )
  return createUIMessageStreamResponse({ stream: toPage })
}
