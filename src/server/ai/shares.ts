import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm'
import { aiChatMessages, aiChats, aiDocumentShares } from '@/db/schema/ai'
import { user } from '@/db/schema/auth'
import { projects, workspaces } from '@/db/schema/workspace'
import { documentVersions } from '@/lib/ai/documents'
import { ServiceError } from '@/server/common/errors'
import { requireProjectRole } from '@/server/common/permissions'
import { getWorkspace } from '@/server/workspace/service'
import type {
  AiChatMessage,
  AiDocumentShare,
  AiDocumentShareInput,
  AiDocumentUnshareInput,
  AiSharedDocument,
  AiWorkspaceShare
} from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'

// Links to chat documents. A link holds a copy of one version; who may open it is its audience: members of the chat's
// project, of the workspace, or anyone. Its owner changes or removes it from the chat, and workspace admins can
// remove any link of the workspace in its settings.

const DAY_MS = 24 * 60 * 60_000
const ALL_ROLES = [EUserRole.ADMIN, EUserRole.MEMBER, EUserRole.GUEST]

/** 32 random characters for the link (192 bits). */
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

/** Links that still work: without an expiry or not expired yet. */
const notExpired = () => or(isNull(aiDocumentShares.expiresAt), gt(aiDocumentShares.expiresAt, new Date()))

const shareView = (row: typeof aiDocumentShares.$inferSelect): AiDocumentShare => ({
  documentId: row.documentId,
  token: row.token,
  version: row.version,
  audience: row.audience,
  expiresAt: row.expiresAt?.toISOString() ?? null,
  updatedAt: row.updatedAt.toISOString()
})

/** The member's own chat in the workspace, or 404. */
async function ownChat(db: LancityDb, actor: Actor, slug: string, chatId: number) {
  const { workspace } = await getWorkspace(db, actor, slug)
  const [chat] = await db
    .select({ id: aiChats.id, projectId: aiChats.projectId })
    .from(aiChats)
    .where(and(eq(aiChats.id, chatId), eq(aiChats.userId, actor.userId), eq(aiChats.workspaceId, workspace.id)))
  if (!chat) throw new ServiceError(404, 'NOT_FOUND', 'Chat not found')
  return { workspace, chat }
}

/** The links to a chat's documents that still work. */
export async function chatShares(db: LancityDb, chatId: number): Promise<AiDocumentShare[]> {
  const rows = await db
    .select()
    .from(aiDocumentShares)
    .where(and(eq(aiDocumentShares.chatId, chatId), notExpired()))
  return rows.map(shareView)
}

/**
 * Share a version of a document of the member's chat, or change its link: the same link then shows that version, to
 * that audience, until the new expiry. The version is read from the chat itself (any branch), so only what the model
 * wrote can be shared. Members of the project is only for a chat in a project.
 */
export async function shareDocument(db: LancityDb, actor: Actor, input: AiDocumentShareInput) {
  const { workspace, chat } = await ownChat(db, actor, input.workspaceSlug, input.chatId)
  if (input.audience === 'project' && chat.projectId === null)
    throw new ServiceError(400, 'VALIDATION_ERROR', 'The chat has no project')
  const rows = await db
    .select({ message: aiChatMessages.message })
    .from(aiChatMessages)
    .where(eq(aiChatMessages.chatId, chat.id))
  const version = documentVersions(rows.map(row => row.message as AiChatMessage))
    .get(input.documentId)
    ?.find(item => item.version === input.version)
  if (!version) throw new ServiceError(404, 'NOT_FOUND', 'Document not found')
  const expiry =
    input.expiresIn === undefined
      ? {}
      : { expiresAt: input.expiresIn === 'never' ? null : new Date(Date.now() + Number(input.expiresIn) * DAY_MS) }
  const values = {
    version: version.version,
    title: version.title.slice(0, 255),
    kind: version.kind,
    language: version.language ?? null,
    content: version.content,
    audience: input.audience,
    projectId: input.audience === 'project' ? chat.projectId : null,
    updatedAt: new Date(),
    ...expiry
  }
  const [row] = await db
    .insert(aiDocumentShares)
    .values({
      token: newToken(),
      userId: actor.userId,
      workspaceId: workspace.id,
      chatId: chat.id,
      documentId: input.documentId,
      ...values
    })
    .onConflictDoUpdate({ target: [aiDocumentShares.chatId, aiDocumentShares.documentId], set: values })
    .returning()
  return shareView(row)
}

/** Stop sharing a document of the member's chat: its link stops working. */
export async function unshareDocument(db: LancityDb, actor: Actor, input: AiDocumentUnshareInput) {
  const { chat } = await ownChat(db, actor, input.workspaceSlug, input.chatId)
  await db
    .delete(aiDocumentShares)
    .where(and(eq(aiDocumentShares.chatId, chat.id), eq(aiDocumentShares.documentId, input.documentId)))
}

