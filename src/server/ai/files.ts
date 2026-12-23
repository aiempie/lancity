import type { FileUIPart } from 'ai'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { apiV1Routes, linkto } from '@/data/linkto'
import { aiChatFiles, aiChats } from '@/db/schema/ai'
import { deleteFiles, objectResponse, requireBucket } from '@/server/asset/storage'
import { ServiceError } from '@/server/common/errors'
import { docxText, xlsxText } from '@/server/ai/office'
import { getWorkspace } from '@/server/workspace/service'
import {
  AI_CHAT_FILE_EXTENSIONS,
  AI_CHAT_FILE_MAX_BYTES,
  AI_CHAT_FILE_TYPES,
  type AiChatFile,
  type AiChatFileType,
  type AiChatMessage
} from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'

/** Characters of a text file given to the model. */
const TEXT_FILE_CHARS = 50_000

/** The URL a message's file part points at; the file is read through it with the member's session. */
export const chatFileUrl = (slug: string, fileId: number) =>
  `${linkto.apiV1}${linkto.workspaces}/${encodeURIComponent(slug)}${apiV1Routes.aiFile.replace(':fileId', String(fileId))}`
/** The file id in a file part's URL, or null for a URL that is not one of ours. */
const fileIdOf = (url: string) => Number(/\/ai\/files\/(\d+)$/.exec(url)?.[1]) || null

const view = (slug: string, row: typeof aiChatFiles.$inferSelect): AiChatFile => ({
  id: row.id,
  name: row.name,
  mediaType: row.mediaType,
  size: row.size,
  url: chatFileUrl(slug, row.id)
})

/** The accepted type of an upload: its own type, or for text files its extension. */
function fileType(file: File): AiChatFileType {
  const type = file.type.split(';')[0].trim().toLowerCase()
  if (Object.hasOwn(AI_CHAT_FILE_TYPES, type)) return type as AiChatFileType
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  const byExtension = Object.hasOwn(AI_CHAT_FILE_EXTENSIONS, extension) ? AI_CHAT_FILE_EXTENSIONS[extension] : null
  if (byExtension) return byExtension
  throw new ServiceError(400, 'AI_FILE_TYPE', 'This type of file cannot be attached')
}

/** Store a file made for a chat (such as an image the AI made) as one of the member's chat files. */
export async function storeChatFile(
  db: LancityDb,
  bucket: R2Bucket | undefined,
  owner: { userId: number; workspaceId: number; chatId: number; slug: string },
  file: { name: string; mediaType: AiChatFileType; bytes: Uint8Array }
): Promise<AiChatFile> {
  const key = `ai-chat/${owner.workspaceId}/${owner.userId}/${crypto.randomUUID()}`
  await requireBucket(bucket).put(key, file.bytes, { httpMetadata: { contentType: file.mediaType } })
  const [row] = await db
    .insert(aiChatFiles)
    .values({
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      chatId: owner.chatId,
      key,
      name: file.name,
      mediaType: file.mediaType,
      size: file.bytes.byteLength
    })
    .returning()
  return view(owner.slug, row)
}

/** Store a file the member attaches to a message of their chat. It is sent with the message later. */
export async function uploadChatFile(
  db: LancityDb,
  bucket: R2Bucket | undefined,
  actor: Actor,
  slug: string,
  chatId: number,
  form: FormData
): Promise<AiChatFile> {
  const { workspace } = await getWorkspace(db, actor, slug)
  const [chat] = await db
    .select({ id: aiChats.id })
    .from(aiChats)
    .where(and(eq(aiChats.id, chatId), eq(aiChats.userId, actor.userId), eq(aiChats.workspaceId, workspace.id)))
  if (!chat) throw new ServiceError(404, 'NOT_FOUND', 'Chat not found')
  const file = form.get('file')
  if (!(file instanceof File)) throw new ServiceError(400, 'VALIDATION_ERROR', 'Expected a file')
  if (file.size > AI_CHAT_FILE_MAX_BYTES) throw new ServiceError(413, 'AI_FILE_TOO_LARGE', 'The file is too large')
  const mediaType = fileType(file)
  const key = `ai-chat/${workspace.id}/${actor.userId}/${crypto.randomUUID()}`
  await requireBucket(bucket).put(key, await file.arrayBuffer(), { httpMetadata: { contentType: mediaType } })
  const [row] = await db
    .insert(aiChatFiles)
    .values({
      userId: actor.userId,
      workspaceId: workspace.id,
      chatId: chat.id,
      key,
      name: (file.name.trim() || 'file').slice(0, 255),
      mediaType,
      size: file.size
    })
    .returning()
  return view(slug, row)
}

