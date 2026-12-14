import { errorKeyFor } from '@/data/i18n/error-keys'
import { apiV1Routes, linkto } from '@/data/linkto'
import type { AiChatFile } from '@/types/ai/schema'

const workspaceApi = (slug: string) => `${linkto.apiV1}${linkto.workspaces}/${encodeURIComponent(slug)}`

/** URLs of the streamed AI endpoints (`src/server/api/v1/routes/ai.ts`). */
export const aiApi = {
  chatMessages: (slug: string, chatId: number) =>
    `${workspaceApi(slug)}${apiV1Routes.aiChatMessages.replace(':chatId', String(chatId))}`,
  chatFiles: (slug: string, chatId: number) =>
    `${workspaceApi(slug)}${apiV1Routes.aiChatFiles.replace(':chatId', String(chatId))}`,
  writer: (slug: string) => `${workspaceApi(slug)}${apiV1Routes.aiWriter}`,
  issueSummary: (slug: string, projectId: number, issueId: number) =>
    `${workspaceApi(slug)}/projects/${projectId}${apiV1Routes.aiIssueSummary.replace(':issueId', String(issueId))}`,
  issueSummaryAsk: (slug: string, projectId: number, issueId: number) =>
    `${workspaceApi(slug)}/projects/${projectId}${apiV1Routes.aiIssueSummaryAsk.replace(':issueId', String(issueId))}`
}

/** The `errors` key for a failed AI request: the API's JSON error, or a code sent inside the stream. */
export function aiErrorKey(error: unknown, status = 500) {
  const text = error instanceof Error ? error.message : String(error ?? '')
  try {
    const body = JSON.parse(text) as { error?: { code?: string } }
    if (body.error?.code) return errorKeyFor(body.error.code, status)
  } catch {
    // Not JSON: a stream error code such as AI_BUDGET_EXCEEDED.
  }
  return /^[A-Z_]+$/.test(text) ? errorKeyFor(text, status) : 'aiRequestFailed'
}

/**
 * POST `body` and call `onText` with the whole text so far as it streams in. Resolves with the final text and whether
 * the server answered from its cache. Throws `AiRequestError` with an `errors` key when the request fails.
 */
export async function streamAiText(
  url: string,
  body: unknown,
  onText: (text: string) => void,
  signal?: AbortSignal
): Promise<{ text: string; cached: boolean }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal
  })
  if (!response.ok || !response.body) {
    throw new AiRequestError(aiErrorKey(new Error(await response.text().catch(() => '')), response.status))
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    text += value
    onText(text)
  }
  return { text, cached: response.headers.get('x-lancity-ai-cached') === '1' }
}

export class AiRequestError extends Error {
  constructor(readonly errorKey: string) {
    super(errorKey)
  }
}

/** Upload files for a message of a chat, in order. Throws `AiRequestError` when one fails. */
export async function uploadChatFiles(slug: string, chatId: number, files: File[]): Promise<AiChatFile[]> {
  const uploaded: AiChatFile[] = []
  for (const file of files) {
    const body = new FormData()
    body.set('file', file)
    const response = await fetch(aiApi.chatFiles(slug, chatId), { method: 'POST', body })
    if (!response.ok)
      throw new AiRequestError(aiErrorKey(new Error(await response.text().catch(() => '')), response.status))
    uploaded.push((await response.json()) as AiChatFile)
  }
  return uploaded
}

/** The file id in a chat file URL (see `chatFileUrl` on the server), or null. */
export const chatFileId = (url: string) => Number(/\/ai\/files\/(\d+)$/.exec(url)?.[1]) || null