/** How many working links the member's chats have (asked before deleting them). */
export async function countChatShares(db: LancityDb, actor: Actor, slug: string, chatIds: number[]) {
  const { workspace } = await getWorkspace(db, actor, slug)
  const rows = await db
    .select({ id: aiDocumentShares.id })
    .from(aiDocumentShares)
    .innerJoin(aiChats, eq(aiChats.id, aiDocumentShares.chatId))
    .where(
      and(
        inArray(aiDocumentShares.chatId, chatIds),
        eq(aiChats.userId, actor.userId),
        eq(aiChats.workspaceId, workspace.id),
        notExpired()
      )
    )
  return rows.length
}

/** Remove the links of chats about to be deleted (the caller checked they are the member's). */
export async function deleteChatShares(db: LancityDb, chatIds: number[]) {
  if (chatIds.length)
    await db
      .delete(aiDocumentShares)
      .where(sql`${aiDocumentShares.chatId} in (select value from json_each(${JSON.stringify(chatIds)}))`)
}

/**
 * The document behind a link for whoever opens it: anyone for a public link; otherwise a signed-in member of the
 * workspace, or of the project. A link that does not exist, has expired or is not for this person is reported the
 * same way, so a link cannot be probed.
 */
export async function sharedDocument(
  db: LancityDb,
  actor: Actor | null,
  token: string
): Promise<{ status: 'ok'; document: AiSharedDocument } | { status: 'login' } | { status: 'missing' }> {
  const [row] = await db
    .select({
      share: aiDocumentShares,
      slug: workspaces.slug,
      workspaceName: workspaces.name,
      projectName: projects.name,
      sharedBy: user.name
    })
    .from(aiDocumentShares)
    .innerJoin(workspaces, and(eq(workspaces.id, aiDocumentShares.workspaceId), isNull(workspaces.deletedAt)))
    .innerJoin(user, eq(user.id, aiDocumentShares.userId))
    .leftJoin(projects, eq(projects.id, aiDocumentShares.projectId))
    .where(and(eq(aiDocumentShares.token, token), notExpired()))
  if (!row) return { status: 'missing' }
  const { share } = row
  if (share.audience !== 'public') {
    if (!actor) return { status: 'login' }
    try {
      if (share.audience === 'project' && share.projectId !== null)
        await requireProjectRole(db, actor, row.slug, share.projectId, ALL_ROLES)
      else await getWorkspace(db, actor, row.slug)
    } catch (error) {
      if (error instanceof ServiceError && (error.status === 403 || error.status === 404)) return { status: 'missing' }
      throw error
    }
  }
  return {
    status: 'ok',
    document: {
      title: share.title,
      kind: share.kind,
      ...(share.language && { language: share.language }),
      content: share.content,
      audience: share.audience,
      sharedBy: row.sharedBy,
      workspaceName: row.workspaceName,
      projectName: share.audience === 'project' ? row.projectName : null,
      updatedAt: share.updatedAt.toISOString(),
      expiresAt: share.expiresAt?.toISOString() ?? null
    }
  }
}

/** Every link of the workspace, newest change first, expired ones included (workspace admins). */
export async function workspaceShares(db: LancityDb, actor: Actor, slug: string): Promise<AiWorkspaceShare[]> {
  const { workspace } = await getWorkspace(db, actor, slug, EUserRole.ADMIN)
  const rows = await db
    .select({ share: aiDocumentShares, projectName: projects.name, sharedBy: user.name })
    .from(aiDocumentShares)
    .innerJoin(user, eq(user.id, aiDocumentShares.userId))
    .leftJoin(projects, eq(projects.id, aiDocumentShares.projectId))
    .where(eq(aiDocumentShares.workspaceId, workspace.id))
    .orderBy(desc(aiDocumentShares.updatedAt))
  return rows.map(({ share, projectName, sharedBy }) => ({
    id: share.id,
    token: share.token,
    title: share.title,
    kind: share.kind,
    audience: share.audience,
    projectName: share.audience === 'project' ? projectName : null,
    sharedBy,
    chatId: share.chatId,
    updatedAt: share.updatedAt.toISOString(),
    expiresAt: share.expiresAt?.toISOString() ?? null,
    expired: share.expiresAt !== null && share.expiresAt.getTime() <= Date.now()
  }))
}

/** Remove a link of the workspace (workspace admins). */
export async function revokeShare(db: LancityDb, actor: Actor, slug: string, shareId: number) {
  const { workspace } = await getWorkspace(db, actor, slug, EUserRole.ADMIN)
  const [removed] = await db
    .delete(aiDocumentShares)
    .where(and(eq(aiDocumentShares.id, shareId), eq(aiDocumentShares.workspaceId, workspace.id)))
    .returning({ id: aiDocumentShares.id })
  if (!removed) throw new ServiceError(404, 'NOT_FOUND', 'Link not found')
}