async function ownFile(db: LancityDb, actor: Actor, slug: string, fileId: number) {
  const { workspace } = await getWorkspace(db, actor, slug)
  const [row] = await db
    .select()
    .from(aiChatFiles)
    .where(
      and(eq(aiChatFiles.id, fileId), eq(aiChatFiles.userId, actor.userId), eq(aiChatFiles.workspaceId, workspace.id))
    )
  if (!row) throw new ServiceError(404, 'NOT_FOUND', 'File not found')
  return row
}

/** Read one of the member's chat files. Images show inline; other files download. */
export async function readChatFile(
  db: LancityDb,
  bucket: R2Bucket | undefined,
  actor: Actor,
  slug: string,
  fileId: number
) {
  const row = await ownFile(db, actor, slug, fileId)
  const object = await requireBucket(bucket).get(row.key)
  if (!object) throw new ServiceError(404, 'NOT_FOUND', 'File not found')
  return objectResponse(object, { disposition: 'inline', filename: row.name, contentType: row.mediaType })
}

/** Whether a message of the member's chats (other than `exceptChatId`) shows the file. */
async function fileInUse(db: LancityDb, userId: number, fileId: number, exceptChatId?: number) {
  // File parts end their URL with the id, so the closing quote keeps 1 from matching 12.
  const pattern = `%/ai/files/${fileId}"%`
  const [row] = await db.all<{ used: number }>(sql`select exists (
      select 1 from ai_chat_messages m join ai_chats c on c.id = m.chat_id
      where c.user_id = ${userId} ${exceptChatId ? sql`and c.id <> ${exceptChatId}` : sql``}
        and m.message like ${pattern}
    ) as used`)
  return Boolean(row?.used)
}

/** Remove a file the member attached but did not send (a sent file stays with its message). */
export async function deleteUnsentChatFile(
  db: LancityDb,
  bucket: R2Bucket | undefined,
  actor: Actor,
  slug: string,
  fileId: number
) {
  const row = await ownFile(db, actor, slug, fileId)
  if (await fileInUse(db, actor.userId, row.id)) throw new ServiceError(409, 'CONFLICT', 'The file was sent')
  await db.delete(aiChatFiles).where(eq(aiChatFiles.id, row.id))
  if (bucket) await deleteFiles(bucket, [row.key])
}

/**
 * Before a chat is deleted: delete its files, except those a branch of it still shows (they stay with the member and
 * lose their chat).
 */
export async function deleteChatFiles(db: LancityDb, bucket: R2Bucket | undefined, userId: number, chatId: number) {
  return deleteChatsFiles(db, bucket, userId, [chatId])
}

/** Delete unreferenced files in one statement; references in other chats keep their files. */
export async function deleteChatsFiles(db: LancityDb, bucket: R2Bucket | undefined, userId: number, chatIds: number[]) {
  if (!chatIds.length) return
  const ids = JSON.stringify(chatIds)
  const unused = await db
    .delete(aiChatFiles)
    .where(
      and(
        eq(aiChatFiles.userId, userId),
        sql`${aiChatFiles.chatId} in (select value from json_each(${ids}))`,
        sql`not exists (select 1 from ai_chat_messages m join ai_chats c on c.id = m.chat_id
      where c.user_id = ${userId} and c.id <> ${aiChatFiles.chatId}
        and m.message like ('%/ai/files/' || ${aiChatFiles.id} || '"%'))`
      )
    )
    .returning({ key: aiChatFiles.key })
  if (bucket && unused.length)
    await deleteFiles(
      bucket,
      unused.map(row => row.key)
    ).catch(error => console.error('[ai-files] delete failed', { chatIds, error: String(error) }))
}

/** The file parts of a new message: files the member uploaded in this workspace, in the order given. */
export async function messageFileParts(
  db: LancityDb,
  actor: Actor,
  workspaceId: number,
  slug: string,
  fileIds: number[]
): Promise<FileUIPart[]> {
  if (!fileIds.length) return []
  const rows = await db
    .select()
    .from(aiChatFiles)
    .where(
      and(
        inArray(aiChatFiles.id, fileIds),
        eq(aiChatFiles.userId, actor.userId),
        eq(aiChatFiles.workspaceId, workspaceId)
      )
    )
  if (rows.length !== new Set(fileIds).size) throw new ServiceError(400, 'VALIDATION_ERROR', 'Unknown file')
  return fileIds.flatMap(id => {
    const row = rows.find(item => item.id === id)
    return row
      ? [{ type: 'file' as const, mediaType: row.mediaType, filename: row.name, url: chatFileUrl(slug, row.id) }]
      : []
  })
}

function base64(bytes: Uint8Array) {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  return btoa(binary)
}

/**
 * The messages as the model gets them: images and PDFs as inline data, text files as their text (cut to a limit),
 * and a note for a file that is gone. Only the member's own files are read.
 */
export async function filesForModel(
  db: LancityDb,
  bucket: R2Bucket | undefined,
  userId: number,
  messages: AiChatMessage[]
): Promise<AiChatMessage[]> {
  const ids = [
    ...new Set(
      messages.flatMap(message =>
        message.parts.flatMap(part => (part.type === 'file' && fileIdOf(part.url) ? [fileIdOf(part.url)!] : []))
      )
    )
  ]
  if (!ids.length) return messages
  const rows = await db
    .select()
    .from(aiChatFiles)
    .where(and(inArray(aiChatFiles.id, ids), eq(aiChatFiles.userId, userId)))
  const contents = new Map<number, { type: AiChatFileType; bytes: Uint8Array }>()
  await Promise.all(
    rows.map(async row => {
      const object = bucket ? await bucket.get(row.key) : null
      if (object) contents.set(row.id, { type: row.mediaType, bytes: new Uint8Array(await object.arrayBuffer()) })
    })
  )
  return messages.map(message => ({
    ...message,
    parts: message.parts.map(part => {
      if (part.type !== 'file') return part
      const id = fileIdOf(part.url)
      const content = id ? contents.get(id) : undefined
      const name = part.filename ?? 'file'
      if (!content) return { type: 'text' as const, text: `[The file ${name} is no longer available.]` }
      const kind = AI_CHAT_FILE_TYPES[content.type]
      if (kind === 'text' || kind === 'word' || kind === 'sheet') {
        let text: string
        try {
          text =
            kind === 'word'
              ? docxText(content.bytes)
              : kind === 'sheet'
                ? xlsxText(content.bytes)
                : new TextDecoder().decode(content.bytes)
        } catch {
          return { type: 'text' as const, text: `[The file ${name} could not be read.]` }
        }
        const cut = text.length > TEXT_FILE_CHARS ? `${text.slice(0, TEXT_FILE_CHARS)}\n…[cut]` : text
        return { type: 'text' as const, text: `File ${name}:\n\n${cut}` }
      }
      return { ...part, url: `data:${content.type};base64,${base64(content.bytes)}` }
    })
  }))
}
